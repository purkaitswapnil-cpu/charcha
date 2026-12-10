// A phone photo made ready for 3D: how far away every point is (Depth Anything V2 Small, Apache-2.0, on this laptop),
// the main subject as its own layer (the cut-out model), the background filled in behind it (so a moving camera never
// finds a hole), and spots where a product can be put: on top of the subject, in front of it, beside it.
// data/reels/photos/<name>.jpg → data/reels/scenes/<name>/ { image.jpg, depth.png, fg.png, bg.jpg, bgdepth.png, info.json }
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DATA, ROOT, borrow } from '../paths.mjs';
import * as cutModel from '../mask.mjs';

export const PHOTOS = path.join(DATA, 'reels', 'photos');
export const SCENES = path.join(DATA, 'reels', 'scenes');
export const DEPTH_MODEL = path.join(DATA, 'models', 'depth', 'depth-anything-v2-small.onnx');
export const VERSION = 3;
// Photos stay sharp up to 4096 px: the close-up takes zoom up to 3×.
const MAX = 4096;
const nameOf = (file) => path.basename(file).replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '-').toLowerCase();

/** Photos waiting in data/reels/photos, and whether each is ready. */
export function photos() {
  if (!fs.existsSync(PHOTOS)) return [];
  return fs.readdirSync(PHOTOS).filter((f) => /\.(jpe?g|png|webp|heic)$/i.test(f)).map((f) => {
    const file = path.join(PHOTOS, f), name = nameOf(f);
    return { file, name, ready: Boolean(info(name)) };
  });
}

/** A scene's facts, if it has been made from the photo as it is now. */
export function info(name) {
  try {
    const i = JSON.parse(fs.readFileSync(path.join(SCENES, name, 'info.json'), 'utf8'));
    return i.v === VERSION ? i : null;
  } catch { return null; }
}

/* ------------------------------ depth ------------------------------ */

let session = null;
async function depthOf(sharp, img, W, H) {
  const ort = createRequire(path.join(ROOT, 'package.json'))('onnxruntime-node');
  session ??= await ort.InferenceSession.create(DEPTH_MODEL, { executionProviders: ['cpu'], logSeverityLevel: 3 });
  // The short side to 518, both sides a multiple of 14 (what the model was trained on).
  const k = 518 / Math.min(W, H), w = Math.round((W * k) / 14) * 14, h = Math.round((H * k) / 14) * 14;
  const px = await sharp(img).resize(w, h, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225], x = new Float32Array(3 * w * h);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) x[c * w * h + i] = (px[i * 3 + c] / 255 - MEAN[c]) / STD[c];
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, h, w]) });
  const t = out[session.outputNames[0]], [oh, ow] = t.dims.slice(-2), d = t.data;
  let lo = Infinity, hi = -Infinity;
  for (const v of d) { if (v < lo) lo = v; if (v > hi) hi = v; }
  // Near = 1, far = 0 (the model gives relative nearness).
  const n = new Float32Array(ow * oh);
  for (let i = 0; i < n.length; i++) n[i] = (d[i] - lo) / Math.max(1e-6, hi - lo);
  return { n, w: ow, h: oh };
}

/* ------------------------------ small picture tools ------------------------------ */

/** Bilinear resize of one channel. */
function resize1(src, sw, sh, dw, dh) {
  const out = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const fy = Math.min(sh - 1, Math.max(0, ((y + 0.5) * sh) / dh - 0.5)), y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < dw; x++) {
      const fx = Math.min(sw - 1, Math.max(0, ((x + 0.5) * sw) / dw - 0.5)), x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      out[y * dw + x] = (src[y0 * sw + x0] * (1 - tx) + src[y0 * sw + x1] * tx) * (1 - ty) + (src[y1 * sw + x0] * (1 - tx) + src[y1 * sw + x1] * tx) * ty;
    }
  }
  return out;
}

/**
 * Fills where `known` is 0 from what is around it (push-pull: averaged down to coarse levels, then back up).
 * vals: channels × (w·h) Float32Arrays. Returns new arrays.
 */
