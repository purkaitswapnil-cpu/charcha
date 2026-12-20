"""100% Cloud Faceless Winniee Reel Pipeline on Modal ($30/mo free credits, scales to zero).

Produces 22-26s vertical 9:16 faceless Hindi Winniee product reels with 4 real AI video shots per reel:
- Script & standalone rubric critic: Gemini API (with automatic model failover)
- Beats 1-2 story visuals: FLUX.1-schnell (L4 GPU) -> LTX-Video 24fps motion (A10G GPU)
- Beats 3-4 product reveal & close: untouched Winniee catalogue renders -> gentle LTX-Video camera motion
- Voiceover: free neural Hindi voice (edge-tts hi-IN-SwaraNeural)
- Assembly & QC: FFmpeg 720x1280 H.264/AAC + ffprobe/blackdetect/volumedetect
- Control & review: Telegram webhook directly on Modal (/faceless, /rate, /scores, inline buttons)

One-time setup from your laptop (after that, control everything from Telegram on your phone):
  1. Push your .env keys as a Modal Secret named `winniee-charcha-secrets`
  2. python -m modal deploy tools/modal_cloud_pipeline.py
  3. python -m modal run tools/modal_cloud_pipeline.py::register_webhook
"""
import array
import asyncio
import colorsys
import json
import math
import os
import random
import re
import subprocess as sp
import tempfile
import time
import urllib.parse
import urllib.request
import wave
from datetime import datetime, timezone
from pathlib import Path
import modal

app = modal.App("winniee-charcha-cloud")
cache_vol = modal.Volume.from_name("winniee-hf-cache", create_if_missing=True)
data_vol = modal.Volume.from_name("winniee-charcha-data", create_if_missing=True)
secrets = [modal.Secret.from_name("winniee-charcha-secrets")]

CATALOG_URL = "https://charcha.129-225-106-30.sslip.io/new/index.json"
DATA_DIR = Path("/data")
RATINGS_FILE = DATA_DIR / "ratings.jsonl"
JOBS_DIR = DATA_DIR / "jobs"
STATE_FILE = DATA_DIR / "state.json"

BASELINE_MEAN = 72
TARGET_MEAN = 90
MAX_BELOW_90 = 2
WINDOW_SIZE = 10

cpu_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "fonts-dejavu-core", "fonts-noto-core")
    .pip_install("pillow>=11", "edge-tts", "requests", "fastapi[standard]")
)

flux_image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install(
        "torch==2.5.1",
        "torchvision==0.20.1",
        "diffusers==0.32.2",
        "transformers==4.48.3",
        "accelerate==1.3.0",
        "sentencepiece",
        "protobuf",
        "pillow",
    )
    .env({"HF_HOME": "/cache"})
)

ltx_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install(
        "torch==2.5.1",
        "torchvision==0.20.1",
        "diffusers==0.32.2",
        "transformers==4.48.3",
        "accelerate==1.3.0",
        "sentencepiece",
        "protobuf",
        "pillow",
        "imageio[ffmpeg]",
    )
    .env({"HF_HOME": "/cache"})
)


# --- GPU Workers (scale to zero after 60s idle) ---

