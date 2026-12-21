"""Render a 20-28s faceless 9:16 Winniee product ad from a local manifest. Zero network calls."""
from edit_timeline import frame_index, onsets, plan
import io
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
def unpack_font(name):
    from fontTools.ttLib import TTFont
    font = TTFont(fonts_dir / f'{name}.woff2')
    font.flavor = None
    buf = io.BytesIO()
    font.save(buf)
    return buf.getvalue()

@functools.cache
def load_font(size, weight):
    name = 'jost-latin-wght-normal' if weight else 'cormorant-garamond-latin-wght-italic'
    try:
        f = ImageFont.truetype(str(fonts_dir / f'{name}.woff2'), size)
    except OSError:
        f = ImageFont.truetype(io.BytesIO(unpack_font(name)), size)
    try:
        f.set_variation_by_axes([weight or 650])
    except Exception:
        pass
    return f

def draw_text(d, y, s, size, color=cream, weight=540, x=360, limit=610):
    if not s:
        return
    minimum = 22 if cfg.get('hybrid') and size >= 40 else 18
    while size > minimum and d.textlength(s, font=load_font(size, weight)) > limit:
        size -= 2
    d.text((x, y+2), s, anchor='mm', font=load_font(size, weight), fill='#151110')
    d.text((x, y), s, anchor='mm', font=load_font(size, weight), fill=color)

def cover_crop(im, zoom=1.0, cx=0.5, cy=0.5):
    scale = min(im.width / W, im.height / H) / max(0.5, zoom)
    cw, ch = W * scale, H * scale
    left = max(0.0, min(im.width - cw, cx * im.width - cw / 2))
    top = max(0.0, min(im.height - ch, cy * im.height - ch / 2))
    return im.resize((W, H), Image.Resampling.BICUBIC, (left, top, left + cw, top + ch))

@functools.lru_cache(maxsize=4)
def portrait_plate(source):
    # Extend the photo's edge colours into the portrait margins, never stretch the jewellery.
    im = product_im if source == 'product' else styled_im
    back = cover_crop(im, 1.3).filter(ImageFilter.GaussianBlur(72))
    return ImageEnhance.Brightness(back).enhance(.65)

@functools.lru_cache(maxsize=16)
def feather(w,h):
    edge = Image.new('L',(w,h))
    ImageDraw.Draw(edge).rectangle((14,20,w-15,h-21),fill=255)
    return edge.filter(ImageFilter.GaussianBlur(10))