export function fill(vals, known, w, h) {
  const levels = [{ v: vals.map((a) => a.map((x, i) => x * known[i])), k: Float32Array.from(known), w, h }];
  while (levels[levels.length - 1].w > 2 && levels[levels.length - 1].h > 2) {
    const L = levels[levels.length - 1], nw = Math.ceil(L.w / 2), nh = Math.ceil(L.h / 2);
    const v = L.v.map(() => new Float32Array(nw * nh)), k = new Float32Array(nw * nh);
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
      const i = y * L.w + x, o = (y >> 1) * nw + (x >> 1);
      k[o] += L.k[i];
      for (let c = 0; c < v.length; c++) v[c][o] += L.v[c][i];
    }
    levels.push({ v, k, w: nw, h: nh });
  }
  // Normalise every level to plain values with a weight 0–1.
  for (const L of levels) for (let i = 0; i < L.k.length; i++) { const s = L.k[i]; for (const a of L.v) a[i] = s > 1e-6 ? a[i] / s : 0; L.k[i] = Math.min(1, s); }
  for (let l = levels.length - 2; l >= 0; l--) {
    const L = levels[l], C = levels[l + 1];
    for (let c = 0; c < L.v.length; c++) {
      const up = resize1(C.v[c], C.w, C.h, L.w, L.h);
      for (let i = 0; i < up.length; i++) L.v[c][i] = L.v[c][i] * L.k[i] + up[i] * (1 - L.k[i]);
    }
    const kup = resize1(C.k, C.w, C.h, L.w, L.h);
    for (let i = 0; i < L.k.length; i++) L.k[i] = Math.max(L.k[i], kup[i]);
  }
  return levels[0].v;
}

/** Grows a 0–1 mask by r pixels (separable max). */
function grow(m, w, h, r) {
  const a = new Float32Array(w * h), b = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) s = Math.max(s, m[y * w + k]); a[y * w + x] = s; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) s = Math.max(s, a[k * w + x]); b[y * w + x] = s; }
  return b;
}

/** Depth for the graphics chip: 16-bit numbers, little-endian, row by row, at most 1024 across. Returns { buf, w, h }. */
function depthBin(d, W, H) {
  const k = Math.min(1, 1024 / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k);
  const s = k < 1 ? resize1(d, W, H, w, h) : d, buf = Buffer.alloc(w * h * 2);
  for (let i = 0; i < w * h; i++) buf.writeUInt16LE(Math.round(Math.min(1, Math.max(0, s[i])) * 65535), i * 2);
  return { buf, w, h };
}
/** A picture of the depth, to look at. */
async function depthJpg(sharp, d, W, H) {
  const b = Buffer.alloc(W * H);
  for (let i = 0; i < W * H; i++) b[i] = Math.round(Math.min(1, Math.max(0, d[i])) * 255);
  return sharp(b, { raw: { width: W, height: H, channels: 1 } }).resize(512, 512, { fit: 'inside' }).jpeg({ quality: 80 }).toBuffer();
}

/* ------------------------------ the scene ------------------------------ */

