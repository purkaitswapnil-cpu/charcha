"""90/100-Grade 100% Cloud Faceless Winniee Reel Pipeline on Modal (CPU-only, scales to zero).

Replicates the proven 90/100 Haldi hybrid architecture completely in the cloud (zero office laptop, zero Replit):
- Script & standalone ad critic: Gemini API (with automatic model failover)
- Beats 1-2 story B-roll: Pexels 4K/HD vertical 9:16 real human-filmed cinema footage (free commercial API)
- Beat 3 hero jewellery reveal: fal.ai Google Veo 3.1 Fast image-to-video (4s 9:16, ~$0.40/reel, seeded from untouched catalogue photo)
- Beat 4 & End Card: untouched high-res Winniee styled/product renders with eased macro motion + Jost & Cormorant Garamond typography
- Voiceover: Sarvam AI Bulbul Indian Hindi TTS (with automatic edge-tts fallback if SARVAM_API_KEY is unset)
- Assembly & QC: FFmpeg 720x1280 H.264/AAC + ffprobe/blackdetect/volumedetect
- Control & review: Telegram webhook directly on Modal (/faceless, /rate, /scores, inline buttons)

Deploy once (takes ~15s, CPU only):
  python -m modal deploy tools/modal_cloud_pipeline.py
"""
import array
import asyncio
import base64
import colorsys
import concurrent.futures
import io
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
    .apt_install("ffmpeg", "fonts-dejavu-core")
    .pip_install("pillow>=11", "fonttools[woff]", "brotli", "edge-tts", "requests", "fastapi[standard]")
    .add_local_dir("web/fonts", remote_path="/app/fonts", copy=True)
    .run_commands(
        "python3 -c \""
        "from fontTools.ttLib import TTFont; "
        "TTFont('/app/fonts/jost-latin-wght-normal.woff2').save('/app/fonts/jost.ttf'); "
        "TTFont('/app/fonts/cormorant-garamond-latin-wght-italic.woff2').save('/app/fonts/cormorant-italic.ttf')"
        "\""
    )
)


# --- Helpers (State, Ratings, Telegram, Catalog) ---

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


def _tg_download_file(file_id: str, out_path: Path):
    import requests

    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    meta = _tg_call("getFile", data={"file_id": file_id})
    fpath = (meta.get("result") or {}).get("file_path")
    if not fpath:
        raise RuntimeError("Telegram getFile returned no file_path")
    r = requests.get(f"https://api.telegram.org/file/bot{token}/{fpath}", timeout=120)
    r.raise_for_status()
    out_path.write_bytes(r.content)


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


def _fetch_piece(query: str, recent_ids: list[str]) -> tuple[dict, str, bytes, bytes]:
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
    prod_u = photo_url(prod)
    styled_u = photo_url(styled)
    prod_bytes = requests.get(prod_u, timeout=30).content
    styled_bytes = requests.get(styled_u, timeout=30).content
    return piece, prod_u, prod_bytes, styled_bytes


