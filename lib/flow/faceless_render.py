"""Render a 20-28s faceless 9:16 Winniee product ad from a local manifest. Zero network calls."""
import array
import colorsys
import functools
import json
import math
import subprocess as sp
import sys
import tempfile
import wave
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

manifest_path = Path(sys.argv[1])
cfg = json.loads(manifest_path.read_text('utf8'))
out_dir = Path(cfg['outDir'])
ffmpeg = cfg['ffmpeg']
fonts_dir = Path(__file__).resolve().parents[2] / 'web/fonts'

W, H, FPS = 720, 1280, 24
PALETTES = {
    'sunroom': ('#193529', '#fff6df', '#efffce'),
    'nocturne': ('#240d1d', '#fff6df', '#ffe2ff'),
    'tide': ('#052336', '#fff6df', '#aaf6ff'),
    'haldi': ('#3b1706', '#fff6df', '#ffe187'),
    'bloom': ('#281024', '#fff6df', '#ffd6ea'),
}

def rgb_hex(r, g, b):
    return f'#{max(0, min(255, round(r))):02x}{max(0, min(255, round(g))):02x}{max(0, min(255, round(b))):02x}'

def derive_palette_from_product(im):
    """Extract a rich dark editorial shade and luminous accent directly from the product's own colours."""
    sample = im.convert('RGB').resize((64, 64), Image.Resampling.BILINEAR)
    # Crop slightly inward to focus on the jewellery piece rather than studio corners.
    crop = sample.crop((10, 10, 54, 54))
    best_h, best_s, best_score = 0.11, 0.55, -1.0
    bins = {}
    for r, g, b in crop.getdata():
        h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
        if s < 0.16 or v < 0.14 or v > 0.96:
            continue
        bucket = int(h * 24) % 24
        weight = (s ** 1.4) * (0.4 + 0.6 * v)
        prev_w, prev_h, prev_s = bins.get(bucket, (0.0, h, s))
        bins[bucket] = (prev_w + weight, (prev_h * prev_w + h * weight) / (prev_w + weight), (prev_s * prev_w + s * weight) / (prev_w + weight))
    for w, h, s in bins.values():
        if w > best_score:
            best_score, best_h, best_s = w, h, s
    # Deep editorial shadow shade tuned to the product's dominant botanical hue.
    sr, sg, sb = colorsys.hsv_to_rgb(best_h, min(0.72, max(0.35, best_s * 0.85)), 0.19)
    # Soft luminous highlight accent harmonizing with the product.
    ar, ag, ab = colorsys.hsv_to_rgb(best_h, min(0.45, max(0.22, best_s * 0.55)), 0.99)
    return rgb_hex(sr * 255, sg * 255, sb * 255), '#fff6df', rgb_hex(ar * 255, ag * 255, ab * 255)

product_im = Image.open(cfg['productImage']).convert('RGB')
styled_im = Image.open(cfg.get('styledImage') or cfg['productImage']).convert('RGB')
requested_style = cfg.get('style', 'auto')
if requested_style in PALETTES:
    shade, cream, theme = PALETTES[requested_style]
else:
    shade, cream, theme = derive_palette_from_product(product_im)

def ease(v):
    return (1 - math.cos(math.pi * max(0.0, min(1.0, v)))) / 2

@functools.cache
def load_font(size, weight):
    name = 'jost-latin-wght-normal' if weight else 'cormorant-garamond-latin-wght-italic'
    f = ImageFont.truetype(str(fonts_dir / f'{name}.woff2'), size)
    try:
        f.set_variation_by_axes([weight or 650])
    except Exception:
        pass
    return f

def draw_text(d, y, s, size, color=cream, weight=540, x=360, limit=610):
    if not s:
        return
    while size > 18 and d.textlength(s, font=load_font(size, weight)) > limit:
        size -= 2
    d.text((x, y), s, anchor='mm', font=load_font(size, weight), fill=color)

