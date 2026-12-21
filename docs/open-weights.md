# Local open-weight fallback for Charcha

Gemini stays primary. Only HTTP 429, 500, 502, 503 and 504 trigger one local pass per JSON request before the existing Gemini retry policy. Credentials, model-not-found and billing errors are not redirected here. A local call can take up to three minutes in addition to Gemini's scheduled waits. Voice, image generation, Flow, music and rendering are unchanged. It does not start or download models automatically.

## Windows (one-hour retry version)

1. Install Ollama for Windows from https://ollama.com/download/windows and start it. Allow enough memory beyond the model download for context and images. In Charcha CMD run `ollama pull qwen3.5:9b` (roughly 7 GB). For a larger machine the alternative `qwen3.5:35b` is roughly 22 GB before runtime overhead. Pull only the model you choose.
2. Extract the ZIP here and apply `git apply --check open-weights.patch && git apply open-weights.patch`. If the check fails, stop and check your version. The patch does not edit .env.
3. Set `FLOW_LOCAL_QWEN=qwen3.5:9b` in Charcha's .env (or use `set FLOW_LOCAL_QWEN=qwen3.5:9b` in the current CMD). Use the exact tag installed. Restart existing Studio/bot processes after editing .env.
4. `node tools/check-open-weights.mjs` sends two synthetic colour squares to the local model and checks their order and Devanagari output. No paid calls. If it fails, check `ollama list`, the running server and available RAM. Do not interrupt an active render; after a paused storyboard use `npm run flow:faceless -- --retry-board`. For a new one use `npm run flow:faceless -- --board`.
5. Review the actual storyboard. A diagnostic pass isn't a quality rating. Remove the variable to disable Qwen.

## Optional NVIDIA host

Experienced operators can run `nvidia/Nemotron-3-Nano-Omni-30B-A3B-Reasoning-BF16` with its documented vLLM build and model name on 127.0.0.1:8000. Enable `FLOW_LOCAL_NEMOTRON=1` only after installation. The server must accept interleaved images, base64 data URLs and the necessary number of images. Use the same diagnostic. For audiovisual review, install audio support, test an actual clip with audible speech and product reference images, and only then set `FLOW_OMNI_VIDEO_AUDIO=1`. This mode requests use_audio_in_video, not a silent frame summary. An unsupported request cannot pass review. Without it, final audio/video review stays with Gemini and an outage holds publication. No automatic posting is enabled.

Keep both inference ports private. Do not expose them to the internet. Both services run on the same machine as Charcha. Oracle requires its own capable inference host and local settings; the Windows model is not copied or available with the laptop off. The previous Oracle installer predates this patch. No hosted service is enrolled. Check model license terms and hardware requirements before use.

Model cards: https://huggingface.co/Qwen/Qwen3.5-9B and https://huggingface.co/nvidia/Nemotron-3-Nano-Omni-30B-A3B-Reasoning-BF16
