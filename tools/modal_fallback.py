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


video_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install(
        "torch",
        "diffusers>=0.32.2",
        "transformers>=4.48.0",
        "accelerate>=1.2.0",
        "sentencepiece",
        "protobuf",
        "pillow",
        "imageio[ffmpeg]",
        "fastapi[standard]",
    )
    .env({"HF_HOME": "/cache"})
)


@app.cls(
    gpu="A10G",
    image=video_image,
    volumes={"/cache": cache_vol},
    scaledown_window=60,
    timeout=240,
)
class LtxVideoAnimator:
    @modal.enter()
    def load(self):
        import torch
        from diffusers import LTXImageToVideoPipeline

        self.pipe = LTXImageToVideoPipeline.from_pretrained(
            "Lightricks/LTX-Video",
            torch_dtype=torch.bfloat16,
        ).to("cuda")

    @modal.fastapi_endpoint(method="POST", label="video-endpoint")
    def animate(self, payload: dict, authorization: str | None = None):
        _check_auth(authorization)
        import tempfile
        import torch
        from PIL import Image
        from diffusers.utils import export_to_video

        b64 = str(payload.get("image_base64") or "").strip()
        prompt = str(payload.get("prompt") or "Gentle cinematic camera motion").strip()
        if not b64:
            return {"error": "image_base64 is required"}
        raw = base64.b64decode(b64)
        init_img = Image.open(io.BytesIO(raw)).convert("RGB").resize((512, 768))
        num_frames = max(33, min(97, int(payload.get("num_frames") or 81)))
        frames = self.pipe(
            image=init_img,
            prompt=prompt,
            negative_prompt="worst quality, blurry, jittery, distorted jewellery, text, faces, watermark",
            width=512,
            height=768,
            num_frames=num_frames,
            num_inference_steps=30,
            generator=torch.Generator("cuda"),
        ).frames[0]
        with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as tf:
            out_mp4 = tf.name
        try:
            export_to_video(frames, out_mp4, fps=24)
            with open(out_mp4, "rb") as f:
                vid_b64 = base64.b64encode(f.read()).decode("ascii")
        finally:
            if os.path.exists(out_mp4):
                os.unlink(out_mp4)
        return {"mime_type": "video/mp4", "video_base64": vid_b64}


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
