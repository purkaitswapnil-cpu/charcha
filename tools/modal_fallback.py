"""Optional Modal serverless GPU fallback for Charcha faceless reels.

Deploy once from your laptop (uses your $30/mo Modal free credits and scales to zero when idle):
  python -m pip install modal
  python -m modal setup
  python -m modal deploy tools/modal_fallback.py

Then copy the two printed endpoint URLs into Charcha's .env:
  MODAL_IMAGE_URL=https://<your-workspace>--winniee-charcha-fallback-image-endpoint.modal.run
  MODAL_LLM_URL=https://<your-workspace>--winniee-charcha-fallback-llm-endpoint.modal.run
"""
import base64
import io
import os
import modal

app = modal.App("winniee-charcha-fallback")
cache_vol = modal.Volume.from_name("winniee-hf-cache", create_if_missing=True)

flux_image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install(
        "torch",
        "diffusers>=0.32.0",
        "transformers>=4.48.0",
        "accelerate>=1.2.0",
        "sentencepiece",
        "protobuf",
        "pillow",
        "fastapi[standard]",
    )
    .env({"HF_HOME": "/cache"})
)

llm_image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install(
        "torch",
        "transformers>=4.48.0",
        "accelerate>=1.2.0",
        "fastapi[standard]",
    )
    .env({"HF_HOME": "/cache"})
)


def _check_auth(authorization: str | None):
    expected = os.environ.get("MODAL_API_KEY", "").strip()
    if expected and authorization != f"Bearer {expected}":
        from fastapi import HTTPException
        raise HTTPException(status_code=401, detail="Unauthorized")


@app.cls(
    gpu="L4",
    image=flux_image,
    volumes={"/cache": cache_vol},
    scaledown_window=60,
    timeout=180,
)
class FluxBackdrop:
    @modal.enter()
    def load(self):
        import torch
        from diffusers import FluxPipeline

        self.pipe = FluxPipeline.from_pretrained(
            "black-forest-labs/FLUX.1-schnell",
            torch_dtype=torch.bfloat16,
        ).to("cuda")

    @modal.fastapi_endpoint(method="POST", label="image-endpoint")
    def generate(self, payload: dict, authorization: str | None = None):
        _check_auth(authorization)
        import torch

        prompt = str(payload.get("prompt") or "").strip()
        if not prompt:
            return {"error": "prompt is required"}
        width = max(512, min(1024, (int(payload.get("width") or 768) // 16) * 16))
        height = max(512, min(1344, (int(payload.get("height") or 1280) // 16) * 16))
        img = self.pipe(
            prompt=prompt,
            width=width,
            height=height,
            num_inference_steps=4,
            guidance_scale=0.0,
            generator=torch.Generator("cuda"),
        ).images[0]
        buf = io.BytesIO()
        img.convert("RGB").save(buf, format="JPEG", quality=92)
        return {
            "mime_type": "image/jpeg",
            "image_base64": base64.b64encode(buf.getvalue()).decode("ascii"),
        }


@app.cls(
    gpu="L4",
    image=llm_image,
    volumes={"/cache": cache_vol},
    scaledown_window=60,
    timeout=180,
)
class QwenScriptFallback:
    @modal.enter()
    def load(self):
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer

        model_id = "Qwen/Qwen2.5-7B-Instruct"
        self.tokenizer = AutoTokenizer.from_pretrained(model_id)
        self.model = AutoModelForCausalLM.from_pretrained(
            model_id,
            torch_dtype=torch.bfloat16,
            device_map="auto",
        )

    @modal.fastapi_endpoint(method="POST", label="llm-endpoint")
    def chat(self, payload: dict, authorization: str | None = None):
        _check_auth(authorization)
        messages = payload.get("messages") or []
        temperature = max(0.05, min(1.2, float(payload.get("temperature") or 0.7)))
        text = self.tokenizer.apply_chat_template(
            messages, tokenize=False, add_generation_prompt=True
        )
        inputs = self.tokenizer([text], return_tensors="pt").to("cuda")
        out = self.model.generate(
            **inputs,
            max_new_tokens=1400,
            do_sample=True,
            temperature=temperature,
        )
        generated = out[0][inputs.input_ids.shape[1] :]
        content = self.tokenizer.decode(generated, skip_special_tokens=True).strip()
        return {"choices": [{"message": {"role": "assistant", "content": content}}]}