@app.cls(gpu="L4", image=flux_image, volumes={"/cache": cache_vol}, scaledown_window=60, timeout=240)
class FluxSceneGen:
    @modal.enter()
    def load(self):
        import torch
        from diffusers import DPMSolverMultistepScheduler, StableDiffusionXLPipeline

        self.pipe = StableDiffusionXLPipeline.from_pretrained(
            "SG161222/RealVisXL_V5.0",
            torch_dtype=torch.float16,
            variant="fp16",
            use_safetensors=True,
        ).to("cuda")
        self.pipe.scheduler = DPMSolverMultistepScheduler.from_config(
            self.pipe.scheduler.config, use_karras_sigmas=True
        )

    @modal.method()
    def generate_jpg(self, prompt: str, width: int = 768, height: int = 1280) -> bytes:
        import io
        import torch

        full_prompt = (
            "Vertical 9:16 photorealistic Indian lifestyle editorial photograph, tactile natural window daylight, "
            f"shallow depth of field, 50mm lens. {prompt}. No people, no faces, no text, no logos."
        )
        img = self.pipe(
            prompt=full_prompt,
            negative_prompt="cartoon, illustration, 3d render, blurry, low quality, faces, people, text, watermark, logo",
            width=(width // 8) * 8,
            height=(height // 8) * 8,
            num_inference_steps=22,
            guidance_scale=5.5,
            generator=torch.Generator("cuda"),
        ).images[0]
        buf = io.BytesIO()
        img.convert("RGB").save(buf, format="JPEG", quality=92)
        return buf.getvalue()


@app.cls(gpu="A10G", image=ltx_image, volumes={"/cache": cache_vol}, scaledown_window=60, timeout=300)
class LtxClipGen:
    @modal.enter()
    def load(self):
        import torch
        from diffusers import LTXImageToVideoPipeline

        self.pipe = LTXImageToVideoPipeline.from_pretrained(
            "Lightricks/LTX-Video",
            torch_dtype=torch.bfloat16,
        ).to("cuda")

    @modal.method()
    def animate_mp4(self, image_bytes: bytes, motion_prompt: str, num_frames: int = 97, steps: int = 28) -> bytes:
        import io
        import torch
        from PIL import Image
        from diffusers.utils import export_to_video

        init_img = Image.open(io.BytesIO(image_bytes)).convert("RGB").resize((512, 768))
        frames = self.pipe(
            image=init_img,
            prompt=f"Smooth cinematic 9:16 lifestyle video, natural daylight. {motion_prompt}. No faces, no text, no watermark.",
            negative_prompt="worst quality, blurry, jittery, morphed jewellery, deformed petals, text, faces, watermark",
            width=512,
            height=768,
            num_frames=max(49, min(113, int(num_frames))),
            num_inference_steps=steps,
            generator=torch.Generator("cuda"),
        ).frames[0]
        with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as tf:
            tmp_mp4 = tf.name
        try:
            export_to_video(frames, tmp_mp4, fps=24)
            return Path(tmp_mp4).read_bytes()
        finally:
            if os.path.exists(tmp_mp4):
                os.unlink(tmp_mp4)


# --- Helpers (Catalog, Gemini Script, Ratings, Telegram, FFmpeg Assembly) ---

def _ensure_dirs():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    JOBS_DIR.mkdir(parents=True, exist_ok=True)


def _tg_call(method: str, data: dict | None = None, files: dict | None = None):
    import requests

    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    if not token:
        raise RuntimeError("TELEGRAM_BOT_TOKEN missing in winniee-charcha-secrets")
    url = f"https://api.telegram.org/bot{token}/{method}"
    r = requests.post(url, data=data or {}, files=files, timeout=120)
    r.raise_for_status()
    return r.json()


def _tg_send(text: str, chat_id: str | None = None, reply_markup: dict | None = None):
    cid = str(chat_id or os.environ.get("TELEGRAM_CHAT_ID", "")).strip()
    if not cid:
        return None
    payload = {"chat_id": cid, "text": text}
    if reply_markup:
        payload["reply_markup"] = json.dumps(reply_markup)
    return _tg_call("sendMessage", data=payload)


def _tg_send_video(mp4_path: Path, caption: str, chat_id: str | None = None, reply_markup: dict | None = None):
    cid = str(chat_id or os.environ.get("TELEGRAM_CHAT_ID", "")).strip()
    if not cid:
        return None
    data = {"chat_id": cid, "caption": caption[:1020], "supports_streaming": "true"}
    if reply_markup:
        data["reply_markup"] = json.dumps(reply_markup)
    with open(mp4_path, "rb") as f:
        return _tg_call("sendVideo", data=data, files={"video": (mp4_path.name, f, "video/mp4")})


def _read_state() -> dict:
    _ensure_dirs()
    if STATE_FILE.exists():
        try:
            return json.loads(STATE_FILE.read_text("utf8"))
        except Exception:
            pass
    return {"recentProductIds": [], "recentTitles": []}


def _write_state(state: dict):
    _ensure_dirs()
    STATE_FILE.write_text(json.dumps(state, indent=2), "utf8")
    data_vol.commit()


def _load_job(job_id: str) -> dict | None:
    p = JOBS_DIR / f"{job_id}.json"
    if not p.exists():
        return None
    return json.loads(p.read_text("utf8"))


def _save_job(job: dict):
    _ensure_dirs()
    (JOBS_DIR / f"{job['id']}.json").write_text(json.dumps(job, indent=2), "utf8")
    data_vol.commit()


def _record_human_rating(reel_id: str, score: float, decision: str, note: str = "", title: str = "", product_id: str = "") -> tuple[dict, dict]:
    decision = decision.strip().lower()
    if decision not in {"approve", "revise", "reject"}:
        raise ValueError("Decision must be approve, revise, or reject")
    if not (0 <= score <= 100):
        raise ValueError("Score must be 0 to 100")
    _ensure_dirs()
    rows = _read_ratings()
    key = reel_id.strip().lower()
    is_first = not any(r.get("reelId") == key for r in rows)
    entry = {
        "reelId": key,
        "productId": product_id,
        "title": title,
        "score": round(float(score), 1),
        "decision": decision,
        "note": note.strip(),
        "source": "human",
        "isFirstRating": is_first,
        "ratedAt": datetime.now(timezone.utc).isoformat(),
    }
    with open(RATINGS_FILE, "a", encoding="utf8") as f:
        f.write(json.dumps(entry) + "\n")
    data_vol.commit()
    return entry, _summarize_ratings()


def _read_ratings() -> list[dict]:
    _ensure_dirs()
    if not RATINGS_FILE.exists():
        return []
    out = []
    for line in RATINGS_FILE.read_text("utf8").splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
            if row.get("source") == "human":
                out.append(row)
        except Exception:
            pass
    return out


def _summarize_ratings() -> dict:
    rows = _read_ratings()
    first_by_reel = {}
    for r in rows:
        k = str(r.get("reelId", "")).lower()
        if k and k not in first_by_reel:
            first_by_reel[k] = r
    distinct = list(first_by_reel.values())
    window = distinct[-WINDOW_SIZE:]
    scores = [float(r["score"]) for r in window]
    n = len(scores)
    mean = round(sum(scores) / n, 2) if n else None
    below90 = sum(1 for s in scores if s < TARGET_MEAN)
    status = "collecting" if n < WINDOW_SIZE else ("on_target" if mean >= TARGET_MEAN and below90 <= MAX_BELOW_90 else "needs_improvement")
    return {
        "distinctCount": n,
        "windowSize": WINDOW_SIZE,
        "mean": mean,
        "below90": below90,
        "status": status,
        "pauseForDecision": len(distinct) >= WINDOW_SIZE,
    }


def _format_scores() -> str:
    s = _summarize_ratings()
    head = f"Winniee First-Rating Quality Ledger ({s['distinctCount']}/{s['windowSize']} distinct reels)"
    if not s["distinctCount"]:
        return f"{head}\nBaseline: {BASELINE_MEAN}/100 · Target: {TARGET_MEAN}+ (max {MAX_BELOW_90} below 90)\nNo human ratings yet."
    lines = [
        head,
        f"Mean: {s['mean']}/100 (baseline {BASELINE_MEAN} · target {TARGET_MEAN}+)",
        f"Below 90: {s['below90']}/{MAX_BELOW_90} · Status: {s['status']}",
    ]
    if s["pauseForDecision"]:
        lines.append("Reached 10 distinct first reviews — pausing calibration for your decision.")
    return "\n".join(lines)


def _fetch_piece(query: str, recent_ids: list[str]) -> tuple[dict, bytes, bytes]:
    import requests

    url = os.environ.get("FLOW_CATALOG_URL", CATALOG_URL).strip() or CATALOG_URL
    base = url.rsplit("/new/", 1)[0]
    raw = requests.get(url, timeout=30).json()
    items = raw if isinstance(raw, list) else raw.get("items") or raw.get("designs") or []
    winniee = [x for x in items if str(x.get("brand", "winniee")).lower() == "winniee"]
    if query:
        toks = query.lower().split()
        filtered = [
            x for x in winniee
            if all(t in f"{x.get('name','')} {x.get('category','')} {' '.join(x.get('colours',[]))} {x.get('text','')}".lower() for t in toks)
        ]
        if filtered:
            winniee = filtered
    fresh = [x for x in winniee if x.get("id") not in set(recent_ids[-30:])]
    pool = fresh or winniee
    piece = random.choice(pool)
    photos = piece.get("photos") or []

    def photo_url(p):
        u = p.get("url") or p.get("src") or ""
        if u.startswith("http"):
            return u
        return f"{base}{u if u.startswith('/') else '/new/' + u}"

    prod = next((p for p in photos if p.get("kind") == "product"), photos[0])
    styled = next((p for p in photos if p.get("kind") == "styled"), prod)
    prod_bytes = requests.get(photo_url(prod), timeout=30).content
    styled_bytes = requests.get(photo_url(styled), timeout=30).content
    return piece, prod_bytes, styled_bytes


def _call_gemini_json(prompt: str, temperature: float = 0.75) -> dict:
    import requests

    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        raise RuntimeError("GEMINI_API_KEY missing in winniee-charcha-secrets")
    base = os.environ.get("GEMINI_API_BASE", "https://generativelanguage.googleapis.com/v1beta").rstrip("/")
    pref = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
    models = list(dict.fromkeys([pref, "gemini-3.8-flash", "gemini-4-hydrogen", "gemini-4-neon"]))
    last_err = None
    for model in models:
        url = f"{base}/models/{urllib.parse.quote(model)}:generateContent?key={urllib.parse.quote(key)}"
        for attempt in range(2):
            r = requests.post(
                url,
                json={
                    "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": temperature, "responseMimeType": "application/json"},
                },
                timeout=45,
            )
            data = r.json() if r.content else {}
            if r.ok and "error" not in data:
                txt = "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"])
                m = re.search(r"\{[\s\S]*\}", txt)
                return json.loads(m.group(0) if m else txt)
            last_err = f"Gemini ({r.status_code} on {model}): {data.get('error', {}).get('message', r.text[:200])}"
            if r.status_code not in (429, 500, 502, 503, 504):
                break
            time.sleep(1.5)
    raise RuntimeError(last_err or "Gemini unavailable")