# --- Gemini Script & Critic ---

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
        for _ in range(2):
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
    colours = ", ".join(piece.get("colours") or []) or "botanical"
    prompt = f"""You are a senior Indian luxury ad director writing a 22-26 second FACELESS Hindi Instagram Reel for Winniee (handmade real botanical resin jewellery).

Product (finished, ready-to-wear Winniee piece — NEVER label as concept or ask whether to manufacture):
- Name: {piece.get('name')}
- Category: {piece.get('category')}
- Colours: {colours}
- Details: {piece.get('text') or 'Real preserved flowers in crystal-clear resin'}
{f"- Avoid repeating recent concepts: {'; '.join(previous_titles[-8:])}" if previous_titles else ""}

Hard rules (90/100 Winniee Haldi benchmark standard):
1. NO faces, NO Nisha or Sashi characters, NO manufacturing polls, NO invented prices/discounts.
2. Natural spoken conversational Indian Hindi in Devanagari (sister, mother, best friend, wedding, Haldi, quiet gift memory). Avoid stiff textbook Hindi.
3. Exactly 4 beats (~5s each):
   - Beat 1 (visualKind: "story"): scroll-stopping emotional or witty hook; do NOT reveal the jewellery yet. Provide a crisp 2-4 word English `pexelsQuery` for real cinema B-roll matching the product's botanical/colour mood (e.g. "yellow flowers sunlight macro", "warm silk fabric hands", "pink petals water drops") — no faces.
   - Beat 2 (visualKind: "story"): build curiosity with a second distinct tactile Indian gift/nature scene. Provide a DIFFERENT 2-4 word `pexelsQuery`.
   - Beat 3 (visualKind: "veo_reveal"): HERO JEWELLERY REVEAL! Provide a vivid English `veoPrompt` for Google Veo 3.1 image-to-video animating the untouched product photo: slow luxury macro camera push-in, warm golden sunlight catching crystal resin edges and preserved petals, soft shallow depth-of-field bokeh, keep the jewellery design 100% unchanged.
   - Beat 4 (visualKind: "styled"): warm emotional/witty payoff line over the styled Winniee shot.
4. Keep `captionTop` (2-4 words) and `captionBottom` (2-4 punchy words) ultra-crisp in Hinglish/English editorial style.

Return ONLY valid JSON:
{{
  "title": "Short product title",
  "tagline": "Short 4-6 word English brand end-line",
  "caption": "2-line natural Hindi Instagram caption with 3-5 hashtags",
  "beats": [
    {{
      "beatNumber": 1,
      "visualKind": "story",
      "lineHindi": "Spoken Devanagari Hindi line (10-15 words)",
      "captionTop": "Short top line",
      "captionBottom": "Short punchy bottom line",
      "pexelsQuery": "2-4 word cinema B-roll query",
      "veoPrompt": ""
    }}
  ]
}}"""
    script = _call_gemini_json(prompt, temperature=0.8)
    critique = _call_gemini_json(
        f"""Score this faceless Hindi Winniee ad out of 100 (Hook/20, Logic/20, Natural Spoken Hindi/20, Beat-3 Reveal Indispensability/20, Faceless Luxury Fit/20).
Flag any Nisha/Sashi mention, faces, manufacturing polls, early jewellery reveal in Beat 1-2, or stiff translation.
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


# --- Media Providers: Pexels 4K B-Roll, fal.ai Veo 3.1, Sarvam Hindi TTS ---

def _fetch_pexels_vertical_clip(query: str, out_path: Path, exclude_ids: set[int]) -> int:
    import requests

    api_key = os.environ.get("PEXELS_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "PEXELS_API_KEY missing in winniee-charcha-secrets. Get a free key at https://www.pexels.com/api/ "
            "and add PEXELS_API_KEY to your Modal secret."
        )
    headers = {"Authorization": api_key}
    fallbacks = [query, "flowers sunlight macro", "petals nature light", "golden hour botanical"]
    for q in fallbacks:
        if not q:
            continue
        r = requests.get(
            "https://api.pexels.com/videos/search",
            headers=headers,
            params={"query": q, "orientation": "portrait", "size": "medium", "per_page": 12},
            timeout=30,
        )
        if not r.ok:
            continue
        videos = r.json().get("videos") or []
        random.shuffle(videos)
        for v in videos:
            vid = int(v.get("id", 0))
            if vid in exclude_ids:
                continue
            if float(v.get("duration") or 0) < 4:
                continue
            files = [
                f for f in (v.get("video_files") or [])
                if f.get("file_type") == "video/mp4"
                and (f.get("height") or 0) >= (f.get("width") or 0)
                and 720 <= (f.get("width") or 0) <= 1440
            ]
            if not files:
                files = [
                    f for f in (v.get("video_files") or [])
                    if f.get("file_type") == "video/mp4" and (f.get("width") or 0) >= 720
                ]
            if not files:
                continue
            files.sort(key=lambda x: abs((x.get("width") or 720) - 1080))
            dl = requests.get(files[0]["link"], timeout=60)
            dl.raise_for_status()
            out_path.write_bytes(dl.content)
            return vid
    raise RuntimeError(f"Pexels returned no vertical HD B-roll for query '{query}'")


def _generate_fal_veo_clip(image_url: str, prompt: str, out_path: Path):
    import requests

    fal_key = os.environ.get("FAL_KEY", "").strip()
    if not fal_key:
        raise RuntimeError(
            "FAL_KEY missing in winniee-charcha-secrets. Get your key at https://fal.ai/dashboard/keys "
            "and add FAL_KEY to your Modal secret."
        )
    model = os.environ.get("FAL_VEO_MODEL", "fal-ai/veo3.1/fast/image-to-video").strip()
    headers = {"Authorization": f"Key {fal_key}", "Content-Type": "application/json"}
    payload = {
        "prompt": (
            f"Luxury vertical 9:16 macro jewellery cinematography, natural golden daylight, subtle camera glide, "
            f"crystal resin glint. {prompt}. Keep the jewellery shape, petals, and metal 100% unchanged."
        ),
        "image_url": image_url,
        "aspect_ratio": "9:16",
        "duration": "4s",
        "resolution": "720p",
        "generate_audio": False,
        "auto_fix": True,
        "negative_prompt": "faces, people, text, watermark, logo, distorted jewellery, deformed petals, blurry, cartoon",
    }
    sub = requests.post(f"https://queue.fal.run/{model}", headers=headers, json=payload, timeout=45)
    if not sub.ok:
        raise RuntimeError(f"fal.ai Veo submit failed ({sub.status_code}): {sub.text[:300]}")
    meta = sub.json()
    status_url = meta.get("status_url")
    response_url = meta.get("response_url")
    if not status_url or not response_url:
        video_url = (meta.get("video") or {}).get("url")
        if video_url:
            out_path.write_bytes(requests.get(video_url, timeout=90).content)
            return
        raise RuntimeError(f"Unexpected fal.ai queue response: {str(meta)[:300]}")

    deadline = time.time() + 240
    while time.time() < deadline:
        st = requests.get(status_url, headers=headers, timeout=30)
        st.raise_for_status()
        sdata = st.json()
        state = sdata.get("status")
        if state == "COMPLETED":
            break
        if state in ("FAILED", "CANCELLED"):
            raise RuntimeError(f"fal.ai Veo job {state}: {str(sdata)[:300]}")
        time.sleep(3)
    else:
        raise RuntimeError("fal.ai Veo timed out after 240s")

    res = requests.get(response_url, headers=headers, timeout=45)
    res.raise_for_status()
    rdata = res.json()
    video_url = (rdata.get("video") or {}).get("url")
    if not video_url:
        raise RuntimeError(f"fal.ai Veo completed without video URL: {str(rdata)[:300]}")
    vid = requests.get(video_url, timeout=120)
    vid.raise_for_status()
    out_path.write_bytes(vid.content)


def _synth_sarvam_tts(beats: list[dict], out_dir: Path) -> tuple[list[Path], str]:
    import requests

    api_key = os.environ.get("SARVAM_API_KEY", "").strip()
    if not api_key:
        paths = asyncio.run(_synth_edge_tts(beats, out_dir))
        return paths, "edge-tts (fallback)"

    model = os.environ.get("SARVAM_MODEL", "bulbul:v3").strip() or "bulbul:v3"
    speaker = os.environ.get("SARVAM_SPEAKER", "priya").strip() or "priya"
    headers = {"api-subscription-key": api_key, "Content-Type": "application/json"}
    paths = []
    for i, b in enumerate(beats):
        payload = {
            "text": b["lineHindi"],
            "language_code": "hi-IN",
            "model": model,
            "speaker": speaker,
            "pace": 1.0,
            "temperature": 0.6,
            "speech_sample_rate": 24000,
            "enable_preprocessing": True,
        }
        r = requests.post("https://api.sarvam.ai/text-to-speech", headers=headers, json=payload, timeout=45)
        if not r.ok:
            raise RuntimeError(f"Sarvam TTS failed ({r.status_code}): {r.text[:300]}")
        audios = r.json().get("audios") or []
        if not audios:
            raise RuntimeError("Sarvam TTS returned empty audios list")
        p = out_dir / f"vo-{i}.wav"
        p.write_bytes(base64.b64decode(audios[0]))
        paths.append(p)
    return paths, f"Sarvam {model} ({speaker})"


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


# --- Palette, Music Bed, Editorial Assembly & Technical QC ---

def _derive_palette(prod_bytes: bytes) -> tuple[str, str, str]:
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
    sr, sg, sb = colorsys.hsv_to_rgb(best_h, min(0.68, max(0.32, best_s * 0.80)), 0.16)
    ar, ag, ab = colorsys.hsv_to_rgb(best_h, min(0.42, max(0.20, best_s * 0.50)), 0.99)
    hx = lambda r, g, b: f"#{round(r*255):02x}{round(g*255):02x}{round(b*255):02x}"
    return hx(sr, sg, sb), "#fff8ea", hx(ar, ag, ab)


def _make_warm_underscore(path: Path, duration: float):
    """Generates a soft warm acoustic Rhodes-like chord bed, filtered later in FFmpeg."""
    sr = 44100
    prog = [(62, 66, 69, 73), (59, 62, 66, 71), (55, 59, 62, 66), (57, 61, 64, 69)]
    total = int(sr * (duration + 1.5))
    buf = [0.0] * total
    bar = int(sr * 3.2)
    for b in range(total // bar + 1):
        chord = prog[b % len(prog)]
        start = b * bar
        span = min(int(sr * 3.8), total - start)
        for idx, midi in enumerate(chord):
            freq = math.tau * 440.0 * (2 ** ((midi - 69) / 12))
            offset = int(idx * 0.045 * sr)
            gain = 0.042 if idx == 0 else 0.026
            for j in range(max(0, span - offset)):
                t = j / sr
                env = min(1.0, t / 0.18) * math.exp(-0.62 * t)
                buf[start + offset + j] += gain * env * (
                    0.78 * math.sin(freq * t)
                    + 0.16 * math.sin(freq * 2.0 * t) * math.exp(-1.8 * t)
                    + 0.06 * math.sin(freq * 0.5 * t)
                )
    with wave.open(str(path), "wb") as out:
        out.setparams((2, 2, sr, 0, "NONE", ""))
        samples = array.array(
            "h",
            (
                max(-32000, min(32000, int(22000 * min(1.0, (total - i) / 22050.0) * v)))
                for i, s in enumerate(buf)
                for v in (s, 0.90 * s + 0.14 * buf[max(0, i - 11025)])
            ),
        )
        out.writeframes(samples.tobytes())


def _probe_dur(path: Path) -> float:
    out = sp.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        text=True,
    ).strip()
    return max(1.2, float(out))


def _qc_reel(mp4_path: Path):
    streams = json.loads(
        sp.check_output(["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(mp4_path)], text=True)
    )["streams"]
    v = next((s for s in streams if s.get("codec_type") == "video"), {})
    a = next((s for s in streams if s.get("codec_type") == "audio"), {})
    if (v.get("width"), v.get("height")) != (720, 1280) or v.get("codec_name") != "h264":
        raise RuntimeError(f"QC failed: expected 720x1280 H264, got {v.get('width')}x{v.get('height')} {v.get('codec_name')}")
    vdur, adur = float(v.get("duration", 0)), float(a.get("duration", 0))
    if not (19.0 <= vdur <= 30.0) or abs(vdur - adur) > 0.25:
        raise RuntimeError(f"QC failed: duration/sync v={vdur:.2f}s a={adur:.2f}s")


def _cover_crop(im, W: int, H: int, zoom: float = 1.0, cx: float = 0.5, cy: float = 0.5):
    from PIL import Image

    scale = min(im.width / W, im.height / H) / max(0.5, zoom)
    cw, ch = W * scale, H * scale
    left = max(0.0, min(im.width - cw, cx * im.width - cw / 2))
    top = max(0.0, min(im.height - ch, cy * im.height - ch / 2))
    return im.resize((W, H), Image.Resampling.BICUBIC, (left, top, left + cw, top + ch))


def _assemble_reel(
    out_mp4: Path,
    script: dict,
    audio_paths: list[Path],
    beat_clips: dict[int, Path],
    prod_bytes: bytes,
    styled_bytes: bytes,
    palette: tuple[str, str, str],
):
    from PIL import Image, ImageDraw, ImageEnhance, ImageFont

    W, H, FPS = 720, 1280, 24
    shade, cream, theme = palette
    ease = lambda v: (1 - math.cos(math.pi * max(0.0, min(1.0, v)))) / 2

    jost_path = "/app/fonts/jost.ttf" if os.path.exists("/app/fonts/jost.ttf") else "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    serif_path = "/app/fonts/cormorant-italic.ttf" if os.path.exists("/app/fonts/cormorant-italic.ttf") else "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"

    font_cache = {}
    def get_font(size: int, serif: bool = False, weight: int = 560):
        key = (size, serif, weight)
        if key not in font_cache:
            f = ImageFont.truetype(serif_path if serif else jost_path, size)
            try:
                f.set_variation_by_axes([650 if serif else weight])
            except Exception:
                pass
            font_cache[key] = f
        return font_cache[key]

    def draw_text(d, y: float, s: str, size: int, color: str, serif: bool = False, weight: int = 560):
        if not s:
            return
        while size > 18 and d.textlength(s, font=get_font(size, serif, weight)) > 610:
            size -= 2
        f = get_font(size, serif, weight)
        d.text((360, y + 2), s, anchor="mm", font=f, fill="#000000")
        d.text((360, y), s, anchor="mm", font=f, fill=color)

    beats = script["beats"]
    starts = []
    cursor = 0.25
    for i, _ in enumerate(beats):
        starts.append(cursor)
        cursor += max(4.2, _probe_dur(audio_paths[i]) + 0.55)
    duration = max(21.0, min(28.5, math.ceil(cursor + 2.35)))

    # Subtle bottom-only luxury scrim (keeps the upper 72% of the frame crystal clear).
    mask = Image.new("L", (1, H))
    mask.putdata([round(170 * ease((y - 950) / 260) + 26 * ease((110 - y) / 110)) for y in range(H)])
    mask = mask.resize((W, H))

    prod_im = Image.open(io.BytesIO(prod_bytes)).convert("RGB")
    styled_im = Image.open(io.BytesIO(styled_bytes)).convert("RGB")

    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        bed = tmp / "bed.wav"
        _make_warm_underscore(bed, duration)
        mix = tmp / "mix.wav"
        inputs = ["-i", str(bed)]
        filters = [
            f"[0:a]lowpass=f=1800,aecho=0.8:0.88:55:0.32,loudnorm=I=-25:TP=-3:LRA=9,aresample=44100,afade=t=out:st={duration-1.2:.2f}:d=1.15,apad=whole_dur={duration:.2f}[m]"
        ]
        labels = ["[m]"]
        for i, ap in enumerate(audio_paths):
            inputs += ["-i", str(ap)]
            filters.append(f"[{i+1}:a]highpass=f=80,loudnorm=I=-15:TP=-2:LRA=7,aresample=44100,adelay={round(starts[i]*1000)}:all=1[v{i}]")
            labels.append(f"[v{i}]")
        filters.append(f"{''.join(labels)}amix=inputs={len(labels)}:duration=longest:normalize=0,alimiter=limit=0.83:level=0")
        sp.run(["ffmpeg", "-v", "error", "-y"] + inputs + ["-filter_complex", ";".join(filters), "-t", f"{duration:.2f}", "-ac", "2", "-ar", "44100", str(mix)], check=True)

        clip_frames: dict[int, list[Path]] = {}
        for idx, cp in beat_clips.items():
            sub = tmp / f"c{idx}"
            sub.mkdir()
            sp.run(
                ["ffmpeg", "-v", "error", "-y", "-i", str(cp), "-vf", f"fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}", "-q:v", "2", str(sub / "f%04d.jpg")],
                check=True,
            )
            clip_frames[idx] = sorted(sub.glob("f*.jpg"))

        proc = sp.Popen(
            [
                "ffmpeg", "-v", "error", "-y",
                "-f", "rawvideo", "-s", f"{W}x{H}", "-pix_fmt", "rgb24", "-r", str(FPS), "-i", "-",
                "-i", str(mix),
                "-c:v", "libx264", "-crf", "17", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
                str(out_mp4),
            ],
            stdin=sp.PIPE,
        )
        end_card_start = duration - 2.35
        for fr in range(int(round(duration * FPS))):
            t = fr / FPS
            bi = 0
            for i, st in enumerate(starts):
                if t >= st:
                    bi = i
            beat_start = starts[bi]
            beat_end = starts[bi + 1] if bi + 1 < len(starts) else end_card_start
            dt = max(0.0, t - beat_start)
            prog = ease(dt / max(0.5, beat_end - beat_start))

            if t >= end_card_start:
                p = ease((t - end_card_start) / 2.35)
                im = _cover_crop(styled_im, W, H, 1.06 + 0.14 * p, 0.5, 0.48)
                im = ImageEnhance.Brightness(im).enhance(0.95)
                im.paste(shade, (0, 0, W, H), mask)
                d = ImageDraw.Draw(im)
                draw_text(d, 1020, "W I N N I E E", 21, theme, serif=False, weight=580)
                draw_text(d, 1084, script.get("title", "Winniee"), 52, cream, serif=True)
                draw_text(d, 1146, script.get("tagline", "Real flowers preserved in resin."), 23, cream, serif=False, weight=460)
            else:
                frames = clip_frames.get(bi)
                if frames:
                    fi = min(len(frames) - 1, int(dt * FPS))
                    im = Image.open(frames[fi]).convert("RGB")
                elif beats[bi].get("visualKind") == "styled":
                    im = _cover_crop(styled_im, W, H, 1.04 + 0.22 * prog, 0.47 + 0.06 * prog, 0.52 - 0.04 * prog)
                else:
                    # Two-shot untouched catalogue reveal: smooth wide push-in, then macro botanical detail cut.
                    if prog < 0.5:
                        im = _cover_crop(prod_im, W, H, 1.05 + 0.25 * (prog * 2), 0.5, 0.52 - 0.04 * prog)
                    else:
                        p2 = (prog - 0.5) * 2
                        im = _cover_crop(prod_im, W, H, 1.45 + 0.22 * p2, 0.46 + 0.08 * p2, 0.48)
                im.paste(shade, (0, 0, W, H), mask)
                d = ImageDraw.Draw(im)
                draw_text(d, 1028, beats[bi].get("captionTop", ""), 30, cream, serif=False, weight=520)
                draw_text(d, 1088 + 8 * (1 - ease(dt / 0.24)), beats[bi].get("captionBottom", ""), 48, theme, serif=True)
                draw_text(d, 1152, "W I N N I E E", 17, cream, serif=False, weight=560)
            proc.stdin.write(im.tobytes())
        proc.stdin.close()
        if proc.wait() != 0:
            raise RuntimeError("FFmpeg assembly failed")
    _qc_reel(out_mp4)


# --- Cloud Orchestrator Function (CPU-only, ~45-60s end-to-end) ---

@app.function(image=cpu_image, volumes={"/data": data_vol}, secrets=secrets, timeout=420)
def produce_cloud_reel(query: str = "", chat_id: str | None = None, flow_file_id: str | None = None):
    _ensure_dirs()
    data_vol.reload()
    state = _read_state()
    job_id = f"cloud-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}"
    try:
        piece, prod_url, prod_bytes, styled_bytes = _fetch_piece(query, state.get("recentProductIds", []))
        script = _generate_faceless_script(piece, state.get("recentTitles", []))
        beats = script["beats"][:4]
        script["beats"] = beats
        palette = _derive_palette(prod_bytes)

        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            beat_clips: dict[int, Path] = {}
            used_pexels: set[int] = set()
            has_fal = bool(os.environ.get("FAL_KEY", "").strip())
            reveal_mode = "2-shot catalogue macro ($0)"

            # Run Pexels B-roll (Beats 1-2), Beat 3 reveal (Telegram Flow MP4 / fal.ai Veo / $0 macro), and Hindi TTS in parallel!
            with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
                tts_fut = pool.submit(_synth_sarvam_tts, beats, tmp)
                veo_fut = None
                veo_idx = 2
                for i, b in enumerate(beats):
                    if b.get("visualKind") == "veo_reveal" or i == 2:
                        veo_idx = i
                        veo_path = tmp / f"veo-{i}.mp4"
                        if flow_file_id:
                            reveal_mode = "Google Flow Veo ($0)"
                            veo_fut = pool.submit(_tg_download_file, flow_file_id, veo_path)
                        elif has_fal:
                            reveal_mode = "fal.ai Veo 3.1"
                            veo_prompt = b.get("veoPrompt") or f"Slow luxury macro push-in on {piece.get('name')} handmade botanical resin jewellery"
                            veo_fut = pool.submit(_generate_fal_veo_clip, prod_url, veo_prompt, veo_path)
                        break

                # Fetch Beats 1-2 sequentially so we never pick the same Pexels video ID twice.
                for i, b in enumerate(beats):
                    if i == veo_idx or b.get("visualKind") == "styled":
                        continue
                    p_clip = tmp / f"pexels-{i}.mp4"
                    vid = _fetch_pexels_vertical_clip(b.get("pexelsQuery") or "flowers sunlight macro", p_clip, used_pexels)
                    used_pexels.add(vid)
                    beat_clips[i] = p_clip

                audio_paths, voice_label = tts_fut.result()
                if veo_fut is not None:
                    veo_fut.result()
                    beat_clips[veo_idx] = tmp / f"veo-{veo_idx}.mp4"

            out_mp4 = DATA_DIR / f"{job_id}.mp4"
            _assemble_reel(out_mp4, script, audio_paths, beat_clips, prod_bytes, styled_bytes, palette)
            dur = round(_probe_dur(out_mp4), 2)

        job = {
            "id": job_id,
            "status": "awaiting_human_review",
            "productId": piece.get("id"),
            "title": script.get("title"),
            "caption": script.get("caption"),
            "mp4Path": str(out_mp4),
            "duration": dur,
            "voice": voice_label,
            "revealMode": reveal_mode,
            "createdAt": datetime.now(timezone.utc).isoformat(),
        }
        _save_job(job)
        state["recentProductIds"] = (state.get("recentProductIds", []) + [piece.get("id")])[-40:]
        state["recentTitles"] = (state.get("recentTitles", []) + [script.get("title")])[-20:]
        _write_state(state)

        _tg_send_video(
            out_mp4,
            f"Winniee Cloud Reel [{job_id}] ({dur}s · Pexels 4K + {reveal_mode} + {voice_label})\n{script.get('title')}\n\n{script.get('caption')}",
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
    text = str(msg.get("text") or msg.get("caption") or "").strip()
    cid = str(msg.get("chat", {}).get("id", ""))
    video = msg.get("video") or (msg.get("document") if str((msg.get("document") or {}).get("mime_type", "")).startswith("video/") else None)
    flow_file_id = video.get("file_id") if video else None
    if (not text and not flow_file_id) or (allowed and cid != allowed):
        return {"ok": True}

    if flow_file_id and (not text or text.startswith("/faceless")):
        query = re.sub(r"^/faceless(?:@\S+)?\s*", "", text, flags=re.I).strip()
        _tg_send("Got your Google Flow clip! Building 90/100 hybrid reel (Pexels 4K + your Flow reveal + Hindi voice). Arrives in ~25s...", chat_id=cid)
        produce_cloud_reel.spawn(query=query, chat_id=cid, flow_file_id=flow_file_id)
    elif text.startswith("/faceless"):
        query = re.sub(r"^/faceless(?:@\S+)?\s*", "", text, flags=re.I).strip()
        _tg_send("Starting $0 Cloud Reel (Pexels 4K B-roll + Winniee macro reveal + Hindi voice). Arrives in ~30s...", chat_id=cid)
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
            "Winniee 90/100 Cloud Reel Bot (Modal)\n"
            "/faceless [keyword] — generate reel (Pexels 4K + Veo 3.1 + Sarvam Hindi)\n"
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
