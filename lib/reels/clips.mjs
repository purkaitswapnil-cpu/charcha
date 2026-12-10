// AI clips from Google Flow, checked against the real piece and cut on the beat into a reel.
//
// The clips are made by hand in Flow (labs.google/fx/tools/flow) on the owner's AI Pro credits, each from one of the
// product's own photos as its first frame, then downloaded into data/reels/flow/clips/<slug>/ (any file names).
//
//   check: for each clip, which of the product's photos it started from and how closely its first frame keeps that
//          photo; then, through the clip, how the piece's own colour moves (its size on screen, its hue) and where the
//          picture jumps. A contact sheet beside each clip (<clip>.sheet.jpg) shows the photo it came from, the clip
//          every half second or so, and the piece close up, to look at before using it.
//   cut:   shots trimmed to whole beats of a composer song, hard cuts on the beat (what the studied reels do), scaled
//          to 1080×1920, with the song and an optional line at the top.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { DATA, OUT, ROOT, borrow, ffmpeg } from '../paths.mjs';
import { prepare as compose, STYLES as SONGS } from './music.mjs';

export const CLIPS = path.join(DATA, 'reels', 'flow', 'clips');
export const DESIGNS = path.join(DATA, 'designs');
const REELS = path.join(OUT, 'reels');
const VIDEO = /\.(mp4|mov|webm|m4v)$/i;
const PHOTO = /\.(jpe?g|png|webp)$/i;

const run = (cmd, args, opt = {}) => new Promise((ok, no) => {
  execFile(cmd, args, { maxBuffer: 1 << 30, windowsHide: true, encoding: 'buffer', ...opt }, (e, out, err) => {
    if (e && !opt.lenient) no(new Error(String(err || e.message).trim().split('\n').filter((l) => !/Terminating thread|Task finished|Nothing was written/.test(l)).slice(-6).join(' | ')));
    else ok({ out, err: String(err) });
  });
});

function sharpOrThrow() {
  const sharp = borrow('sharp');
  if (!sharp) throw new Error('sharp wasn’t found (it comes from the Winniee site’s node_modules)');
  return sharp;
}

function bin() {
  const b = ffmpeg();
  if (!b) throw new Error('ffmpeg wasn’t found');
  return b;
}

/* ------------------------------ what's there ------------------------------ */

/** Clips waiting, newest last: [{ slug, file, name }]. In data/reels/flow/clips/<slug>/, or <slug>--<anything>.mp4 there. */
export function list(only) {
  if (!fs.existsSync(CLIPS)) return [];
  const out = [];
  for (const e of fs.readdirSync(CLIPS, { withFileTypes: true })) {
    if (e.isDirectory()) {
      for (const f of fs.readdirSync(path.join(CLIPS, e.name)).filter((x) => VIDEO.test(x))) out.push({ slug: e.name, file: path.join(CLIPS, e.name, f), name: f });
    } else if (VIDEO.test(e.name) && e.name.includes('--')) {
      out.push({ slug: e.name.split('--')[0], file: path.join(CLIPS, e.name), name: e.name });
    }
  }
  return out.filter((c) => !only || c.slug === only).sort((a, b) => fs.statSync(a.file).mtimeMs - fs.statSync(b.file).mtimeMs);
}

/** The product's own photos (data/designs/<slug>/*.jpg): [{ name, file }]. */
export function photosOf(slug) {
  const dir = path.join(DESIGNS, slug);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => PHOTO.test(f)).map((f) => ({ name: f.replace(PHOTO, ''), file: path.join(dir, f) }));
}

/** The design's facts (name, lines, where its pictures came from), or null. */
export function designOf(slug) {
  try { return JSON.parse(fs.readFileSync(path.join(DESIGNS, slug, 'design.json'), 'utf8')); } catch { return null; }
}

/** Size, length and frame rate, read from ffmpeg's own report (imageio's ffmpeg comes without ffprobe). */
export async function probe(file) {
  const { err } = await run(bin(), ['-hide_banner', '-i', file], { lenient: true });
  const d = err.match(/Duration: (\d+):(\d+):([\d.]+)/), v = err.match(/Video: .*?, (\d{2,5})x(\d{2,5})[ ,]/), f = err.match(/Video: .*?, ([\d.]+) fps/);
  return { seconds: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0, w: v ? +v[1] : 0, h: v ? +v[2] : 0, fps: f ? +f[1] : 0, audio: /Audio: /.test(err) };
}