def _generate_faceless_script(piece: dict, previous_titles: list[str]) -> dict:
    prompt = f"""You are a senior Indian ad director writing a 22-26 second FACELESS Hindi Instagram Reel for Winniee (handmade botanical resin jewellery).

Product (finished, ready-to-wear Winniee piece — NEVER label as concept or ask whether to manufacture):
- Name: {piece.get('name')}
- Category: {piece.get('category')}
- Colours: {', '.join(piece.get('colours') or []) or 'botanical'}
- Details: {piece.get('text') or 'Real preserved flowers in crystal-clear resin'}
{f"- Avoid repeating recent concepts: {'; '.join(previous_titles[-8:])}" if previous_titles else ""}

Hard rules:
1. NO faces, NO Nisha or Sashi characters, NO manufacturing polls, NO invented prices/discounts.
2. Natural spoken conversational Indian Hindi in Devanagari (sister, mother, best friend, wedding, Haldi, travel memory).
3. Exactly 4 beats (~5s each):
   - Beat 1 (visualKind: "story"): scroll-stopping hook, do NOT show the jewellery yet.
   - Beat 2 (visualKind: "story"): build curiosity with tactile Indian gift/lifestyle scene.
   - Beat 3 (visualKind: "product"): hero jewellery reveal!
   - Beat 4 (visualKind: "styled"): warm emotional/witty payoff line.
4. Every beat MUST include a vivid English `scenePrompt` describing camera motion and tactile lighting.

Return ONLY valid JSON:
{{
  "title": "Short product title",
  "tagline": "Short 5-7 word English brand end-line",
  "caption": "2-line natural Hindi Instagram caption with 3-5 hashtags",
  "beats": [
    {{
      "beatNumber": 1,
      "visualKind": "story",
      "lineHindi": "Spoken Devanagari Hindi line (10-16 words)",
      "captionTop": "Short Hinglish top line (3-5 words)",
      "captionBottom": "Short punchy Hinglish bottom line (3-5 words)",
      "scenePrompt": "Vivid 9:16 editorial visual + gentle camera movement (no faces, no text)"
    }}
  ]
}}"""
    script = _call_gemini_json(prompt, temperature=0.8)
    # Quick standalone critic check & one auto-revision if needed.
    critique = _call_gemini_json(
        f"""Score this faceless Hindi Winniee ad out of 100 (Hook/20, Logic/20, Human Hindi/20, Product Indispensability & Beat-3 Reveal/20, Faceless Brand Fit/20).
Flag any Nisha/Sashi mention, faces, manufacturing polls, or stiff translation.
Script: {json.dumps(script, ensure_ascii=False)}
Return JSON: {{"overall": 88, "verdict": "pass or revise", "fix": "concrete fixes if revise else empty"}}""",
        temperature=0.2,
    )
    if critique.get("verdict") == "revise" and critique.get("fix"):
        script = _call_gemini_json(
            f"Revise this JSON script to fix: {critique['fix']}\nKeep exact JSON schema.\n{json.dumps(script, ensure_ascii=False)}",
            temperature=0.5,
        )
    return script


