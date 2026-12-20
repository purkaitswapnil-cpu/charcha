"""Winniee draft automation. No paid fallback or publishing.
Set MODAL_ZERO_SPEND_CONFIRMED=yes only after verifying workspace limits.
GEMINI_UNBILLED_CONFIRMED=yes requires a project with billing disabled.
Leda is the default voice. Optional: stage a cleared /data/music/approved.mp3 (28s minimum).
"""
import colorsys
import hashlib
import hmac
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
from datetime import datetime, timezone, timedelta
from pathlib import Path
import modal

if modal.is_local():
    Request = object
else:
    from fastapi import Request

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
    .apt_install("ffmpeg")
    .pip_install("pillow>=11", "fonttools[woff]", "brotli", "requests", "fastapi[standard]")
    .add_local_dir("web/fonts", remote_path="/app/fonts", copy=True)
    .add_local_file('tools/hindi_auditions.py', '/root/hindi_auditions.py', copy=True)
    .run_commands(
        "python -c \"from fontTools.ttLib import TTFont; "
        "f=TTFont('/app/fonts/jost-latin-wght-normal.woff2'); f.flavor=None; f.save('/app/fonts/jost.ttf'); "
        "f=TTFont('/app/fonts/cormorant-garamond-latin-wght-italic.woff2'); f.flavor=None; f.save('/app/fonts/cormorant-italic.ttf')\""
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
    if not r.ok or not r.json().get('ok'):
        raise RuntimeError(f'Telegram {method} failed ({r.status_code})')
    return r.json()


def _tg_download_file(file_id: str, out_path: Path):
    import requests

    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    meta = _tg_call("getFile", data={"file_id": file_id})
    fpath = (meta.get("result") or {}).get("file_path")
    if not fpath:
        raise RuntimeError("Telegram getFile returned no file_path")
    r = requests.get(f"https://api.telegram.org/file/bot{token}/{fpath}", timeout=120)
    if not r.ok:
        raise RuntimeError('Telegram download failed')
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
            raise RuntimeError('Unreadable automation state') from None
    return {"recentProductIds": [], "recentTitles": []}


def _write_state(state: dict):
    _ensure_dirs()
    STATE_FILE.write_text(json.dumps(state, indent=2), "utf8")
    data_vol.commit()


def _load_job(job_id: str) -> dict | None:
    if not re.fullmatch(r"cloud-[0-9-]+", job_id):
        return None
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
    out = []
    local = DATA_DIR / 'charcha-reviews.json'
    if local.exists():
        out.extend(row for row in json.loads(local.read_text()) if row.get("source") == "human")
    for line in (RATINGS_FILE.read_text('utf8').splitlines() if RATINGS_FILE.exists() else []):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
            if row.get("source") == "human":
                out.append(row)
        except Exception:
            raise RuntimeError("Unreadable review ledger") from None
    return sorted(out, key=lambda row: row.get("ratedAt", ""))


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
        if r.get('source') == 'human' and k and k not in first_by_reel:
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


def _fetch_piece(query: str, recent_ids: list[str], exact=False) -> tuple[dict, str, bytes, bytes]:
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
        if exact:
            filtered = [x for x in winniee if str(x.get("id")) == query]
        if not filtered:
            raise RuntimeError("No catalogue match")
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
    base = "https://generativelanguage.googleapis.com/v1beta"
    models = ["gemini-4-hydrogen"]
    last_err = None
    for model in models:
        url = f"{base}/models/{urllib.parse.quote(model)}:generateContent"
        for _ in range(2):
            r = requests.post(
                url, headers={"x-goog-api-key":key},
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
- Details: {piece.get('text') or 'Use only the documented product details'}
{f"- Avoid repeating recent concepts: {'; '.join(previous_titles[-8:])}" if previous_titles else ""}

Hard rules (90/100 Winniee Haldi benchmark standard):
1. Keep the exact catalogue material, cord, clasp, fastening, colours and shape. Never invent a chain, metal, flower or product feature. A black cord must stay a black cord. Stock footage must show nature or fabric only, never people or jewellery. NO faces, NO Nisha or Sashi characters, NO manufacturing polls, NO invented prices/discounts.
2. Natural spoken conversational Indian Hindi in Devanagari (sister, mother, best friend, wedding, Haldi, quiet gift memory). Avoid stiff textbook Hindi.
3. Exactly 4 beats (~5s each), assembled only from catalogue photos. Do not request generated video:
   - Beat 1 (visualKind: "story"): scroll-stopping emotional or witty hook; do NOT reveal the jewellery yet. Provide a crisp 2-4 word English `pexelsQuery` for real cinema B-roll matching the product's botanical/colour mood (e.g. "yellow flowers sunlight macro", "warm folded silk", "pink petals water drops") — no people or faces.
   - Beat 2 (visualKind: "story"): build curiosity with a second distinct tactile Indian gift/nature scene. Provide a DIFFERENT 2-4 word `pexelsQuery`; nature or fabric only, no people, hands, faces or jewellery.
   - Beat 3 (visualKind: "veo_reveal"): HERO JEWELLERY REVEAL! Use the untouched product photo only. Describe no feature not present in the catalogue.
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
        f"""Check hook, logic, natural Hindi and product accuracy against these catalogue details: {piece.get("name")} — {piece.get("text")}.
Flag any Nisha/Sashi mention, faces, manufacturing polls, early jewellery reveal in Beat 1-2, or stiff translation.
Script: {json.dumps(script, ensure_ascii=False)}
Return JSON: {{"verdict": "pass or revise", "fix": "concrete fixes if revise else empty"}}""",
        temperature=0.2,
    )
    if critique.get("verdict") == "revise" and critique.get("fix"):
        script = _call_gemini_json(
            f"Revise this JSON script to fix: {critique['fix']}\nKeep exact JSON schema.\n{json.dumps(script, ensure_ascii=False)}",
            temperature=0.5,
        )
    return script


def _validate_product_copy(script: dict, piece: dict):
    facts = " ".join(
        str(piece.get(field, ""))
        for field in ("name", "category", "text")
    ).casefold()
    copy = " ".join(
        [str(script.get("title", "")), str(script.get("tagline", "")), str(script.get("caption", ""))]
        + [str(value) for beat in script.get("beats", []) for value in beat.values()]
    ).casefold()
    claims = {
        ("rope", "रस्सी"): ("rope", "रस्सी"),
        ("chain", "चेन"): ("chain", "चेन"),
        ("cord", "डोरी"): ("cord", "डोरी"),
        ("earring", "earrings", "झुमके"): ("earring", "earrings", "झुमके"),
        ("necklace", "necklaces", "हार"): ("necklace", "necklaces", "हार"),
        ("pendant", "pendants", "लॉकेट"): ("pendant", "pendants", "लॉकेट"),
        ("bracelet", "bracelets", "कंगन"): ("bracelet", "bracelets", "कंगन"),
    }
    for allowed_terms, copy_terms in claims.items():
        if any(term in copy for term in copy_terms) and not any(term in facts for term in allowed_terms):
            raise ValueError("Product details need correction before rendering")


def _fetch_pexels_vertical_clip(query: str, out_path: Path, exclude_ids: set[int]) -> int:
    import requests

    api_key = os.environ.get("PEXELS_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "PEXELS_API_KEY missing in winniee-charcha-secrets. Get a free key at https://www.pexels.com/api/ "
            "and add PEXELS_API_KEY to your Modal secret."
        )
    headers = {"Authorization": api_key}
    fallbacks = [query]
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

        for v in videos:
            vid = int(v.get("id", 0))
            if vid in exclude_ids:
                continue
            if float(v.get("duration") or 0) < 7:
                continue
            files = [
                f for f in (v.get("video_files") or [])
                if f.get("file_type") == "video/mp4"
                and (f.get("height") or 0) >= (f.get("width") or 0)
                and 720 <= (f.get("width") or 0) <= 1440
            ]
            if not files:
                continue
            files.sort(key=lambda x: abs((x.get("width") or 720) - 1080))
            dl = requests.get(files[0]["link"], timeout=60)
            dl.raise_for_status()
            out_path.write_bytes(dl.content)
            return vid
    raise RuntimeError(f"Pexels returned no vertical HD B-roll for query '{query}'")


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
    voice: str,
    bed: Path | None = None,
):
    from hindi_auditions import LEDA_MIX
    from PIL import Image, ImageDraw, ImageEnhance, ImageFont

    W, H, FPS = 720, 1280, 24
    shade, cream, theme = palette
    ease = lambda v: (1 - math.cos(math.pi * max(0.0, min(1.0, v)))) / 2

    jost_path = '/app/fonts/jost.ttf'
    serif_path = '/app/fonts/cormorant-italic.ttf'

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
    duration = max(23, math.ceil(cursor + 2.35))
    if duration > 28:
        raise ValueError("Narration too long")

    # Subtle bottom-only luxury scrim (keeps the upper 72% of the frame crystal clear).
    mask = Image.new("L", (1, H))
    mask.putdata([round(170 * ease((y - 950) / 260) + 26 * ease((110 - y) / 110)) for y in range(H)])
    mask = mask.resize((W, H))

    prod_im = Image.open(io.BytesIO(prod_bytes)).convert("RGB")
    styled_im = Image.open(io.BytesIO(styled_bytes)).convert("RGB")

    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        mix = tmp / "mix.wav"
        inputs, filters, labels = [], [], []
        if bed:
            inputs.extend(["-i", str(bed)])
            filters.append(f"[0:a]loudnorm=I=-25:TP=-3:LRA=9,aresample=44100,afade=t=out:st={duration-1.2:.2f}:d=1.15[m]")
            labels.append("[m]")
        voice_mix = LEDA_MIX if voice == 'Leda' else 'highpass=f=80,loudnorm=I=-15:TP=-2:LRA=7,aresample=44100'
        for i, ap in enumerate(audio_paths):
            inputs += ["-i", str(ap)]
            filters.append(f"[{len(labels)+1}:a]{voice_mix},adelay={round(starts[i]*1000)}:all=1[v{i}]")
            labels.append(f"[v{i}]")
        filters.append(f"{''.join(labels)}amix=inputs={len(labels)}:duration=longest:normalize=0,alimiter=limit=0.83:level=0,apad=whole_dur={duration}")
        sp.run(["ffmpeg", "-v", "error", "-y"] + inputs + ["-filter_complex", ";".join(filters), "-t", f"{duration:.2f}", "-ac", "2", "-ar", "44100", str(mix)], check=True)

        clip_frames: dict[int, list[Path]] = {}
        for idx, cp in beat_clips.items():
            sub = tmp / f"c{idx}"
            sub.mkdir()
            sp.run(
                ["ffmpeg", "-v", "error", "-y", "-i", str(cp), "-t", "9", "-vf", f"fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}", "-q:v", "2", str(sub / "f%04d.jpg")],
                check=True,
            )
            clip_frames[idx] = sorted(sub.glob("f*.jpg"))
            if not clip_frames[idx]:
                raise RuntimeError("Empty shot")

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
                draw_text(d, 1146, script.get("tagline", "Winniee"), 23, cream, serif=False, weight=460)
            else:
                frames = clip_frames.get(bi)
                if frames:
                    fi = min(len(frames)-1, int(dt / (beat_end-beat_start) * min(len(frames),round(FPS*(beat_end-beat_start)))))
                    im = Image.open(frames[fi]).convert("RGB")
                elif bi < 2:
                    # No stock key: use genuine detail crops, never synthesize replacement jewellery.
                    im = _cover_crop(styled_im if bi == 0 else prod_im, W, H, 1.9 - .38*prog, .42+.16*prog, .51)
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