/** Frames as raw RGB, `fps` a second, `width` wide: { w, h, frames: [{ t, rgb }] }. */
export async function frames(file, { fps = 6, width = 180, info } = {}) {
  const p = info ?? (await probe(file));
  if (!p.w) throw new Error(`${path.basename(file)} has no picture ffmpeg can read`);
  const h = Math.max(2, Math.round((p.h * width) / p.w / 2) * 2);
  const { out } = await run(bin(), ['-v', 'error', '-i', file, '-vf', `fps=${fps},scale=${width}:${h}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']);
  const size = width * h * 3, list = [];
  for (let i = 0; i + size <= out.length; i += size) list.push({ t: +(i / size / fps).toFixed(3), rgb: out.subarray(i, i + size) });
  return { w: width, h, frames: list };
}

/* ------------------------------ colour ------------------------------ */

function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, mx ? d / mx : 0, mx / 255];
}
const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/**
 * The piece's own colour: the strongest saturated hue in its product photo (Winniee's photos are on light, plain
 * grounds, so what is colourful is the piece). { hue, tol, share }
 */
export async function signature(photo) {
  const sharp = sharpOrThrow();
  const { data, info } = await sharp(photo).resize(256, 256, { fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const bins = new Float64Array(36);
  let n = 0;
  for (let i = 0; i < info.width * info.height; i++) {
    const [h, s, v] = hsv(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
    if (s < 0.3 || v < 0.15) continue;
    bins[Math.floor(h / 10) % 36] += s;
    n++;
  }
  let peak = 0;
  for (let i = 1; i < 36; i++) if (bins[i] + bins[(i + 35) % 36] + bins[(i + 1) % 36] > bins[peak] + bins[(peak + 35) % 36] + bins[(peak + 1) % 36]) peak = i;
  let cx = 0, cy = 0;
  for (let i = 0; i < info.width * info.height; i++) {
    const [h, s, v] = hsv(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
    if (s < 0.3 || v < 0.15 || hueGap(h, peak * 10 + 5) > 20) continue;
    cx += Math.cos((h * Math.PI) / 180) * s; cy += Math.sin((h * Math.PI) / 180) * s;
  }
  const hue = ((Math.atan2(cy, cx) * 180) / Math.PI + 360) % 360;
  return { hue: +hue.toFixed(1), tol: 22, share: +(n / (info.width * info.height)).toFixed(3) };
}

/** Where the piece's colour is in one frame: { area (0–1 of the frame), hue, sat, box [x0, y0, x1, y1] in 0–1 } or null. */
export function pieceIn(rgb, w, h, sig) {
  const xs = [], ys = [];
  let cx = 0, cy = 0, ss = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3, [hu, s, v] = hsv(rgb[i], rgb[i + 1], rgb[i + 2]);
    if (s < 0.28 || v < 0.12 || hueGap(hu, sig.hue) > sig.tol) continue;
    xs.push(x); ys.push(y);
    cx += Math.cos((hu * Math.PI) / 180); cy += Math.sin((hu * Math.PI) / 180); ss += s;
  }
  const n = xs.length;
  if (n < Math.max(6, w * h * 0.0004)) return null;
  xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
  const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
  return {
    area: +(n / (w * h)).toFixed(5),
    hue: +(((Math.atan2(cy, cx) * 180) / Math.PI + 360) % 360).toFixed(1),
    sat: +(ss / n).toFixed(3),
    box: [q(xs, 0.02) / w, q(ys, 0.02) / h, (q(xs, 0.98) + 1) / w, (q(ys, 0.98) + 1) / h].map((v) => +v.toFixed(4)),
  };
}

/* ------------------------------ which photo it started from ------------------------------ */

async function grey(sharp, input, w, h, raw, colour = false) {
  let img = (raw ? sharp(input, { raw }) : sharp(input)).resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).removeAlpha();
  if (!colour) img = img.greyscale();
  const { data } = await img.raw().toBuffer({ resolveWithObject: true });
  return Float32Array.from(data);
}

/**
 * Mean difference (0–255) of photo `o` (ow×oh) placed at (dx, dy) over frame `f` (fw×fh), on where they overlap;
 * c is 1 for grey, 3 for colour.
 */
function gap(f, fw, fh, o, ow, oh, dx, dy, c = 1) {
  const x0 = Math.max(0, dx), y0 = Math.max(0, dy), x1 = Math.min(fw, dx + ow), y1 = Math.min(fh, dy + oh);
  if (x1 <= x0 || y1 <= y0) return { d: 255, cover: 0 };
  let s = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const a = (y * fw + x) * c, b = ((y - dy) * ow + (x - dx)) * c;
    for (let k = 0; k < c; k++) s += Math.abs(f[a + k] - o[b + k]);
  }
  const n = (x1 - x0) * (y1 - y0);
  return { d: s / (n * c), cover: n / (ow * oh) };
}

/**
 * Finds which of the product's photos a frame was made from, and where it sits in the frame (Flow makes a photo
 * taller by continuing it above and below, sometimes a little bigger or smaller). The gap is how much the photo
 * changed on the way, 0–255 in colour: under ~10 it was kept, over ~20 it was redrawn.
 */
export async function sourceOf(frame, fw, fh, photos) {
  const sharp = sharpOrThrow(), W = 48, H = Math.round((W * fh) / fw);
  const f = await grey(sharp, frame, W, H, { width: fw, height: fh, channels: 3 });
  // Where each photo fits best, in grey (fast, and not fooled by a change of light).
  const fits = [];
  for (const p of photos) {
    const m = await sharp(p.file).metadata();
    let best = null;
    for (let s = 0.7; s <= 1.301; s += 0.05) {
      const ow = Math.round(W * s), oh = Math.round((ow * m.height) / m.width);
      if (oh > H * 1.15) continue;
      const o = await grey(sharp, p.file, ow, oh);
      for (let dy = Math.min(0, H - oh); dy <= Math.max(0, H - oh); dy++) for (let dx = Math.min(0, W - ow); dx <= Math.max(0, W - ow); dx++) {
        const g = gap(f, W, H, o, ow, oh, dx, dy);
        if (g.cover >= 0.8 && (!best || g.d < best.d)) best = { ...g, photo: p, m, s, dx, dy };
      }
    }
    if (best) fits.push(best);
  }
  if (!fits.length) return null;
  const top = Math.min(...fits.map((x) => x.d));
  // Then, in colour and at four times the size, which of the close ones it really is (a gold and a silver version
  // of the same photo look alike in grey).
  const K = 4, W2 = W * K, H2 = Math.round((W2 * fh) / fw);
  const f2 = await grey(sharp, frame, W2, H2, { width: fw, height: fh, channels: 3 }, true);
  const fine = [];
  for (const b of fits.filter((x) => x.d <= top * 1.6 + 2)) {
    const ow = Math.round(W2 * b.s), oh = Math.round((ow * b.m.height) / b.m.width);
    const o2 = await grey(sharp, b.photo.file, ow, oh, null, true);
    let best = null;
    for (let dy = b.dy * K - K; dy <= b.dy * K + K; dy++) for (let dx = b.dx * K - K; dx <= b.dx * K + K; dx++) {
      const g = gap(f2, W2, H2, o2, ow, oh, dx, dy, 3);
      if (g.cover >= 0.8 && (!best || g.d < best.d)) best = { ...g, b, ow, oh, dx, dy, o2 };
    }
    if (best) fine.push(best);
  }
  fine.sort((p, q) => p.d - q.d);
  let won = fine[0] ?? null;
  // Two versions of one photo (a gold and a silver piece) differ mostly in the metal: where one photo is warm yellow
  // and the other grey, the frame votes for the one whose metal it shows.
  if (fine.length > 1 && fine[1].d < fine[0].d * 1.3) {
    const [A, B] = fine, at = (c, x, y) => { const u = x - c.dx, v = y - c.dy; return u >= 0 && v >= 0 && u < c.ow && v < c.oh ? (v * c.ow + u) * 3 : -1; };
    const kind = (a, i) => { const [h, s, v] = hsv(a[i], a[i + 1], a[i + 2]); return v < 0.2 ? 'dark' : s < 0.14 ? 'grey' : s > 0.25 && h >= 25 && h <= 65 ? 'warm' : 'other'; };
    let va = 0, vb = 0;
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
      const ia = at(A, x, y), ib = at(B, x, y);
      if (ia < 0 || ib < 0) continue;
      const ka = kind(A.o2, ia), kb = kind(B.o2, ib);
      if (ka === kb || !['warm', 'grey'].includes(ka) || !['warm', 'grey'].includes(kb)) continue;
      const kf = kind(f2, (y * W2 + x) * 3);
      if (kf === ka) va++;
      else if (kf === kb) vb++;
    }
    if (va + vb >= 12 && vb > va * 1.5) won = B;
  }
  if (!won) return null;
  const { b, ow, oh, dx, dy, d } = won;
  return {
    photo: b.photo.name, file: b.photo.file, scale: +b.s.toFixed(2),
    place: [dx / W2, dy / H2, (dx + ow) / W2, (dy + oh) / H2].map((v) => +v.toFixed(3)),
    gap: +d.toFixed(1), kept: d < 10 ? 'kept' : d < 20 ? 'close' : 'redrawn',
  };
}

/* ------------------------------ checking a clip ------------------------------ */

/**
 * Checks one clip. Writes <clip>.check.json and <clip>.sheet.jpg beside it and returns the check:
 * { file, slug, seconds, size, source, piece: [{ t, area, hue, sat, box }], jumps, flags: [...], ok }
 */
export async function check(clip, { sheetFrames = 8 } = {}) {
  const sharp = sharpOrThrow();
  const info = await probe(clip.file);
  const photos = photosOf(clip.slug);
  const main = photos.find((p) => p.name === 'product') ?? photos[0];
  if (!main) throw new Error(`No photos for ${clip.slug} in ${path.relative(process.cwd(), DESIGNS)}`);
  const sig = await signature(main.file);
  const { w, h, frames: fr } = await frames(clip.file, { fps: 6, width: 180, info });
  if (!fr.length) throw new Error(`${clip.name}: no frames`);

  const source = await sourceOf(fr[0].rgb, w, h, photos);
  const piece = fr.map((f) => ({ t: f.t, ...(pieceIn(f.rgb, w, h, sig) ?? { area: 0 }) }));

  // How much the picture changes from one sample to the next (grey, 48 px wide): steady motion is small and even,
  // a morph or a glitch stands out.
  const small = [];
  for (const f of fr) small.push(await grey(sharp, f.rgb, 48, Math.round((48 * h) / w), { width: w, height: h, channels: 3 }));
  const jumps = [];
  for (let i = 1; i < small.length; i++) {
    let s = 0;
    for (let k = 0; k < small[i].length; k++) s += Math.abs(small[i][k] - small[i - 1][k]);
    jumps.push(+(s / small[i].length).toFixed(2));
  }

  const flags = [], a0 = piece[0].area || 1e-9, typical = [...jumps].sort((a, b) => a - b)[Math.floor(jumps.length / 2)] ?? 0;
  if (source && source.kept === 'redrawn') flags.push(`first frame redraws the ${source.photo} photo (gap ${source.gap})`);
  if (!piece[0].area) flags.push('the piece’s colour isn’t in the first frame');
  piece.forEach((p, i) => {
    if (!i) return;
    if (p.area < a0 * 0.25) flags.push(`${p.t.toFixed(1)} s: the piece is mostly gone (${Math.round((p.area / a0) * 100)}% of its first size)`);
    const prev = piece[i - 1].area;
    if (prev && p.area && (p.area / prev > 1.7 || p.area / prev < 0.55)) flags.push(`${p.t.toFixed(1)} s: the piece changes size suddenly (${(p.area / prev).toFixed(2)}×)`);
    if (p.area && piece[0].area && hueGap(p.hue, piece[0].hue) > 14) flags.push(`${p.t.toFixed(1)} s: the piece’s colour shifts ${Math.round(hueGap(p.hue, piece[0].hue))}°`);
  });
  jumps.forEach((j, i) => { if (j > Math.max(10, typical * 4)) flags.push(`${fr[i + 1].t.toFixed(1)} s: the picture jumps (${j} vs ${typical} usually)`); });

  // The stretches worth using: the clip less 0.35 s either side of any moment flagged above.
  const bad = [];
  piece.forEach((p, i) => {
    if (!i) return;
    const prev = piece[i - 1].area;
    if ((p.area < a0 * 0.25) || (prev && p.area && (p.area / prev > 1.7 || p.area / prev < 0.55)) || (p.area && piece[0].area && hueGap(p.hue, piece[0].hue) > 14)) bad.push(p.t);
  });
  jumps.forEach((j, i) => { if (j > Math.max(10, typical * 4)) bad.push(fr[i + 1].t); });
  const usable = [];
  let from = 0;
  for (const t of [...new Set(bad)].sort((x, y) => x - y)) {
    if (t - 0.35 - from >= 0.6) usable.push([+from.toFixed(2), +(t - 0.35).toFixed(2)]);
    from = Math.max(from, t + 0.35);
  }
  if (info.seconds - 0.05 - from >= 0.6) usable.push([+from.toFixed(2), +(info.seconds - 0.05).toFixed(2)]);

  const result = {
    usable,
    file: clip.file, slug: clip.slug, name: clip.name, seconds: +info.seconds.toFixed(2), size: [info.w, info.h], fps: info.fps,
    signature: sig, source, piece, jumps, flags, ok: !flags.length, at: new Date().toISOString(),
  };
  result.sheet = await sheet(clip, result, { count: sheetFrames, info });
  fs.writeFileSync(`${clip.file}.check.json`, JSON.stringify(result, null, 1));
  return result;
}

/** The contact sheet: the photo the clip came from, then the clip across its length; below each, the piece close up. */
async function sheet(clip, r, { count, info }) {
  const sharp = sharpOrThrow(), TW = 240, TH = Math.round((TW * 16) / 9), CW = 240, LAB = 34;
  const dur = Math.max(0.1, info.seconds - 0.05), times = Array.from({ length: count }, (_, i) => +((dur * i) / (count - 1 || 1)).toFixed(2));
  const width = 480, height = Math.round((width * info.h) / info.w / 2) * 2;
  const shots = [];
  for (const t of times) {
    const { out } = await run(bin(), ['-v', 'error', '-ss', String(Math.min(t, dur - 0.04)), '-i', clip.file, '-frames:v', '1', '-vf', `scale=${width}:${height}:flags=lanczos`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']);
    if (out.length >= width * height * 3) shots.push({ t, rgb: out.subarray(0, width * height * 3) });
  }
  const sig = r.signature;
  // A square around the piece (box in 0–1 of a W×H picture), a little wider than it.
  const closeUp = (img, W, H, box) => {
    const [x0, y0, x1, y1] = box, cx = ((x0 + x1) / 2) * W, cy = ((y0 + y1) / 2) * H;
    const side = Math.min(W, H, Math.max(24, Math.max((x1 - x0) * W, (y1 - y0) * H) * 1.35));
    const left = Math.round(Math.min(Math.max(0, cx - side / 2), W - side)), top = Math.round(Math.min(Math.max(0, cy - side / 2), H - side));
    const s = Math.max(1, Math.floor(Math.min(side, W - left, H - top)));
    return img.extract({ left, top, width: s, height: s }).resize(CW, CW, { kernel: 'lanczos3' }).jpeg().toBuffer();
  };
  // The photo it came from, as made (not the clip's first frame); its close-up is cut from the full-size photo.
  const src = r.source?.file ?? photosOf(clip.slug)[0]?.file;
  const tiles = [];
  if (src) {
    const meta = await sharp(src).metadata();
    const look = await sharp(src).resize(480).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const p = pieceIn(look.data, look.info.width, look.info.height, sig);
    tiles.push({
      label: `photo: ${r.source?.photo ?? '?'}`,
      img: await sharp(src).resize(TW, TH, { fit: 'contain', background: '#1a1a1a' }).removeAlpha().jpeg().toBuffer(),
      crop: p ? await closeUp(sharp(src).removeAlpha(), meta.width, meta.height, p.box) : null,
    });
  }
  for (const s of shots) {
    const raw = { width, height, channels: 3 }, p = pieceIn(s.rgb, width, height, sig);
    tiles.push({
      label: `${s.t.toFixed(1)} s`,
      img: await sharp(s.rgb, { raw }).resize(TW, TH, { fit: 'contain', background: '#1a1a1a' }).jpeg().toBuffer(),
      crop: p ? await closeUp(sharp(s.rgb, { raw }), width, height, p.box) : null,
    });
  }
  const W = tiles.length * TW, H = LAB + TH + CW + LAB;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const verdict = r.flags.length ? `${r.flags.length} to look at: ${r.flags.slice(0, 2).join(' · ')}${r.flags.length > 2 ? ' …' : ''}` : 'nothing flagged';
  const text = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg"><style>text{font:600 15px Segoe UI, Arial, sans-serif;fill:#eee}</style>
${tiles.map((t, i) => `<text x="${i * TW + 8}" y="${LAB - 10}">${esc(t.label)}</text>`).join('')}
<text x="8" y="${H - 11}" style="font-weight:400;fill:#bbb">${esc(`${r.name} · ${r.size.join('×')} · ${r.seconds} s · first frame vs photo: ${r.source ? `${r.source.kept} (gap ${r.source.gap})` : 'no match'} · ${verdict}`)}</text></svg>`;
  const layers = [{ input: Buffer.from(text), left: 0, top: 0 }];
  tiles.forEach((t, i) => {
    layers.push({ input: t.img, left: i * TW, top: LAB });
    if (t.crop) layers.push({ input: t.crop, left: i * TW, top: LAB + TH });
  });
  const file = `${clip.file}.sheet.jpg`;
  await sharp({ create: { width: W, height: H, channels: 3, background: '#111' } }).composite(layers).jpeg({ quality: 86 }).toFile(file);
  return file;
}

/* ------------------------------ cutting a reel ------------------------------ */

const FONTS = ['seguisb.ttf', 'segoeuib.ttf', 'arialbd.ttf', 'georgia.ttf'];
function fontFile() {
  const dirs = [process.env.WINDIR ? path.join(process.env.WINDIR, 'Fonts') : 'C:/Windows/Fonts', '/usr/share/fonts/truetype/dejavu', '/System/Library/Fonts/Supplemental'];
  for (const d of dirs) for (const f of [...FONTS, 'DejaVuSans-Bold.ttf', 'Georgia.ttf']) if (fs.existsSync(path.join(d, f))) return path.join(d, f);
  return null;
}

/**
 * Plans the cut: from each usable clip, shots of `beats` beats one after another, taking turns between clips, until
 * the clips run out or `seconds` is reached. The first `skip` seconds of each clip are left out (Flow's first frame is
 * the still photo). Returns [{ file, from, beats }].
 */
export function plan(clips, { bpm, beats = 3, seconds = 15, skip = 0.25 } = {}) {
  const len = (beats * 60) / bpm, at = clips.map(() => skip), out = [];
  let total = 0, moved = true;
  while (total + len <= seconds + 1e-6 && moved) {
    moved = false;
    for (let i = 0; i < clips.length && total + len <= seconds + 1e-6; i++) {
      if (at[i] + len > clips[i].seconds - 0.05) continue;
      out.push({ file: clips[i].file, from: +at[i].toFixed(3), beats });
      at[i] += len; total += len; moved = true;
    }
  }
  return out;
}

/**
 * Cuts the reel: every shot a whole number of beats of the song, hard cuts on the beat, 1080×1920 at 30 fps, the song
 * under it, and `hook` (a short line) at the top for the first two bars.
 * { slug, shots: [{ file, from, beats }], song, seed, hook, file } → { file, seconds, bpm, cuts }
 */
export async function cut({ slug, shots, song = 'santoor-sunrise', seed = 1, hook = '', file }) {
  if (!shots.length) throw new Error('Nothing to cut: no shots');
  const bpm = SONGS[song]?.bpm;
  if (!bpm) throw new Error(`No song ${song}; songs: ${Object.keys(SONGS).join(', ')}`);
  const FPS = 30, beat = 60 / bpm;
  let t = 0;
  const segs = shots.map((s) => { const a = t; t += s.beats * beat; return { ...s, frames: Math.round(t * FPS) - Math.round(a * FPS), at: +a.toFixed(3) }; });
  const total = t;
  const dir = path.join(REELS, slug);
  const work = path.join(dir, '.work');
  fs.mkdirSync(work, { recursive: true });
  const m = await compose({ source: 'composer', style: song, seed }, total, work);

  const args = ['-y', '-v', 'error'];
  segs.forEach((s) => args.push('-ss', s.from.toFixed(3), '-i', s.file));
  if (m) args.push('-i', m.wav);
  const fit = 'scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos:out_range=tv,crop=1080:1920,setsar=1';
  let graph = segs.map((s, i) => `[${i}:v]fps=${FPS},${fit},trim=end_frame=${s.frames},setpts=PTS-STARTPTS,format=yuv420p[v${i}]`).join(';');
  graph += `;${segs.map((_, i) => `[v${i}]`).join('')}concat=n=${segs.length}:v=1:a=0[cut]`;
  let last = 'cut';
  const font = hook ? fontFile() : null;
  if (hook && font) {
    // Instagram's "classic with background" look: dark words on a white band, near the top, for the first two bars.
    fs.copyFileSync(font, path.join(work, 'hook.ttf'));
    fs.writeFileSync(path.join(work, 'hook.txt'), hook);
    graph += `;[cut]drawtext=fontfile=hook.ttf:textfile=hook.txt:fontsize=70:fontcolor=0x2b2118:box=1:boxcolor=white@0.94:boxborderw=28:x=(w-text_w)/2:y=h*0.14:enable='lt(t,${(8 * beat).toFixed(2)})'[out]`;
    last = 'out';
  }
  args.push('-filter_complex', graph, '-map', `[${last}]`);
  if (m) args.push('-map', `${segs.length}:a`, '-af', `afade=t=out:st=${Math.max(0, total - 0.9).toFixed(2)}:d=0.9`, '-c:a', 'aac', '-b:a', '192k');
  const out = file ?? path.join(dir, `flow-${song}-${shots.length}cuts.mp4`);
  args.push('-t', total.toFixed(3), '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-movflags', '+faststart', path.resolve(out));
  await run(bin(), args, { cwd: work });
  const recipe = { kind: 'flow-cut', slug, song, seed, bpm, hook, seconds: +total.toFixed(3), shots: segs.map(({ file: f, from, beats, at }) => ({ file: path.relative(process.cwd(), f), from, beats, at })) };
  fs.writeFileSync(out.replace(/\.mp4$/, '.json'), JSON.stringify(recipe, null, 1));
  await run(bin(), ['-y', '-v', 'error', '-ss', String(Math.min(total / 2, 2)), '-i', out, '-frames:v', '1', '-q:v', '3', out.replace(/\.mp4$/, '.jpg')]);
  return { file: out, seconds: +total.toFixed(2), bpm, cuts: segs.length, music: Boolean(m), hook: Boolean(hook && font) };
}

/* ------------------------------ sound design: Earshot ------------------------------ */

export const SFX = path.join(DATA, 'reels', 'sfx');

/** Earshot (github.com/Leonxlnx/earshot), installed in .venv-earshot, or EARSHOT in .env. */
function earshot() {
  const own = process.env.EARSHOT?.trim();
  if (own) return own;
  const exe = process.platform === 'win32' ? path.join(ROOT, '.venv-earshot', 'Scripts', 'earshot.exe') : path.join(ROOT, '.venv-earshot', 'bin', 'earshot');
  if (!fs.existsSync(exe)) throw new Error('Earshot isn’t installed: python -m venv .venv-earshot, then pip install "earshot @ git+https://github.com/Leonxlnx/earshot" into it');
  return exe;
}

/**
 * One sound from Earshot's bank, rendered once and kept in data/reels/sfx: { file, id, peak, onset, dur, ok }.
 * peak is the second of its loudest moment (put that on the cut).
 */
export async function sound(id, { dur, apex, seed } = {}) {
  fs.mkdirSync(SFX, { recursive: true });
  const key = [id.replace(/[^a-z0-9]+/gi, '-'), dur && `d${dur}`, apex && `a${apex}`, seed && `s${seed}`].filter(Boolean).join('_');
  const wav = path.join(SFX, `${key}.wav`), meta = `${wav}.json`;
  if (fs.existsSync(wav) && fs.existsSync(meta)) return JSON.parse(fs.readFileSync(meta, 'utf8'));
  const args = ['sfx', 'render', id, '-o', wav, '--json', '--peak', '-1'];
  if (dur) args.push('--dur', String(dur));
  if (apex) args.push('--apex', String(apex));
  if (seed) args.push('--seed', String(seed));
  const { out } = await run(earshot(), args, { env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  const r = JSON.parse(String(out)), m = r.meta ?? {};
  const info = { file: wav, id, peak: m.peak_s ?? 0, onset: m.onset_s ?? 0, dur: m.dur_s ?? 0, ok: m.checks?.ok !== false };
  fs.writeFileSync(meta, JSON.stringify(info));
  return info;
}

/* ------------------------------ words on screen ------------------------------ */

// Instagram's own look: bold words on a rounded band. Places keep clear of Instagram's buttons and caption.
export const CARDS = {
  hook: { font: 'Segoe UI Black', file: 'seguibl.ttf', size: 78, fg: '#1d1a17', bg: '#ffffff', y: 0.12 },
  note: { font: 'Segoe UI Semibold', file: 'seguisb.ttf', size: 58, fg: '#1d1a17', bg: 'rgba(255,255,255,0.93)', y: 0.13 },
  tag: { font: 'Segoe UI Black', file: 'seguibl.ttf', size: 66, fg: '#ffffff', bg: 'rgba(20,16,14,0.62)', y: 0.66 },
  cta: { font: 'Segoe UI Black', file: 'seguibl.ttf', size: 64, fg: '#ffffff', bg: '#5b2a86', y: 0.115 },
};

/** A word card as a PNG (transparent around a rounded band): { file, w, h }. */
export async function card(text, style = 'hook', dir = SFX) {
  const sharp = sharpOrThrow(), s = CARDS[style] ?? CARDS.hook;
  const fonts = process.env.WINDIR ? path.join(process.env.WINDIR, 'Fonts') : 'C:/Windows/Fonts';
  const esc = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const markup = `<span foreground="${s.fg}">${esc(text)}</span>`;
  const words = sharp({ text: { text: markup, font: `${s.font} ${s.size}`, fontfile: path.join(fonts, s.file), rgba: true, dpi: 72, align: 'centre', spacing: Math.round(s.size * 0.12), width: 900, wrap: 'word' } });
  const png = await words.png().toBuffer(), m = await sharp(png).metadata();
  const px = Math.round(s.size * 0.55), py = Math.round(s.size * 0.32), W = m.width + px * 2, H = m.height + py * 2, r = Math.round(Math.min(H / 2, s.size * 0.45));
  const band = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg"><rect width="${W}" height="${H}" rx="${r}" ry="${r}" fill="${s.bg}"/></svg>`);
  const name = `card-${style}-${text.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.png`, file = path.join(dir, name);
  fs.mkdirSync(dir, { recursive: true });
  await sharp(band).composite([{ input: png, left: px, top: py }]).png().toFile(file);
  return { file, w: W, h: H, y: s.y };
}

/* ------------------------------ the edit ------------------------------ */

/**
 * Edits a reel from a recipe, on the beat of a real track (data/reels/music, with its .beats.json):
 * {
 *   slug, music: { file, start },                         start: where in the track to begin (a downbeat)
 *   shots: [{ clip, from, beats,                           clip in data/reels/flow/clips/<slug>/, from in its seconds
 *             speed,                                       1 = as made, 1.6 = faster, 0.6 = smooth slow motion
 *             whip: 'left'|'up'|true,                      a whip pan into this shot (motion-blurred slide, 0.2 s)
 *             punch: [beats],                              quick zoom-ins, in beats from the shot's start
 *             push, shake,                                 a slow digital push-in (0.04 = 4%) and handheld shake (px)
 *             riser, cue: { at, sound } }],                a riser that lands on the cue (a second of the clip)
 *   texts: [{ text, style, at, beats, y }],                at and beats count the track's beats from the start
 *   sfx: 'auto' | [{ id, at, gain, align: 'peak'|'start'|'end' }],
 *   levels: { music, whoosh, whip, pop, hit, shimmer, riser, sting }  (dB)
 * }
 * Cuts land on the track's own beats (not an even grid), each frame-exact at 30 fps.
 */
export async function edit(recipe, { file } = {}) {
  const { slug } = recipe, FPS = 30, WHIP = 6, HALF = WHIP / 2;
  const musicFile = path.resolve(recipe.music.file);
  const grid = JSON.parse(fs.readFileSync(`${musicFile}.beats.json`, 'utf8'));
  const i0 = Math.max(0, grid.beats.findIndex((b) => b >= recipe.music.start - 0.02)), b0 = grid.beats[i0], step = 60 / grid.bpm;
  const T = (k) => { const i = i0 + k, last = grid.beats.length - 1; return i <= last ? grid.beats[i] - b0 : grid.beats[last] - b0 + (i - last) * step; };
  const F = (sec) => Math.round(sec * FPS);

  // The shots, frame-exact on the beat.
  let k = 0;
  const segs = [];
  for (const s of recipe.shots) {
    // A shot names a clip in data/reels/flow/clips/<slug>/ (clip) or any file (file).
    const f = s.file ? path.resolve(s.file) : path.join(CLIPS, slug, s.clip), len = (await probe(f)).seconds, a = F(T(k)), b = F(T(k + s.beats));
    segs.push({ ...s, k0: k, file: f, len, f0: a, f1: b, at: a / FPS, end: b / FPS, frames: b - a, speed: s.speed ?? 1 });
    k += s.beats;
  }
  segs.forEach((s, i) => { s.whipIn = Boolean(s.whip && i > 0); s.whipOut = Boolean(segs[i + 1]?.whip); s.head = s.whipIn ? HALF : 0; s.tail = s.whipOut ? HALF : 0; });
  for (const s of segs) {
    const need = ((s.frames + s.head + s.tail) / FPS) * s.speed;
    // from 'end': the last stretch of the clip (a reversed shot plays its end first).
    let from = s.from === 'end' ? s.len - 0.06 - need : (s.from ?? 0) - (s.head / FPS) * s.speed;
    if (from + need > s.len - 0.04) from = s.len - 0.04 - need;
    s.need = need;
    s.src = Math.max(0, from);
  }
  const total = segs.at(-1).end;
  const texts = (recipe.texts ?? []).map((t) => ({ ...t, a: F(T(t.at)) / FPS, b: Math.min(total, F(T(t.at + t.beats)) / FPS) }));
  const punches = segs.flatMap((s) => [].concat(s.punch ?? []).map((p) => ({ s, t: F(T(s.k0 + p)) / FPS }))).filter((p) => p.t < p.s.end - 0.05);

  // The sound design.
  const L = { music: 0, whoosh: -15, whip: -10, pop: -13, hit: -17, shimmer: -8, riser: -15, sting: -11, ...(recipe.levels ?? {}) };
  let events = Array.isArray(recipe.sfx) ? recipe.sfx : [];
  if (recipe.sfx === 'auto' || !recipe.sfx) {
    events = [];
    segs.forEach((s, i) => {
      if (i) {
        if (s.whipIn) events.push({ id: 'whoosh_fast/crisp', at: s.at, align: 'peak', gain: L.whip });
        else events.push({ id: i % 2 ? 'swish/soft' : 'swish/bright', at: s.at, align: 'peak', gain: L.whoosh });
      }
      const cueAt = s.cue ? s.at + (s.cue.at - s.src) / s.speed : null;
      if (s.riser) events.push({ id: 'pro_riser/air_gate', at: cueAt ?? s.at, align: 'end', gain: L.riser });
      if (s.cue && cueAt < s.end) events.push({ id: s.cue.sound === 'shimmer' ? 'pro_shimmer/m1' : s.cue.sound, at: cueAt, align: 'peak', gain: L.shimmer });
    });
    for (const p of punches) events.push({ id: 'cut_hit/air', at: p.t, align: 'peak', gain: L.hit });
    for (const t of texts) {
      if (t.style === 'cta') events.push({ id: 'logo_sting/soft_bloom', at: t.a, align: 'peak', gain: L.sting });
      else if (t.style !== 'tag') events.push({ id: 'pro_pop_in/airy', at: t.a, align: 'peak', gain: L.pop });
    }
  }
  const sounds = [];
  for (const e of events) {
    const s = await sound(e.id, e);
    const start = e.align === 'end' ? e.at - s.dur : e.align === 'start' ? e.at : e.at - s.peak;
    if (start + s.dur < 0 || start > total) continue;
    sounds.push({ ...e, file: s.file, start: Math.max(0, start), trim: Math.max(0, -start) });
  }

  const dir = path.join(REELS, slug), work = path.join(dir, '.work');
  fs.mkdirSync(work, { recursive: true });
  const cards = [];
  for (const t of texts) cards.push({ ...(await card(t.text, t.style, work)), ...t });

  // Inputs: shots, then cards, then the track, then the sounds.
  const args = ['-y', '-v', 'error'];
  // A reversed shot reads only what it needs: reversing holds every frame in memory.
  segs.forEach((s) => args.push('-ss', s.src.toFixed(3), ...(s.reverse ? ['-t', (s.need + 0.12).toFixed(3)] : []), '-i', s.file));
  cards.forEach((c) => args.push('-loop', '1', '-framerate', String(FPS), '-t', total.toFixed(3), '-i', c.file));
  const mi = segs.length + cards.length;
  args.push('-ss', recipe.music.start.toFixed(3), '-t', (total + 0.5).toFixed(3), '-i', musicFile);
  sounds.forEach((s) => args.push('-i', s.file));

  const fit = 'scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos:out_range=tv,crop=1080:1920,setsar=1';
  const g = [];
  segs.forEach((s, i) => {
    const n = s.frames + s.head + s.tail;
    const slow = s.speed < 0.85 ? `minterpolate=fps=${Math.round(FPS / s.speed)}:mi_mode=mci:mc_mode=aobmc:vsbmc=1,` : '';
    const back = s.reverse ? 'reverse,setpts=PTS-STARTPTS,' : '';
    g.push(`[${i}:v]${back}${slow}setpts=(PTS-STARTPTS)/${s.speed},fps=${FPS},${fit},trim=end_frame=${n},setpts=PTS-STARTPTS,format=yuv420p,settb=1/${FPS}[v${i}]`);
  });
  // Hard cuts join; a whip pan slides one shot out and the next in, with the blur added below.
  let cur = 'v0';
  segs.forEach((s, i) => {
    if (!i) return;
    if (s.whipIn) {
      const dirn = s.whip === 'up' ? 'slideup' : s.whip === 'down' ? 'slidedown' : s.whip === 'right' ? 'slideright' : 'slideleft';
      g.push(`[${cur}][v${i}]xfade=transition=${dirn}:duration=${(WHIP / FPS).toFixed(4)}:offset=${((s.f0 - HALF) / FPS).toFixed(4)},settb=1/${FPS}[j${i}]`);
    } else g.push(`[${cur}][v${i}]concat=n=2:v=1:a=0,settb=1/${FPS}[j${i}]`);
    cur = `j${i}`;
  });
  // The camera: a slow push in each shot, punch-ins on their beats, handheld shake.
  const num = (v) => v.toFixed(3);
  const z = ['1.035'];
  for (const s of segs) {
    const push = s.push ?? 0.04;
    if (push) z.push(`between(it,${num(s.at)},${num(s.end - 0.001)})*${push}*(it-${num(s.at)})/${num(s.end - s.at)}`);
  }
  for (const p of punches) z.push(`between(it,${num(p.t)},${num(p.s.end - 0.001)})*${p.s.punchBy ?? 0.12}*min(1,(it-${num(p.t)})/0.07)`);
  const sx = segs.filter((s) => s.shake).map((s) => `between(it,${num(s.at)},${num(s.end)})*${s.shake}*(sin(it*11.3)+0.5*sin(it*23.7))`);
  const sy = segs.filter((s) => s.shake).map((s) => `between(it,${num(s.at)},${num(s.end)})*${s.shake}*(cos(it*9.1)+0.5*sin(it*19.3))`);
  const x = `iw/2-(iw/zoom/2)${sx.length ? `+${sx.join('+')}` : ''}`, y = `ih/2-(ih/zoom/2)${sy.length ? `+${sy.join('+')}` : ''}`;
  g.push(`[${cur}]zoompan=z='${z.join('+')}':x='${x}':y='${y}':d=1:s=1080x1920:fps=${FPS},setsar=1[cam]`);
  const whips = segs.filter((s) => s.whipIn);
  let base = 'cam';
  if (whips.length) {
    // Blur only while the frame slides: light on its first and last frame, strong in the middle.
    const win = (a, b) => whips.map((s) => `between(t,${num((s.f0 + a - 0.5) / FPS)},${num((s.f0 + b + 0.5) / FPS)})`).join('+');
    const vertical = whips.every((s) => s.whip === 'up' || s.whip === 'down'), angle = vertical ? 90 : 0;
    g.push(`[cam]dblur=angle=${angle}:radius=24:enable='${win(-HALF, HALF - 1)}',dblur=angle=${angle}:radius=40:enable='${win(-HALF + 1, HALF - 2)}'[blur]`);
    base = 'blur';
  }
  g.push(`[${base}]format=yuv420p[base0]`);
  cards.forEach((c, j) => {
    const i = segs.length + j, a = c.a.toFixed(3), b = c.b.toFixed(3), yy = Math.round(1920 * c.y);
    g.push(`[${i}:v]format=rgba,fade=t=in:st=${a}:d=0.14:alpha=1,fade=t=out:st=${Math.max(c.a, c.b - 0.12).toFixed(3)}:d=0.12:alpha=1[c${j}]`);
    g.push(`[base${j}][c${j}]overlay=x=(W-w)/2:y='${yy}+26*max(0,1-(t-${a})/0.18)':enable='between(t,${a},${b})'[base${j + 1}]`);
  });
  const vout = `base${cards.length}`;
  g.push(`[${mi}:a]aformat=sample_rates=48000:channel_layouts=stereo,afade=t=in:d=0.03,afade=t=out:st=${Math.max(0, total - 0.8).toFixed(3)}:d=0.8,volume=${recipe.music.mute ? '0' : `${L.music}dB`}[m]`);
  sounds.forEach((s, j) => {
    const ms = Math.round(s.start * 1000);
    g.push(`[${mi + 1 + j}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=start=${s.trim.toFixed(3)},asetpts=PTS-STARTPTS,adelay=${ms}|${ms},volume=${s.gain ?? -12}dB[s${j}]`);
  });
  g.push(`[m]${sounds.map((_, j) => `[s${j}]`).join('')}amix=inputs=${sounds.length + 1}:normalize=0:dropout_transition=0,atrim=end=${total.toFixed(3)},loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]`);

  const out = path.resolve(file ?? path.join(dir, `${recipe.name ?? 'edit'}.mp4`));
  args.push('-filter_complex', g.join(';'), '-map', `[${vout}]`, '-map', '[aout]', '-t', total.toFixed(3), '-r', String(FPS),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out);
  await run(bin(), args, { cwd: work });
  await run(bin(), ['-y', '-v', 'error', '-ss', String(Math.min(total / 2, 1)), '-i', out, '-frames:v', '1', '-q:v', '3', out.replace(/\.mp4$/, '.jpg')]);

  // The recipe as made, and the caption's music credit.
  let credit = '';
  try { credit = JSON.parse(fs.readFileSync(`${musicFile}.licence.json`, 'utf8')).credit; } catch { /* own track */ }
  const made = { ...recipe, made: { seconds: +total.toFixed(3), bpm: grid.bpm, cuts: segs.map((s) => +s.at.toFixed(3)), whips: whips.map((s) => +s.at.toFixed(3)), punches: punches.map((p) => +p.t.toFixed(3)), sounds: sounds.map((s) => ({ id: s.id, at: +s.start.toFixed(3) })), credit } };
  fs.writeFileSync(out.replace(/\.mp4$/, '.json'), JSON.stringify(made, null, 1));
  return { file: out, seconds: +total.toFixed(2), bpm: grid.bpm, cuts: segs.length, sounds: sounds.length, credit };
}

/* ------------------------------ moving inserts from photos ------------------------------ */

// Camera moves through a photo made 3D (lib/reels/scene3d.mjs, depth only is enough): short inserts between real
// clips, never a whole reel. pos is the camera's offset in the scene, look where it aims ([u, v] of the photo).
export const MOVES = {
  push: (look) => ({ from: { pos: [0, 0, -0.06], look, zoom: 1.0 }, to: { pos: [0, 0, 0.07], look, zoom: 1.12 }, ease: 'inOut' }),
  slide: (look) => ({ from: { pos: [-0.06, 0, 0], look, zoom: 1.08 }, to: { pos: [0.06, 0, 0.01], look, zoom: 1.1 }, ease: 'inOut' }),
  rise: (look) => ({ from: { pos: [0, -0.05, -0.02], look, zoom: 1.04 }, to: { pos: [0, 0.04, 0.04], look, zoom: 1.12 }, ease: 'out' }),
  orbit: (look) => ({ from: { pos: [-0.07, 0.01, 0.02], look, zoom: 1.06 }, to: { pos: [0.07, -0.01, 0.03], look, zoom: 1.1 }, ease: 'inOut' }),
};

/**
 * Renders a camera move through a prepared photo scene into the clips folder, so recipes can use it like a clip:
 * { slug, scene, look: [u, v], move: 'push'|'slide'|'rise'|'orbit', seconds } → { file, seconds }
 */
export async function insert({ slug, scene, look = [0.5, 0.5], move = 'push', seconds = 2.8, name }) {
  const { render } = await import('./render.mjs');
  const bpm = 120, beats = Math.max(1, Math.round((seconds * bpm) / 60));
  const recipe = {
    v: 2, id: `${scene}.${move}`, kind: 'photo', style: 'insert', size: [1080, 1920], fps: 30, bpm, blur: 0.5,
    products: [], photo: scene, music: { source: 'none' }, grade: 'clean', beatfx: [],
    shots: [{ beats, take: move, layers: [{ type: 'scene3d', scene, cam: (MOVES[move] ?? MOVES.push)(look), focus: 'middle', aperture: 0, items: [] }] }],
  };
  const file = path.join(CLIPS, slug, `${name ?? `still-${scene.replace(/^aster-/, '')}-${move}`}.mp4`);
  const r = await render(recipe, { file });
  return { file: r.file, seconds: r.seconds };
}