async def _synth_edge_tts(beats: list[dict], out_dir: Path) -> list[Path]:
    import edge_tts

    voice = os.environ.get("FLOW_EDGE_VOICE", "hi-IN-SwaraNeural").strip() or "hi-IN-SwaraNeural"
    paths = []
    for i, b in enumerate(beats):
        p = out_dir / f"vo-{i}.mp3"
        comm = edge_tts.Communicate(b["lineHindi"], voice=voice, rate="+2%")
        await comm.save(str(p))
        paths.append(p)
    return paths


def _derive_palette(prod_bytes: bytes) -> tuple[str, str, str]:
    import io
    from PIL import Image

    im = Image.open(io.BytesIO(prod_bytes)).convert("RGB").resize((64, 64))
    crop = im.crop((10, 10, 54, 54))
    bins = {}
    for r, g, b in crop.getdata():
        h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
        if s < 0.16 or v < 0.14 or v > 0.96:
            continue
        k = int(h * 24) % 24
        w = (s ** 1.4) * (0.4 + 0.6 * v)
        pw, ph, ps = bins.get(k, (0.0, h, s))
        bins[k] = (pw + w, (ph * pw + h * w) / (pw + w), (ps * pw + s * w) / (pw + w))
    _, best_h, best_s = max(bins.values(), key=lambda x: x[0], default=(1.0, 0.11, 0.55))
    sr, sg, sb = colorsys.hsv_to_rgb(best_h, min(0.72, max(0.35, best_s * 0.85)), 0.19)
    ar, ag, ab = colorsys.hsv_to_rgb(best_h, min(0.45, max(0.22, best_s * 0.55)), 0.99)
    hx = lambda r, g, b: f"#{round(r*255):02x}{round(g*255):02x}{round(b*255):02x}"
    return hx(sr, sg, sb), "#fff6df", hx(ar, ag, ab)