def portrait(source, progress):
    im = product_im if source == 'product' else styled_im
    scale = min(W/im.width, 910/im.height) * (.935+.065*progress)
    w,h = max(1,round(im.width*scale)),max(1,round(im.height*scale))
    plate = portrait_plate(source).copy()
    plate.paste(im.resize((w,h),Image.Resampling.LANCZOS),((W-w)//2,round(467-h/2)),feather(w,h))
    return plate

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
        return float(out)
    except Exception as exc:
        raise ValueError(f'Cannot measure {path}') from exc

hybrid = cfg.get('hybrid', False)
beats = cfg['beats']
audio_files = cfg['audioClips']
# Remove only the leading quiet region; preserve musical rests and decay.
music_path_raw = cfg.get('musicPath')
if music_path_raw:
    clean = out_dir / 'soundtrack.wav'
    sp.run([ffmpeg,'-v','error','-y','-i',music_path_raw,'-t','31','-af',
            'silenceremove=start_periods=1:start_threshold=-50dB:start_duration=0.045:start_silence=0.025',
            '-ar','44100','-ac','2',str(clean)], check=True)
    cfg['musicPath'] = str(clean)
voice_lengths = [probe_duration(p) for p in audio_files]
music_onsets = onsets(ffmpeg, cfg.get('musicPath'))
voice_tempo = 1.0
try:
    starts, duration = plan(beats, voice_lengths, music_onsets, FPS)
except ValueError as err:
    if 'Narration too long' not in str(err):
        raise
    available = 28.4 - 2.375 - len(voice_lengths) * 0.45
    needed = (sum(voice_lengths) / available) if available > 4.0 else 2.0
    if needed > 1.12:
        raise
    voice_tempo = min(1.12, max(1.01, needed + 0.01))
    fitted_lengths = [v / voice_tempo for v in voice_lengths]
    starts, duration = plan(beats, fitted_lengths, music_onsets, FPS)
voice_starts = [s + .12 for s in starts]
(out_dir / 'timing.json').write_text(json.dumps(dict(cuts=starts, voices=voice_starts, seconds=duration, voiceTempo=round(voice_tempo, 4))), 'utf8')

backdrops = []
for b_path in cfg.get('backgroundImages', []):
    if b_path and Path(b_path).exists():
        backdrops.append(Image.open(b_path).convert('RGB'))
    else:
        backdrops.append(None)

mask = Image.new('L', (1, H))
mask.putdata([round(170 * ease((y - 850) / 220) + 36 * ease((130 - y) / 130)) for y in range(H)])
if hybrid:
    mask.putdata([round(232 * ease((y - 703) / 328)) for y in range(H)])
mask = mask.resize((W, H))

@functools.lru_cache(maxsize=2)
def hero(source):
    # Fill edge to edge. Extend the actual edge colours outside square catalogue photos.
    photo = styled_im if source == 'styled' else product_im
    if photo.width/photo.height < .57:
        return cover_crop(photo)
    height = round(W*photo.height/photo.width)
    img = photo.resize((W, height), Image.Resampling.LANCZOS)
    top = max(0, (904-height)//2)
    result = Image.new('RGB',(W,H))
    result.paste(img,(0,top))
    for a,b,row in [(0,top,0),(top+height,H,height-1)]:
        if b>a:
            strip = img.crop((0,row,W,row+1)).resize((W,b-a)).filter(ImageFilter.GaussianBlur(7))
            result.paste(strip,(0,a))
    return result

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
    music_dur = probe_duration(music_path)
    if music_dur < 15.0:
        raise ValueError('Music too short for this edit; select a full track')
    inputs = (['-stream_loop', '-1', '-i', str(music_path)] if music_dur < duration - .03 else ['-i', str(music_path)])
    filters = [
        f'[0:a]atrim=0:{duration:.2f},asetpts=PTS-STARTPTS,loudnorm=I=-25:TP=-3:LRA=9,aresample=44100,afade=t=in:st=0:d=0.35,afade=t=out:st={duration - 1.2:.2f}:d=1.15,apad=whole_dur={duration:.2f}[m]'
    ]
    labels = []
    tempo_filter = f'atempo={voice_tempo:.4f},' if voice_tempo > 1.001 else ''
    voice_eq = f'{tempo_filter}highpass=f=85,equalizer=f=300:t=q:w=1:g=-2,highshelf=f=5550:g=-4,loudnorm=I=-16:TP=-2:LRA=7,aresample=44100'
    for i, afile in enumerate(audio_files):
        inputs += ['-i', str(afile)]
        ms = round(voice_starts[i] * 1000)
        filters.append(f'[{i + 1}:a]{voice_eq},adelay={ms}:all=1[v{i}]')
        labels.append(f'[v{i}]')
    filters.extend([
        f"{''.join(labels)}amix=inputs={len(labels)}:duration=longest:normalize=0,apad=whole_dur={duration},asplit=2[speech][key]",
        "[m][key]sidechaincompress=threshold=0.055:ratio=2.5:attack=18:release=330[bed]",
        "[speech][bed]amix=inputs=2:normalize=0,alimiter=limit=0.83:level=0:latency=1"
    ])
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

    if any(b.get('visualKind') == 'flow_reveal' for b in beats) and not flow_frames:
        raise ValueError('Missing reveal frames; verify trim offset')
    reel_path = out_dir / 'reel.mp4'
    cover_path = out_dir / 'cover.jpg'
    proc = sp.Popen(
        [
            ffmpeg, '-v', 'error', '-y',
            '-f', 'rawvideo', '-s', f'{W}x{H}', '-pix_fmt', 'rgb24', '-r', str(FPS), '-i', '-',
            '-i', str(mix_wav),
            '-c:v', 'libx264', '-crf', '17', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart',
            str(reel_path),
        ],
        stdin=sp.PIPE,
    )

    total_frames = int(round(duration * FPS))
    end_card_start = duration - 2.375
    cover_saved = False
    transition_frames = 6
    prev_section = None
    last_frame = None
    transition_from = None
    transition_step = 0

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
        section_key = ('end', -1) if t >= end_card_start else ('beat', beat_idx)
        if prev_section is not None and section_key != prev_section and last_frame is not None:
            transition_from = last_frame
            transition_step = 1
        prev_section = section_key

        if hybrid:
            end = t >= end_card_start
            frames = beat_video_frames[beat_idx]
            if end:
                end_prog = ease((t - end_card_start) / 2.375)
                im = cover_crop(hero('styled' if beats[-1]['visualKind']=='styled' else 'product'), 1.02 + .06 * end_prog, .5, .45 - .02 * end_prog)
            elif kind == 'flow_reveal' and flow_frames:
                im = Image.open(flow_frames[frame_index(dt, beat_len, len(flow_frames), FPS, reveal=True)]).convert('RGB')
            elif frames:
                im = Image.open(frames[frame_index(dt,beat_len,len(frames),FPS)]).convert('RGB')
            elif kind == 'background':
                pan_dir = 1 if beat_idx % 2 == 0 else -1
                im = cover_crop(backdrops[beat_idx], 1.04 + .13 * prog, .5 - .035 * pan_dir + .07 * pan_dir * prog, .51 - .03 * prog)
            elif kind == 'macro':
                x,y = cfg['focus']
                im = cover_crop(product_im,1.27+.14*prog,x-.025+.05*prog,y+.05)
            else:
                im = cover_crop(hero(kind), 1.02 + .08 * prog, .5, .45 - .02 * prog)
            im.paste(shade,(0,0,W,H),mask)
            d = ImageDraw.Draw(im)
            if end:
                draw_text(d,882,'W I N N I E E',23,theme,580)
                draw_text(d,960,cfg['title'],68,cream,0)
                draw_text(d,1042,cfg['tagline'],27,cream,460)
            else:
                top,bottom = beat['cards'][int(dt>=beat_len/2)]
                draw_text(d,893,top,41,cream,520)
                draw_text(d,970,bottom,68,theme,0)
                draw_text(d,1074,'W I N N I E E',22,cream,560)
        elif t >= end_card_start:
            im = portrait('styled', 1)
            im = ImageEnhance.Brightness(im).enhance(0.94)
            im.paste(shade, (0, 0, W, H), mask)
            d = ImageDraw.Draw(im)
            draw_text(d, 914, 'W I N N I E E', 22, theme, 580)
            draw_text(d, 977, cfg.get('title', 'Winniee'), 54, cream, 0, limit=600)
            draw_text(d, 1042, cfg.get('tagline', 'Preserved real botanicals in resin.'), 24, cream, 460, limit=590)
        else:
            b_frames = beat_video_frames[beat_idx] if beat_idx < len(beat_video_frames) else []
            if kind == 'flow_reveal' and flow_frames:
                fi = frame_index(dt, beat_len, len(flow_frames), FPS, reveal=True)
                im = Image.open(flow_frames[fi]).convert('RGB')
            elif b_frames:
                fi = frame_index(dt, beat_len, len(b_frames), FPS)
                im = Image.open(b_frames[fi]).convert('RGB')
            elif kind == 'product':
                # Two-shot dynamic cut: wide push-in first half, macro botanical close-up second half.
                if prog < 0.5:
                    im = portrait('product', prog*2)
                else:
                    p2 = (prog - 0.5) * 2
                    im = cover_crop(product_im, 1.45 + 0.22 * p2, 0.46 + 0.08 * p2, 0.48)
            elif kind == 'styled':
                im = portrait('styled', prog)
            else:
                bg_im = backdrops[beat_idx] if beat_idx < len(backdrops) else None
                if bg_im is not None:
                    im = cover_crop(bg_im, 1.05 + 0.22 * prog, 0.47 + 0.06 * prog, 0.52 - 0.04 * prog)
                else:
                    # Abstract colour and texture before the reveal, never the whole item.
                    detail = cover_crop(styled_im if beat_idx else product_im, 3.8 - .6*prog, .36+.24*prog, .5)
                    im = Image.blend(editorial_backdrop(beat_idx,t), detail.filter(ImageFilter.GaussianBlur(12)), .68)

            im.paste(shade, (0, 0, W, H), mask)
            d = ImageDraw.Draw(im)
            draw_text(d, 914, beat.get('captionTop', ''), 32, cream, 520, limit=610)
            draw_text(d, 977 + 18 * (1 - ease((dt-.08) / .26)), beat.get('captionBottom', ''), 48, theme, 0, limit=610)
            draw_text(d, 1042, 'W I N N I E E', 18, cream, 560)

        out_frame = im
        if transition_from is not None and 0 < transition_step <= transition_frames:
            alpha = ease(transition_step / (transition_frames + 1))
            out_frame = Image.blend(transition_from, im, alpha)
            transition_step += 1
            if transition_step > transition_frames:
                transition_from = None
                transition_step = 0
        last_frame = im

        if not cover_saved and ((kind in ('product', 'flow_reveal') and prog>=.45) if hybrid else fr >= round((starts[2] + .78 * (starts[3]-starts[2])) * FPS)):
            out_frame.save(cover_path, quality=92)
            cover_saved = True

        proc.stdin.write(out_frame.tobytes())

    proc.stdin.close()
    if proc.wait() != 0:
        raise RuntimeError('faceless_render.py ffmpeg encoding failed')