def _allowed():
    return (
        os.getenv('MODAL_ZERO_SPEND_CONFIRMED') == 'yes'
        and os.getenv('GEMINI_UNBILLED_CONFIRMED') == 'yes'
        and bool(os.getenv('GEMINI_API_KEY'))
        and bool(os.getenv('TELEGRAM_BOT_TOKEN'))
        and bool(os.getenv('TELEGRAM_CHAT_ID'))
    )


@app.function(image=cpu_image, volumes={'/data':data_vol}, secrets=secrets, timeout=420, retries=0, max_containers=1)
def audition_voices():
    from hindi_auditions import audition
    if not _allowed():
        return 'Paused: verify billing limits first'
    folder = DATA_DIR / 'haldi-auditions'
    data_vol.reload()
    try:
        audition(folder)
        for path in sorted(folder.glob('haldi-voice-?.mp3')):
            with path.open('rb') as audio:
                _tg_call('sendAudio', data={'chat_id':os.environ['TELEGRAM_CHAT_ID'], 'title':path.stem}, files={'audio':audio})
    finally:
        data_vol.commit()


@app.function(image=cpu_image, volumes={'/data':data_vol}, secrets=secrets, timeout=420, retries=0, max_containers=1)
def produce_cloud_reel(query: str = "", chat_id: str | None = None, flow_file_id: str | None = None, daily: bool = False):
    _ensure_dirs()
    data_vol.reload()
    state = _read_state()
    job_id = f"cloud-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S-%f')}"
    try:
        from hindi_auditions import speak, VOICES, DEFAULT_VOICE
        if not _allowed() or _summarize_ratings()['pauseForDecision']:
            return _tg_send('Paused: check spend controls or ten-review limit.', chat_id)
        if not os.getenv('TELEGRAM_CHAT_ID') or not os.getenv('TELEGRAM_BOT_TOKEN'):
            return
        if daily:
            today = datetime.now(timezone(timedelta(hours=5, minutes=30))).date().isoformat()
            if not _daily_enabled() or state.get('lastDaily') == today:
                return
            pending = state.get('pendingReview')
            if pending and not any(r['reelId'] == pending and r.get('source') == 'human' for r in _read_ratings()):
                return
            recent = set(state.get('recentProductIds', [])) | {r.get('productId') for r in _read_ratings()}
            query = next((pid for pid in _shortlist() if pid not in recent), '')
            if not query:
                _pause()
                return _tg_send('Daily paused: no fresh shortlisted products. Update /shortlist then /resume.')
        voice_label = os.getenv('WINNIEE_VOICE') or DEFAULT_VOICE
        if voice_label not in VOICES:
            return _tg_send('Paused: choose an audition voice before rendering.', chat_id)
        music = DATA_DIR / 'music/approved.mp3'
        if not music.is_file() or _probe_dur(music) < 28:
            music = None
        piece, _, prod_bytes, styled_bytes = _fetch_piece(query, state.get('recentProductIds', []), exact=daily or bool(flow_file_id) or query.startswith('w-'))
        script = _generate_faceless_script(piece, state.get('recentTitles', []))
        _validate_product_copy(script, piece)
        beats = script['beats']
        if [b['visualKind'] for b in beats] != ['story','story','veo_reveal','styled']:
            raise ValueError('Story order invalid')
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            clips, used, audio_paths = {}, set(), []
            for i in ((0,1) if os.getenv("PEXELS_API_KEY") else ()):
                clips[i] = tmp / f'story-{i}.mp4'
                used.add(_fetch_pexels_vertical_clip(beats[i]['pexelsQuery'],clips[i],used))
            reveal_mode = 'Catalogue macro'
            if flow_file_id:
                clips[2] = tmp / 'opening.mp4'
                _tg_download_file(flow_file_id, clips[2])
                if not 3.9 <= _probe_dur(clips[2]) <= 4.1:
                    return _tg_send('Paused: send a trimmed 4-second opening shot.',chat_id)
                reveal_mode = 'Supplied opening shot'
            for i, beat in enumerate(beats):
                wav = tmp / f'line-{i}.wav'
                speak(beat['lineHindi'],voice_label,wav)
                audio_paths.append(wav)
            out_mp4 = DATA_DIR / f'{job_id}.mp4'
            _assemble_reel(out_mp4, script, audio_paths, clips, prod_bytes, styled_bytes, _derive_palette(prod_bytes), voice_label, music)
            dur = round(_probe_dur(out_mp4), 2)

        job = {
            "id": job_id,
            "status": "awaiting_human_review",
            "productId": piece.get("id"),
            "productName": piece.get("name"),
            "title": script.get("title"),
            "caption": script.get("caption"),
            "mp4Path": str(out_mp4),
            "duration": dur,
            "voice": voice_label,
            "music": bool(music),
            "revealMode": reveal_mode,
            "createdAt": datetime.now(timezone.utc).isoformat(),
        }
        _save_job(job)
        state['pendingReview'] = job_id
        if daily:
            state['lastDaily'] = datetime.now(timezone(timedelta(hours=5, minutes=30))).date().isoformat()
        state["recentProductIds"] = (state.get("recentProductIds", []) + [piece.get("id")])[-40:]
        state["recentTitles"] = (state.get("recentTitles", []) + [script.get("title")])[-20:]
        _write_state(state)

        _tg_send_video(
            out_mp4,
            f"Winniee Cloud Reel [{job_id}] ({dur}s · {'Pexels' if 0 in clips else 'Catalogue'} + {reveal_mode} + {voice_label} · {'music' if music else 'voice only'})\n{script.get('title')}\n\n{script.get('caption')}",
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
        if daily:
            _pause()
        _tg_send(f"Paused [{job_id}]: {type(exc).__name__}. Check provider quota and /scores before /resume. No paid fallback.", chat_id=chat_id)
        raise RuntimeError(type(exc).__name__) from None


CONTROL = DATA_DIR / 'daily.json'
QUEUE = DATA_DIR / 'shortlist.json'


def _shortlist():
    return json.loads(QUEUE.read_text()) if QUEUE.exists() else []


def _daily_enabled():
    return CONTROL.exists() and json.loads(CONTROL.read_text()).get('enabled') is True


def _pause():
    CONTROL.write_text(json.dumps({'enabled': False}))
    data_vol.commit()


def _webhook_secret():
    return hmac.new(os.environ['TELEGRAM_BOT_TOKEN'].encode(), b'winniee-telegram-webhook-v1', hashlib.sha256).hexdigest()


@app.function(image=cpu_image, volumes={'/data': data_vol}, secrets=secrets, schedule=modal.Cron('30 4 * * *'), retries=0, max_containers=1)
def daily_draft():
    data_vol.reload()
    if not _daily_enabled():
        return
    if not _allowed() or _summarize_ratings()['pauseForDecision']:
        _pause()
        return _tg_send('Daily drafts paused: check spending controls and /scores.')
    produce_cloud_reel.spawn(daily=True)


@app.function(image=cpu_image, volumes={'/data': data_vol}, secrets=secrets, max_containers=1)
def preflight():
    data_vol.reload()
    return {
        "telegramConfigured": bool(os.getenv("TELEGRAM_BOT_TOKEN") and os.getenv("TELEGRAM_CHAT_ID")),
        "geminiConfigured": bool(os.getenv("GEMINI_API_KEY")),
        "pexelsConfigured": bool(os.getenv("PEXELS_API_KEY")),
        "unbilledGeminiConfirmed": os.getenv("GEMINI_UNBILLED_CONFIRMED") == "yes",
        "zeroSpendConfirmed": os.getenv("MODAL_ZERO_SPEND_CONFIRMED") == "yes",
        "shortlistCount": len(_shortlist()),
        "firstRatingCount": _summarize_ratings()["distinctCount"],
        "dailyEnabled": _daily_enabled(),
    }


@app.function(image=cpu_image, secrets=secrets, retries=0)
def connect_bot(url: str):
    if not url or url != modal.Function.from_name('winniee-charcha-cloud', 'telegram_webhook').get_web_url():
        raise ValueError('Unexpected webhook URL')
    _tg_call('setWebhook', {'url':url, 'secret_token':_webhook_secret(), 'max_connections':1})


# --- Telegram Webhook (Control everything from your phone, zero laptop needed) ---

@app.function(image=cpu_image, volumes={"/data": data_vol}, secrets=secrets, timeout=60, max_containers=1)
@modal.fastapi_endpoint(method="POST", label="telegram-webhook")
async def telegram_webhook(request: Request):
    if not hmac.compare_digest(request.headers.get('X-Telegram-Bot-Api-Secret-Token', ''), _webhook_secret()):
        return {'ok': True}
    update = await request.json()
    allowed = str(os.environ.get("TELEGRAM_CHAT_ID", "")).strip()
    data_vol.reload()

    if not allowed:
        return {"ok": True}
    if "callback_query" in update:
        cb = update["callback_query"]
        cid = str(cb.get("message", {}).get("chat", {}).get("id", ""))
        if allowed and cid != allowed:
            return {"ok": True}
        action, _, job_id = str(cb.get("data", "")).partition(":")
        if action not in ('capprove','creject'):
            return {'ok': True}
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

    command = text.split(maxsplit=1)[0].split('@', 1)[0].lower() if text else ''
    if command == '/pause':
        _pause()
        _tg_send('Daily drafts off. An active render may still finish.',cid)
    elif command == '/shortlist':
        ids = list(dict.fromkeys(text.split()[1:]))
        if ids and len(ids) <= 50 and all(re.fullmatch(r'w-[a-z0-9-]+', x) for x in ids):
            QUEUE.write_text(json.dumps(ids))
            data_vol.commit()
        elif ids:
            return _tg_send('Use /shortlist followed by up to 50 exact w- product IDs.',cid)
        _tg_send('Daily shortlist: ' + (', '.join(_shortlist()) or 'empty'),cid)
    elif command == '/resume':
        pending = _read_state().get('pendingReview')
        rated_pending = not pending or any(row.get('reelId') == pending for row in _read_ratings())
        if not _allowed() or not _shortlist() or not rated_pending or _summarize_ratings()['pauseForDecision']:
            _tg_send('Paused: check spend limits, API access, /shortlist and /scores.',cid)
        else:
            CONTROL.write_text(json.dumps({'enabled':True}))
            data_vol.commit()
            _tg_send('Daily drafts enabled at 10:00 IST. /pause to stop. No publishing.',cid)
    elif command == '/audition':
        if _allowed():
            audition_voices.spawn()
        else:
            _tg_send('Paused: verify zero-spend controls first.',cid)
    elif re.match(r'^/faceless(?:@\S+)?(?:\s|$)', text):
        query = re.sub(r'^/faceless(?:@\S+)?\s*', '', text).strip()
        if not _allowed() or _summarize_ratings()['pauseForDecision']:
            _tg_send('Paused: check spend controls or ten-review limit.',cid)
        elif flow_file_id and not query:
            _tg_send('Include the exact product ID with the opening clip.',cid)
        else:
            produce_cloud_reel.spawn(query=query,chat_id=cid,flow_file_id=flow_file_id)
    elif command == '/rate':
        parts = re.sub(r"^/rate(?:@\S+)?\s*", "", text, flags=re.I).strip().split()
        if len(parts) < 3:
            _tg_send("Usage: /rate <jobId> <0-100> <approve|revise|reject> [note]", chat_id=cid)
        else:
            jid, sc, dec, *note = parts
            job = _load_job(jid)
            if not job:
                _tg_send("Unknown reel ID.",cid)
                return {"ok":True}
            try:
                entry, _ = _record_human_rating(jid, float(sc), dec, " ".join(note), job.get("title", ""), job.get("productId", ""))
                job['status'] = {'approve':'final_approved','revise':'needs_revision','reject':'rejected'}[entry['decision']]
                job['humanRating'] = entry
                _save_job(job)
                _tg_send(f"Recorded {entry['score']}/100 ({entry['decision']}) for {entry['reelId']}.\n\n{_format_scores()}", chat_id=cid)
            except Exception as e:
                _tg_send(f"Rating error: {e}", chat_id=cid)
    elif command == '/scores':
        _tg_send(_format_scores(), chat_id=cid)
    elif command in ('/start', '/help'):
        _tg_send(
            "Winniee review bot (Modal)\n/shortlist [IDs] — view or replace daily list\n/resume — 10 AM IST drafts\n/pause — stop daily drafts\n"
            "/audition — compare three Hindi readings\n/faceless [keyword] — review draft; for a 4s opening MP4 use exact product ID\n"
            "/rate <jobId> <0-100> <approve|revise|reject> [note] — log first human rating\n"
            "/scores — show 10-reel quality tracker",
            chat_id=cid,
        )
    return {"ok": True}


@app.function(image=cpu_image, volumes={'/data':data_vol}, retries=0, max_containers=1)
def sync_reviews(reviews: list, shortlist: list):
    data_vol.reload()
    _ensure_dirs()
    existing = _read_ratings()
    ids = {row['reelId'] for row in existing}
    local = DATA_DIR / 'charcha-reviews.json'
    rows = json.loads(local.read_text()) if local.exists() else []
    for row in reviews:
        if row.get('source') != 'human' or row.get('reelId') in ids:
            continue
        if not 0 <= row['score'] <= 100 or row['decision'] not in ('approve','reject','revise'):
            raise ValueError('Invalid human review')
        ids.add(row['reelId'])
        rows.append(row)
        job = _load_job(row['reelId'])
        if job:
            job['humanRating'] = row
            job['status'] = {'approve':'final_approved','reject':'rejected','revise':'needs_revision'}[row['decision']]
            _save_job(job)
    local.write_text(json.dumps(rows))
    if shortlist:
        QUEUE.write_text(json.dumps(shortlist))
    data_vol.commit()
    return {'ratings':_read_ratings(),'jobs':[json.loads(f.read_text()) for f in JOBS_DIR.glob('cloud-*.json')]}


@app.local_entrypoint()
def register_webhook():
    deployed = modal.Function.from_name('winniee-charcha-cloud','telegram_webhook')
    modal.Function.from_name('winniee-charcha-cloud','connect_bot').remote(deployed.get_web_url())