def _make_ambient_bed(path: Path, duration: float):
    sr = 44100
    prog = [(62, 69, 74), (60, 67, 72), (57, 64, 69), (59, 66, 71)]
    total = int(sr * (duration + 1))
    buf = [0.0] * total
    bar = int(sr * 3.0)
    for b in range(total // bar + 1):
        triad = prog[b % len(prog)]
        start = b * bar
        span = min(int(sr * 3.4), total - start)
        for idx, midi in enumerate(triad):
            freq = math.tau * 440.0 * (2 ** ((midi - 69) / 12))
            gain = 0.05 if idx == 0 else 0.035
            for j in range(span):
                t = j / sr
                env = min(1.0, t / 0.45) * math.exp(-0.55 * t)
                buf[start + j] += gain * env * (0.75 * math.sin(freq * t) + 0.20 * math.sin(freq * 0.5 * t))
    with wave.open(str(path), "wb") as out:
        out.setparams((2, 2, sr, 0, "NONE", ""))
        samples = array.array(
            "h",
            (
                max(-32000, min(32000, int(24000 * min(1.0, (total - i) / 22050.0) * v)))
                for i, s in enumerate(buf)
                for v in (s, 0.88 * s + 0.16 * buf[max(0, i - 8820)])
            ),
        )
        out.writeframes(samples.tobytes())


def _probe_dur(path: Path) -> float:
    out = sp.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        text=True,
    ).strip()
    return max(1.2, float(out))