/** Makes a photo ready for 3D. Returns its info. About 20–60 s on this laptop. */
export async function prepare(file, { name = nameOf(file), force = false, cutout = true } = {}) {
  const sharp = borrow('sharp');
  if (!sharp) throw new Error('sharp wasn’t found');
  if (!fs.existsSync(DEPTH_MODEL)) throw new Error(`The depth model isn’t at ${DEPTH_MODEL}`);
  if (!force && info(name)) return info(name);
  const t0 = Date.now(), dir = path.join(SCENES, name);
  fs.mkdirSync(dir, { recursive: true });
  // Upright and no bigger than 2048.
  const img = await sharp(fs.readFileSync(file)).rotate().resize(MAX, MAX, { fit: 'inside', withoutEnlargement: true }).removeAlpha().jpeg({ quality: 92 }).toBuffer();
  const { width: W, height: H } = await sharp(img).metadata();
  fs.writeFileSync(path.join(dir, 'image.jpg'), img);
  const rgb = await sharp(img).raw().toBuffer();

  // How near each point is.
  const dm = await depthOf(sharp, img, W, H);
  const near = resize1(dm.n, dm.w, dm.h, W, H);

  // The subject.
  const sq = await sharp(img).resize(1024, 1024, { fit: 'fill' }).raw().toBuffer();
  // cutout: false skips the subject (depth only): for product photos, or when memory is short.
  const m1024 = cutout ? await cutModel.mask(sq) : null;
  let subject = new Float32Array(W * H);
  if (m1024) {
    // Only the biggest thing the model found is the subject (a lamp at the edge stays part of the background).
    const S = 256, small = new Uint8Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) small[y * S + x] = m1024[Math.floor((y * 1024) / S) * 1024 + Math.floor((x * 1024) / S)] > 128 ? 1 : 0;
    const label = new Int32Array(S * S), sizes = [0];
    for (let i = 0; i < S * S; i++) {
      if (!small[i] || label[i]) continue;
      const id = sizes.length, stack = [i];
      let n = 0;
      label[i] = id;
      while (stack.length) {
        const j = stack.pop(), x = j % S, y = (j - x) / S;
        n++;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, q = Y * S + X; if (X >= 0 && Y >= 0 && X < S && Y < S && small[q] && !label[q]) { label[q] = id; stack.push(q); } }
      }
      sizes.push(n);
    }
    let big = 0;
    for (let k = 1; k < sizes.length; k++) if (!big || sizes[k] > sizes[big]) big = k;
    const keep = new Float32Array(S * S);
    for (let i = 0; i < S * S; i++) keep[i] = label[i] === big ? 1 : 0;
    const near1 = resize1(keep, S, S, W, H), m = resize1(Float32Array.from(m1024, (v) => v / 255), 1024, 1024, W, H);
    for (let i = 0; i < W * H; i++) subject[i] = m[i] * Math.min(1, near1[i] * 3);
  }
  let area = 0, sx = 0, sy = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = subject[y * W + x];
    if (v > 0.5) { area++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const has = area > W * H * 0.01 && area < W * H * 0.85;

  // The background filled in behind the subject, and its depth smoothed through where the subject was.
  const hole = has ? grow(subject.map((v) => (v > 0.3 ? 1 : 0)), W, H, Math.round(Math.max(W, H) * 0.012)) : new Float32Array(W * H);
  const known = hole.map((v) => 1 - v);
  const chans = [0, 1, 2].map((c) => { const a = new Float32Array(W * H); for (let i = 0; i < W * H; i++) a[i] = rgb[i * 3 + c]; return a; });
  const [r2, g2, b2] = has ? fill(chans, known, W, H) : chans;
  const bgBuf = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) { bgBuf[i * 3] = r2[i]; bgBuf[i * 3 + 1] = g2[i]; bgBuf[i * 3 + 2] = b2[i]; }
  fs.writeFileSync(path.join(dir, 'bg.jpg'), await sharp(bgBuf, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 88 }).toBuffer());
  const [filled] = has ? fill([near], known, W, H) : [near];
  // Behind the subject the background is never nearer than the subject itself, so it can't hide it.
  const bgNear = filled.map((v, i) => (hole[i] > 0 ? Math.min(v, near[i] - 0.03) : v));
  const dA = depthBin(near, W, H), dB = depthBin(bgNear, W, H);
  fs.writeFileSync(path.join(dir, 'depth.bin'), dA.buf);
  fs.writeFileSync(path.join(dir, 'bgdepth.bin'), dB.buf);
  fs.writeFileSync(path.join(dir, 'depth.jpg'), await depthJpg(sharp, near, W, H));
  const fg = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) { fg[i * 4] = rgb[i * 3]; fg[i * 4 + 1] = rgb[i * 3 + 1]; fg[i * 4 + 2] = rgb[i * 3 + 2]; fg[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, (subject[i] - 0.15) / 0.7)) * 255); }
  fs.writeFileSync(path.join(dir, 'fg.png'), await sharp(fg, { raw: { width: W, height: H, channels: 4 } }).png({ compressionLevel: 6 }).toBuffer());

  // Spots for products: on top of the subject, in its middle, in front of it, beside it on the ground.
  const at = (x, y) => near[Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x)))];
  const light = (x, y, r = Math.round(Math.max(W, H) * 0.05)) => {
    let s = [0, 0, 0], n = 0;
    for (let yy = Math.max(0, y - r); yy < Math.min(H, y + r); yy += 4) for (let xx = Math.max(0, x - r); xx < Math.min(W, x + r); xx += 4) { const i = (Math.round(yy) * W + Math.round(xx)) * 3; s[0] += rgb[i]; s[1] += rgb[i + 1]; s[2] += rgb[i + 2]; n++; }
    return s.map((v) => Math.round(v / Math.max(1, n)));
  };
  const spots = [];
  const add = (name2, x, y) => { x = Math.min(W - 1, Math.max(0, x)); y = Math.min(H - 1, Math.max(0, y)); spots.push({ name: name2, x: +(x / W).toFixed(4), y: +(y / H).toFixed(4), near: +at(x, y).toFixed(4), light: light(Math.round(x), Math.round(y)) }); };
  if (has) {
    const cx = sx / area, cy = sy / area, bw = x1 - x0, bh = y1 - y0;
    const on = (x, y) => subject[Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x)))] > 0.5;
    // At column x: where the subject starts and ends, looking down. Spots go well inside it, never on its edge,
    // where the depth jumps to whatever is behind.
    const span = (x) => { let a = null, z = null; for (let y = y0; y <= y1; y++) if (on(x, y)) { a ??= y; z = y; } return a === null ? null : [a, z]; };
    for (const [k, fx] of [['top', 0.5], ['top-left', 0.3], ['top-right', 0.7]]) {
      const x = x0 + bw * fx, s = span(x);
      if (s && s[1] - s[0] > bh * 0.15) add(k, x, s[0] + (s[1] - s[0]) * 0.32);
    }
    const mid = span(cx);
    add('middle', cx, mid ? (mid[0] + mid[1]) / 2 : cy);
    if (mid && mid[1] - mid[0] > bh * 0.2) add('front', cx, mid[1] - (mid[1] - mid[0]) * 0.18);
    // Beside it, on whatever it lies on: the row near its bottom, just outside it on each side.
    const row = y1 - bh * 0.08;
    let l = null, r = null;
    for (let x = Math.round(cx); x >= 0; x--) if (!on(x, row)) { l = x; break; }
    for (let x = Math.round(cx); x < W; x++) if (!on(x, row)) { r = x; break; }
    if (l !== null && l > W * 0.08) add('beside-left', l - W * 0.06, row);
    if (r !== null && r < W * 0.92) add('beside-right', r + W * 0.06, row);
    add('ground', cx, Math.min(H * 0.96, y1 + H * 0.02));
  } else {
    add('middle', W / 2, H / 2);
    add('low', W / 2, H * 0.7);
  }
  let avg = [0, 0, 0];
  for (let i = 0; i < W * H; i += 7) for (let c = 0; c < 3; c++) avg[c] += rgb[i * 3 + c];
  avg = avg.map((v) => Math.round(v / Math.ceil((W * H) / 7)));
  const out = {
    v: VERSION, name, from: path.basename(file), w: W, h: H, depth: [dA.w, dA.h], subject: has ? { box: [x0 / W, y0 / H, x1 / W, y1 / H].map((v) => +v.toFixed(4)), centre: [+(sx / area / W).toFixed(4), +(sy / area / H).toFixed(4)], near: +at(sx / area, sy / area).toFixed(4), area: +(area / (W * H)).toFixed(4) } : null,
    spots, light: avg, ms: Date.now() - t0,
  };
  fs.writeFileSync(path.join(dir, 'info.json'), JSON.stringify(out, null, 1));
  return out;
}

export async function close() { await session?.release?.(); session = null; cutModel.close(); }