def cover_crop(im, zoom=1.0, cx=0.5, cy=0.5):
    scale = min(im.width / W, im.height / H) / max(0.5, zoom)
    cw, ch = W * scale, H * scale
    left = max(0.0, min(im.width - cw, cx * im.width - cw / 2))
    top = max(0.0, min(im.height - ch, cy * im.height - ch / 2))
    return im.resize((W, H), Image.Resampling.BICUBIC, (left, top, left + cw, top + ch))

def make_music_bed(path, duration, style_key):
    sr = 44100
    # Warm sustained lo-fi pad + soft plucked harmonic intervals (much gentler than raw sine beeps).
    chords = {
        'sunroom': [(62, 69, 74), (60, 67, 72), (57, 64, 69), (59, 66, 71)],
        'nocturne': [(57, 64, 69), (53, 60, 65), (55, 62, 67), (52, 59, 64)],
        'tide': [(60, 67, 74), (57, 64, 71), (53, 60, 67), (55, 62, 69)],
        'haldi': [(62, 66, 69), (64, 69, 73), (59, 66, 71), (62, 66, 74)],
        'bloom': [(60, 64, 67), (57, 60, 64), (53, 57, 60), (55, 59, 62)],
    }
    prog = chords.get(style_key, chords['sunroom'])
    total = int(sr * (duration + 1))
    buf = [0.0] * total
    bar = int(sr * 3.0)
    n_bars = max(1, total // bar + 1)
    for b in range(n_bars):
        triad = prog[b % len(prog)]
        start = b * bar
        span = min(int(sr * 3.4), total - start)
        for idx, midi in enumerate(triad):
            freq = math.tau * 440.0 * (2 ** ((midi - 69) / 12))
            gain = 0.055 if idx == 0 else 0.038
            for j in range(span):
                t = j / sr
                env = min(1.0, t / 0.45) * math.exp(-0.55 * t)
                buf[start + j] += gain * env * (
                    0.75 * math.sin(freq * t)
                    + 0.20 * math.sin(freq * 0.5 * t)
                    + 0.05 * math.sin(freq * 2.0 * t)
                )
    with wave.open(str(path), 'wb') as out:
        out.setparams((2, 2, sr, 0, 'NONE', ''))
        samples = array.array(
            'h',
            (
                max(-32000, min(32000, int(24000 * min(1.0, (total - i) / 22050.0) * v)))
                for i, s in enumerate(buf)
                for v in (s, 0.88 * s + 0.16 * buf[max(0, i - 8820)])
            ),
        )
        out.writeframes(samples.tobytes())

def probe_duration(path):
    ffprobe = str(Path(ffmpeg).with_name('ffprobe' + Path(ffmpeg).suffix))
    try:
        out = sp.check_output(
            [ffprobe, '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', str(path)],
            text=True,
        ).strip()
        return max(1.0, float(out))
    except Exception:
        return 4.5

beats = cfg['beats']
audio_files = cfg['audioClips']
starts = []
cursor = 0.25
for idx, beat in enumerate(beats):
    starts.append(cursor)
    clip_dur = probe_duration(audio_files[idx]) if idx < len(audio_files) else float(beat.get('durationSec', 4.5))
    beat_dur = max(float(beat.get('durationSec', 4.5)), clip_dur + 0.55)
    cursor += beat_dur
duration = max(21.0, min(29.0, math.ceil(cursor + 2.4)))

backdrops = []
for b_path in cfg.get('backgroundImages', []):
    if b_path and Path(b_path).exists():
        backdrops.append(Image.open(b_path).convert('RGB'))
    else:
        backdrops.append(None)

mask = Image.new('L', (1, H))
mask.putdata([round(185 * ease((y - 930) / 260) + 36 * ease((130 - y) / 130)) for y in range(H)])
mask = mask.resize((W, H))

def editorial_backdrop(idx, t):
    base = Image.new('RGB', (180, 320), shade)
    d = ImageDraw.Draw(base, 'RGBA')
    for k in range(8):
        x = (35 + k * 47 + 16 * math.sin(t * 0.6 + k + idx)) % 180
        y = (40 + k * 63 + 18 * math.cos(t * 0.5 + k)) % 320
        r = 26 + (k % 3) * 14
        d.ellipse((x - r, y - r, x + r, y + r), fill=theme + '24')
    return base.filter(ImageFilter.GaussianBlur(14)).resize((W, H), Image.Resampling.BICUBIC)

with tempfile.TemporaryDirectory() as tmp_str:
    tmp = Path(tmp_str)
    music_path = Path(cfg['musicPath']) if cfg.get('musicPath') and Path(cfg['musicPath']).exists() else tmp / 'bed.wav'
    if not music_path.exists():
        make_music_bed(music_path, duration, cfg.get('style', 'sunroom'))

    mix_wav = tmp / 'mix.wav'
    inputs = ['-stream_loop', '-1', '-i', str(music_path)]
    filters = [
        f'[0:a]atrim=0:{duration:.2f},asetpts=PTS-STARTPTS,loudnorm=I=-25:TP=-3:LRA=9,aresample=44100,afade=t=in:st=0:d=0.35,afade=t=out:st={duration - 1.2:.2f}:d=1.15,apad=whole_dur={duration:.2f}[m]'
    ]
    labels = ['[m]']
    voice_eq = 'highpass=f=85,equalizer=f=300:t=q:w=1:g=-2,highshelf=f=5550:g=-4,loudnorm=I=-16:TP=-2:LRA=7,aresample=44100'
    for i, afile in enumerate(audio_files):
        inputs += ['-i', str(afile)]
        ms = round(starts[i] * 1000)
        filters.append(f'[{i + 1}:a]{voice_eq},adelay={ms}:all=1[v{i}]')
        labels.append(f'[v{i}]')
    filters.append(f"{''.join(labels)}amix=inputs={len(labels)}:duration=longest:normalize=0,alimiter=limit=0.83:level=0")
    sp.run(
        [ffmpeg, '-v', 'error', '-y'] + inputs + ['-filter_complex', ';'.join(filters), '-t', f'{duration:.2f}', '-ac', '2', '-ar', '44100', str(mix_wav)],
        check=True,
    )

    beat_video_frames = []
    for b_idx, v_path in enumerate(cfg.get('beatVideos', [])):
        if v_path and Path(v_path).exists():
            sub = tmp / f'bv_{b_idx}'
            sub.mkdir(exist_ok=True)
            sp.run(
                [
                    ffmpeg, '-v', 'error', '-y', '-i', str(v_path),
                    '-vf', f'fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}',
                    '-q:v', '2', str(sub / 'f%04d.jpg'),
                ],
                check=True,
            )
            beat_video_frames.append(sorted(sub.glob('f*.jpg')))
        else:
            beat_video_frames.append([])

    flow_frames = []
    flow_clip = cfg.get('flowRevealClip')
    if flow_clip and Path(flow_clip).exists():
        offset = max(0.0, float(cfg.get('flowRevealOffset', 0.0)))
        rev = ',reverse' if cfg.get('reverseFlowReveal', False) else ''
        clip_dur = probe_duration(flow_clip)
        reveal_sec = max(4.0, min(8.0, clip_dur - offset))
        start_f = round(offset * FPS)
        end_f = start_f + int(math.ceil(reveal_sec * FPS))
        sp.run(
            [
                ffmpeg, '-v', 'error', '-y', '-i', str(flow_clip),
                '-vf', f'fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}{rev},trim=start_frame={start_f}:end_frame={end_f},setpts=PTS-STARTPTS',
                '-q:v', '2', str(tmp / 'fl%03d.jpg'),
            ],
            check=True,
        )
        flow_frames = sorted(tmp.glob('fl*.jpg'))

    reel_path = out_dir / 'reel.mp4'
    cover_path = out_dir / 'cover.jpg'
    proc = sp.Popen(
        [
            ffmpeg, '-v', 'error', '-y',
            '-f', 'rawvideo', '-s', f'{W}x{H}', '-pix_fmt', 'rgb24', '-r', str(FPS), '-i', '-',
            '-i', str(mix_wav),
            '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart',
            str(reel_path),
        ],
        stdin=sp.PIPE,
    )

    total_frames = int(round(duration * FPS))
    end_card_start = duration - 2.35
    cover_saved = False

    for fr in range(total_frames):
        t = fr / FPS
        beat_idx = 0
        for i, st in enumerate(starts):
            if t >= st:
                beat_idx = i
        beat = beats[beat_idx]
        beat_start = starts[beat_idx]
        beat_end = starts[beat_idx + 1] if beat_idx + 1 < len(starts) else end_card_start
        dt = max(0.0, t - beat_start)
        beat_len = max(0.5, beat_end - beat_start)
        prog = ease(dt / beat_len)
        kind = beat.get('visualKind', 'background')

        if t >= end_card_start:
            im = cover_crop(styled_im, 1.06 + 0.14 * ease((t - end_card_start) / 2.35), 0.5, 0.48)
            im = ImageEnhance.Brightness(im).enhance(0.94)
            im.paste(shade, (0, 0, W, H), mask)
            d = ImageDraw.Draw(im)
            draw_text(d, 1020, 'W I N N I E E', 22, theme, 580)
            draw_text(d, 1084, cfg.get('title', 'Winniee'), 54, cream, 0, limit=600)
            draw_text(d, 1146, cfg.get('tagline', 'Preserved real botanicals in resin.'), 24, cream, 460, limit=590)
        else:
            b_frames = beat_video_frames[beat_idx] if beat_idx < len(beat_video_frames) else []
            if kind == 'flow_reveal' and flow_frames:
                fi = min(len(flow_frames) - 1, int(dt * FPS))
                im = Image.open(flow_frames[fi]).convert('RGB')
            elif b_frames:
                raw_fi = int(dt * FPS)
                span = max(1, len(b_frames) - 1)
                cycle = (raw_fi // span) % 2
                fi = (span - (raw_fi % span)) if cycle == 1 else (raw_fi % len(b_frames))
                im = Image.open(b_frames[fi]).convert('RGB')
            elif kind == 'product':
                # Two-shot dynamic cut: wide push-in first half, macro botanical close-up second half.
                if prog < 0.5:
                    im = cover_crop(product_im, 1.05 + 0.25 * (prog * 2), 0.5, 0.52 - 0.04 * prog)
                else:
                    p2 = (prog - 0.5) * 2
                    im = cover_crop(product_im, 1.45 + 0.22 * p2, 0.46 + 0.08 * p2, 0.48)
            elif kind == 'styled':
                im = cover_crop(styled_im, 1.04 + 0.24 * prog, 0.46 + 0.08 * prog, 0.52 - 0.04 * prog)
            else:
                bg_im = backdrops[beat_idx] if beat_idx < len(backdrops) else None
                if bg_im is not None:
                    im = cover_crop(bg_im, 1.05 + 0.22 * prog, 0.47 + 0.06 * prog, 0.52 - 0.04 * prog)
                else:
                    im = cover_crop(styled_im if beat_idx % 2 else product_im, 1.15 + 0.25 * prog, 0.5, 0.5)

            im.paste(shade, (0, 0, W, H), mask)
            d = ImageDraw.Draw(im)
            draw_text(d, 1026, beat.get('captionTop', ''), 32, cream, 520, limit=610)
            draw_text(d, 1086 + 8 * (1 - ease(dt / 0.24)), beat.get('captionBottom', ''), 48, theme, 0, limit=610)
            draw_text(d, 1152, 'W I N N I E E', 18, cream, 560)

        if not cover_saved and fr >= int(total_frames * 0.78):
            im.save(cover_path, quality=92)
            cover_saved = True

        proc.stdin.write(im.tobytes())

    proc.stdin.close()
    if proc.wait() != 0:
        raise RuntimeError('faceless_render.py ffmpeg encoding failed')