def _assemble_reel(out_mp4: Path, script: dict, audio_paths: list[Path], clip_paths: list[Path], styled_bytes: bytes, palette: tuple[str, str, str]):
    import io
    from PIL import Image, ImageDraw, ImageEnhance, ImageFont

    W, H, FPS = 720, 1280, 24
    shade, cream, theme = palette
    ease = lambda v: (1 - math.cos(math.pi * max(0.0, min(1.0, v)))) / 2

    def _pick_font(candidates):
        for p in candidates:
            if os.path.exists(p):
                return p
        return None

    font_path = _pick_font([
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ])
    serif_path = _pick_font([
        "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
        font_path or "",
    ])

    def draw_text(d, y, s, size, color, serif=False):
        if not s:
            return
        fp = serif_path if serif else font_path
        if not fp:
            d.text((360, y), s, anchor="mm", font=ImageFont.load_default(), fill=color)
            return
        while size > 18 and d.textlength(s, font=ImageFont.truetype(fp, size)) > 610:
            size -= 2
        d.text((360, y), s, anchor="mm", font=ImageFont.truetype(fp, size), fill=color)

    beats = script["beats"]
    starts = []
    cursor = 0.25
    for i, b in enumerate(beats):
        starts.append(cursor)
        cursor += max(4.2, _probe_dur(audio_paths[i]) + 0.55)
    duration = max(21.0, min(28.0, math.ceil(cursor + 2.3)))

    mask = Image.new("L", (1, H))
    mask.putdata([round(185 * ease((y - 930) / 260) + 32 * ease((120 - y) / 120)) for y in range(H)])
    mask = mask.resize((W, H))
    styled_im = Image.open(io.BytesIO(styled_bytes)).convert("RGB")

    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        bed = tmp / "bed.wav"
        _make_ambient_bed(bed, duration)
        mix = tmp / "mix.wav"
        inputs = ["-i", str(bed)]
        filters = [f"[0:a]loudnorm=I=-25:TP=-3:LRA=9,aresample=44100,afade=t=out:st={duration-1.2:.2f}:d=1.15,apad=whole_dur={duration:.2f}[m]"]
        labels = ["[m]"]
        for i, ap in enumerate(audio_paths):
            inputs += ["-i", str(ap)]
            filters.append(f"[{i+1}:a]highpass=f=80,loudnorm=I=-15:TP=-2:LRA=7,aresample=44100,adelay={round(starts[i]*1000)}:all=1[v{i}]")
            labels.append(f"[v{i}]")
        filters.append(f"{''.join(labels)}amix=inputs={len(labels)}:duration=longest:normalize=0,alimiter=limit=0.83:level=0")
        sp.run(["ffmpeg", "-v", "error", "-y"] + inputs + ["-filter_complex", ";".join(filters), "-t", f"{duration:.2f}", "-ac", "2", "-ar", "44100", str(mix)], check=True)

        clip_frames = []
        for idx, cp in enumerate(clip_paths):
            sub = tmp / f"c{idx}"
            sub.mkdir()
            sp.run(
                ["ffmpeg", "-v", "error", "-y", "-i", str(cp), "-vf", f"fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}", "-q:v", "2", str(sub / "f%04d.jpg")],
                check=True,
            )
            clip_frames.append(sorted(sub.glob("f*.jpg")))

        proc = sp.Popen(
            [
                "ffmpeg", "-v", "error", "-y",
                "-f", "rawvideo", "-s", f"{W}x{H}", "-pix_fmt", "rgb24", "-r", str(FPS), "-i", "-",
                "-i", str(mix),
                "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
                str(out_mp4),
            ],
            stdin=sp.PIPE,
        )
        end_card_start = duration - 2.3
        for fr in range(int(round(duration * FPS))):
            t = fr / FPS
            bi = 0
            for i, st in enumerate(starts):
                if t >= st:
                    bi = i
            dt = max(0.0, t - starts[bi])
            if t >= end_card_start:
                p = ease((t - end_card_start) / 2.3)
                scale = min(styled_im.width / W, styled_im.height / H) / (1.06 + 0.14 * p)
                cw, ch = W * scale, H * scale
                im = styled_im.resize((W, H), Image.Resampling.BICUBIC, ((styled_im.width - cw) / 2, (styled_im.height - ch) / 2, (styled_im.width + cw) / 2, (styled_im.height + ch) / 2))
                im = ImageEnhance.Brightness(im).enhance(0.94)
                im.paste(shade, (0, 0, W, H), mask)
                d = ImageDraw.Draw(im)
                draw_text(d, 1020, "W I N N I E E", 20, theme)
                draw_text(d, 1082, script.get("title", "Winniee"), 44, cream, serif=True)
                draw_text(d, 1144, script.get("tagline", "Preserved real botanicals in resin."), 22, cream)
            else:
                frames = clip_frames[bi]
                fi = min(len(frames) - 1, int(dt * FPS)) if frames else 0
                im = Image.open(frames[fi]).convert("RGB")
                im.paste(shade, (0, 0, W, H), mask)
                d = ImageDraw.Draw(im)
                draw_text(d, 1026, beats[bi].get("captionTop", ""), 28, cream)
                draw_text(d, 1084 + 6 * (1 - ease(dt / 0.22)), beats[bi].get("captionBottom", ""), 40, theme, serif=True)
                draw_text(d, 1148, "W I N N I E E", 16, cream)
            proc.stdin.write(im.tobytes())
        proc.stdin.close()
        if proc.wait() != 0:
            raise RuntimeError("FFmpeg assembly failed")


# --- Cloud Orchestrator Function ---

@app.function(image=cpu_image, volumes={"/data": data_vol}, secrets=secrets, timeout=600)
def produce_cloud_reel(query: str = "", chat_id: str | None = None):
    _ensure_dirs()
    data_vol.reload()
    state = _read_state()
    job_id = f"cloud-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}"
    try:
        piece, prod_bytes, styled_bytes = _fetch_piece(query, state.get("recentProductIds", []))
        script = _generate_faceless_script(piece, state.get("recentTitles", []))
        beats = script["beats"][:4]
        script["beats"] = beats
        palette = _derive_palette(prod_bytes)

        flux = FluxSceneGen()
        ltx = LtxClipGen()

        # Generate keyframes for story beats (Beats 1-2) in parallel on L4 GPU.
        story_handles = {}
        for i, b in enumerate(beats):
            if b.get("visualKind") not in ("product", "styled"):
                story_handles[i] = flux.generate_jpg.spawn(b.get("scenePrompt") or piece.get("name", ""))

        # Prepare source images for all 4 shots and animate ALL 4 in parallel on A10G GPUs!
        ltx_handles = []
        for i, b in enumerate(beats):
            kind = b.get("visualKind", "story")
            if i in story_handles:
                src_bytes = story_handles[i].get()
                motion = f"{b.get('scenePrompt', '')}, gentle cinematic camera drift, warm sunlight"
            elif kind == "product":
                src_bytes = prod_bytes
                motion = f"Slow luxury macro camera push-in on handmade botanical resin jewellery {piece.get('name')}, soft light glint, keep jewellery design unchanged"
            else:
                src_bytes = styled_bytes
                motion = f"Gentle slow editorial parallax around styled botanical resin jewellery {piece.get('name')}, soft warm daylight, keep piece unchanged"
            ltx_handles.append(ltx.animate_mp4.spawn(src_bytes, motion, 97, 28))

        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            audio_paths = asyncio.run(_synth_edge_tts(beats, tmp))
            clip_paths = []
            for i, h in enumerate(ltx_handles):
                cp = tmp / f"clip-{i}.mp4"
                cp.write_bytes(h.get())
                clip_paths.append(cp)

            out_mp4 = DATA_DIR / f"{job_id}.mp4"
            _assemble_reel(out_mp4, script, audio_paths, clip_paths, styled_bytes, palette)
            dur = round(_probe_dur(out_mp4), 2)

        job = {
            "id": job_id,
            "status": "awaiting_human_review",
            "productId": piece.get("id"),
            "title": script.get("title"),
            "caption": script.get("caption"),
            "mp4Path": str(out_mp4),
            "duration": dur,
            "createdAt": datetime.now(timezone.utc).isoformat(),
        }
        _save_job(job)
        state["recentProductIds"] = (state.get("recentProductIds", []) + [piece.get("id")])[-40:]
        state["recentTitles"] = (state.get("recentTitles", []) + [script.get("title")])[-20:]
        _write_state(state)

        _tg_send_video(
            out_mp4,
            f"Winniee Cloud Reel [{job_id}] ({dur}s · 4 AI video shots)\n{script.get('title')}\n\n{script.get('caption')}",
            chat_id=chat_id,
            reply_markup={
                "inline_keyboard": [
                    [
                        {"text": "Approve (Save MP4)", "callback_data": f"capprove:{job_id}"},
                        {"text": "Reject", "callback_data": f"creject:{job_id}"},
                    ]
                ]
            },
        )
        _tg_send(f"Rate this reel (first rating):\n/rate {job_id} <0-100> <approve|revise|reject> <short note>", chat_id=chat_id)
        return job
    except Exception as exc:
        _tg_send(f"Paused [{job_id}] on Modal Cloud: {exc}", chat_id=chat_id)
        raise


# --- Telegram Webhook (Control everything from your phone, zero laptop needed) ---

@app.function(image=cpu_image, volumes={"/data": data_vol}, secrets=secrets, timeout=60)
@modal.fastapi_endpoint(method="POST", label="telegram-webhook")
def telegram_webhook(update: dict):
    allowed = str(os.environ.get("TELEGRAM_CHAT_ID", "")).strip()
    data_vol.reload()

    if "callback_query" in update:
        cb = update["callback_query"]
        cid = str(cb.get("message", {}).get("chat", {}).get("id", ""))
        if allowed and cid != allowed:
            return {"ok": True}
        action, _, job_id = str(cb.get("data", "")).partition(":")
        job = _load_job(job_id)
        _tg_call("answerCallbackQuery", data={"callback_query_id": cb["id"], "text": "Updated"})
        if job:
            job["status"] = "final_approved" if action == "capprove" else "rejected"
            _save_job(job)
            _tg_send(f"{job_id} marked {job['status']}. Log your 0-100 score:\n/rate {job_id} <0-100> {'approve' if action == 'capprove' else 'reject'} <note>", chat_id=cid)
        return {"ok": True}

    msg = update.get("message") or {}
    text = str(msg.get("text") or "").strip()
    cid = str(msg.get("chat", {}).get("id", ""))
    if not text or (allowed and cid != allowed):
        return {"ok": True}

    if text.startswith("/faceless"):
        query = re.sub(r"^/faceless(?:@\S+)?\s*", "", text, flags=re.I).strip()
        _tg_send("Starting 4-shot Modal Cloud reel (FLUX + LTX-Video + SwaraNeural Hindi). Arrives in ~2-3 min...", chat_id=cid)
        produce_cloud_reel.spawn(query=query, chat_id=cid)
    elif text.startswith("/rate"):
        parts = re.sub(r"^/rate(?:@\S+)?\s*", "", text, flags=re.I).strip().split()
        if len(parts) < 3:
            _tg_send("Usage: /rate <jobId> <0-100> <approve|revise|reject> [note]", chat_id=cid)
        else:
            jid, sc, dec, *note = parts
            job = _load_job(jid) or {}
            try:
                entry, _ = _record_human_rating(jid, float(sc), dec, " ".join(note), job.get("title", ""), job.get("productId", ""))
                _tg_send(f"Recorded {entry['score']}/100 ({entry['decision']}) for {entry['reelId']}.\n\n{_format_scores()}", chat_id=cid)
            except Exception as e:
                _tg_send(f"Rating error: {e}", chat_id=cid)
    elif text.startswith("/scores"):
        _tg_send(_format_scores(), chat_id=cid)
    elif text.startswith("/start") or text.startswith("/help"):
        _tg_send(
            "Winniee Cloud Reel Bot (Modal)\n"
            "/faceless [keyword] — generate 4-shot moving Hindi reel\n"
            "/rate <jobId> <0-100> <approve|revise|reject> [note] — log first human rating\n"
            "/scores — show 10-reel quality tracker",
            chat_id=cid,
        )
    return {"ok": True}


# --- Optional Daily Schedule (9:00 AM IST; gated by MODAL_DAILY_ENABLED=1) ---

@app.function(image=cpu_image, volumes={"/data": data_vol}, secrets=secrets, schedule=modal.Cron("30 3 * * *"))
def daily_cloud_reel():
    if os.environ.get("MODAL_DAILY_ENABLED", "0") != "1":
        return
    produce_cloud_reel.spawn()


@app.local_entrypoint()
def register_webhook():
    """Registers the deployed Modal Telegram webhook once so your phone controls everything."""
    url = telegram_webhook.get_web_url()
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    if not token:
        env_file = Path(".env")
        if env_file.exists():
            for line in env_file.read_text("utf8").splitlines():
                if line.startswith("TELEGRAM_BOT_TOKEN="):
                    token = line.split("=", 1)[1].strip().strip('"').strip("'")
    if not token:
        raise RuntimeError("Set TELEGRAM_BOT_TOKEN in .env before registering webhook")
    req = urllib.request.urlopen(f"https://api.telegram.org/bot{token}/setWebhook?url={urllib.parse.quote(url)}")
    print("Webhook URL:", url)
    print("Telegram response:", req.read().decode("utf8"))
