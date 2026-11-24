// Takes the background off a photo of a product. The model (lib/mask.mjs) says which part is the product; the rest is
// done here on the photo's own pixels: the edge is set where the colours change, the links of a chain are opened up, the
// old background's colour is taken out of the rim, and on a plain sheet the piece's real shadow is kept.
import { sheet } from './sheet.mjs';

export const VERSION = 1;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/* ------------------------------ small tools on pictures of one number a pixel ------------------------------ */

/** A box blur, three times over: near enough a soft round one. */
export function blur(src, w, h, r, times = 2) {
  let a = src;
  r = Math.max(1, Math.round(r));
  const k = 1 / (2 * r + 1);
  for (let n = 0; n < times; n++) {
    const mid = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[o + clamp(x, 0, w - 1)];
      for (let x = 0; x < w; x++) {
        mid[o + x] = s * k;
        s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
      }
    }
    const sums = new Float32Array(w);
    for (let y = -r; y <= r; y++) { const o = clamp(y, 0, h - 1) * w; for (let x = 0; x < w; x++) sums[x] += mid[o + x]; }
    for (let y = 0; y < h; y++) {
      const o = y * w, add = Math.min(h - 1, y + r + 1) * w, off = Math.max(0, y - r) * w;
      for (let x = 0; x < w; x++) { out[o + x] = sums[x] * k; sums[x] += mid[add + x] - mid[off + x]; }
    }
    a = out;
  }
  return a;
}
/** The least (or most) within r pixels, across and down. */
function extreme(src, w, h, r, most) {
  r = Math.max(1, Math.round(r));
  const pick = most ? Math.max : Math.min, mid = new Float32Array(w * h), out = new Float32Array(w * h);
  // In steps of one, r times over, would be slow: the running best of blocks (van Herk) is not.
  const line = (get, set, n) => {
    const k = 2 * r + 1, f = new Float32Array(n + 2 * r), b = new Float32Array(n + 2 * r), v = (i) => get(clamp(i - r, 0, n - 1)), m = n + 2 * r;
    for (let i = 0; i < m; i++) f[i] = i % k === 0 ? v(i) : pick(f[i - 1], v(i));
    for (let i = m - 1; i >= 0; i--) b[i] = i === m - 1 || (i + 1) % k === 0 ? v(i) : pick(b[i + 1], v(i));
    for (let i = 0; i < n; i++) set(i, pick(b[i], f[i + k - 1]));
  };
  for (let y = 0; y < h; y++) line((x) => src[y * w + x], (x, q) => { mid[y * w + x] = q; }, w);
  for (let x = 0; x < w; x++) line((y) => mid[y * w + x], (y, q) => { out[y * w + x] = q; }, h);
  return out;
}
/** Separate patches of `on` pixels. Returns { of: which patch each pixel is in (0: none), sizes }. */
function patches(on, w, h) {
  const of = new Int32Array(w * h), sizes = [0], stack = [];
  for (let i = 0; i < w * h; i++) {
    if (!on[i] || of[i]) continue;
    const id = sizes.length;
    let n = 0;
    of[i] = id;
    stack.push(i);
    while (stack.length) {
      const j = stack.pop(), x = j % w, y = (j - x) / w;
      n++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy, q = Y * w + X;
        if (X >= 0 && Y >= 0 && X < w && Y < h && on[q] && !of[q]) { of[q] = id; stack.push(q); }
      }
    }
    sizes.push(n);
  }
  return { of, sizes };
}

/**
 * Which of the patches the model saw are the product: the biggest, others of any size beside it (the second earring, the
 * nuts), and bits of a chain near one that is kept. Crumbs, marble veins and specks are not. Returns a flag a patch.
 */
export function partsOf(A, on, w, h) {
  const n = A.sizes.length, keep = new Uint8Array(n);
  if (n < 2) return keep;
  const rim = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const id = A.of[y * w + x]; if (id && (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !on[y * w + x - 1] || !on[y * w + x + 1] || !on[(y - 1) * w + x] || !on[(y + 1) * w + x])) rim[id]++; }
  let big = 1;
  for (let i = 2; i < n; i++) if (A.sizes[i] > A.sizes[big]) big = i;
  const size = Math.max(w, h), width = (i) => (2 * A.sizes[i]) / Math.max(1, rim[i]), thin = width(big) < size * 0.014;
  for (let i = 1; i < n; i++) if (A.sizes[i] >= A.sizes[big] * (thin ? 0.005 : 0.055) || (A.sizes[i] >= A.sizes[big] * 0.015 && width(i) > width(big) * 0.3)) keep[i] = 1;
  // Whatever is next to something kept, and then next to that.
  const least = Math.max(4, A.sizes[big] * 0.0006);
  for (let turn = 0; turn < 8; turn++) {
    const m = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) m[i] = keep[A.of[i]] ? 1 : 0;
    const near = extreme(m, w, h, Math.max(2, size * 0.014), true);
    let more = false;
    for (let i = 0; i < w * h; i++) { const id = A.of[i]; if (id && !keep[id] && near[i] && A.sizes[id] >= least) { keep[id] = 1; more = true; } }
    if (!more) break;
  }
  return keep;
}

/* ------------------------------ the edge ------------------------------ */

/**
 * px: RGB bytes, w × h. mask: 0–1, the same size. Returns { alpha, rgb }: how much of each pixel is the product, and its
 * own colour with the old background's taken out.
 */
export function refine(px, w, h, mask) {
  const n = w * h, size = Math.max(w, h), I = [0, 1, 2].map((c) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = px[i * 3 + c] / 255; return a; });
  // Specks the model saw that are not part of it, and pinholes inside it.
  const k = Math.max(1, Math.round(size / 900)), sw = Math.floor(w / k), sh = Math.floor(h / k), on = new Uint8Array(sw * sh), off = new Uint8Array(sw * sh);
  let area = 0;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const v = mask[y * k * w + x * k] > 0.35; on[y * sw + x] = v ? 1 : 0; off[y * sw + x] = v ? 0 : 1; if (v) area++; }
  const A = patches(on, sw, sh), Z = patches(off, sw, sh), m = Float32Array.from(mask);
  const keep = partsOf(A, on, sw, sh), pin = Math.max(3, area * 0.0004);
  const held = new Float32Array(sw * sh);
  for (let i = 0; i < sw * sh; i++) held[i] = keep[A.of[i]] ? 1 : 0;
  const round = extreme(held, sw, sh, Math.max(2, (size * 0.006) / k), true);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const q = Math.min(sh - 1, Math.floor(y / k)) * sw + Math.min(sw - 1, Math.floor(x / k));
    if (!round[q]) m[y * w + x] = 0;
    else if (Z.of[q] && Z.sizes[Z.of[q]] < pin) m[y * w + x] = Math.max(m[y * w + x], 1);
  }
  // Thick parts and thin ones: a chain, a wire, a hook.
  const r = Math.max(3, Math.round(size * 0.007));
  const hard = m.map((v) => (v > 0.5 ? 1 : 0));
  const thick = extreme(extreme(hard, w, h, r, false), w, h, r + 2, true);
  // The colours on each side of the edge.
  const near = Math.max(3, Math.round(size * 0.009));
  const out = extreme(hard, w, h, Math.max(2, Math.round(size * 0.004)), true), inn = extreme(hard, w, h, 2, false);
  const fw = new Float32Array(n), bw = new Float32Array(n);
  for (let i = 0; i < n; i++) { bw[i] = 1 - out[i]; fw[i] = inn[i] + 0.02 * hard[i]; }
  const mean = (weight, rad) => {
    const d = blur(weight, w, h, rad), tmp = new Float32Array(n);
    return I.map((a) => { for (let i = 0; i < n; i++) tmp[i] = a[i] * weight[i]; const s = blur(tmp, w, h, rad); for (let i = 0; i < n; i++) s[i] = d[i] > 1e-4 ? s[i] / d[i] : a[i]; return s; });
  };
  const bg = mean(bw, near * 2.2), fg = mean(fw, near);
  // How plain the old background is round here: a busy one can't be told by its colour.
  const dev = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let c = 0; c < 3; c++) s += (I[c][i] - bg[c][i]) ** 2; dev[i] = s * bw[i]; }
  const dw = blur(bw, w, h, near * 2.2), busy = blur(dev, w, h, near * 2.2);
  const soft = blur(m, w, h, Math.max(1, size * 0.0012), 1);
  const alpha = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a0 = m[i];
    if (out[i] < 0.5) { alpha[i] = 0; continue; }
    const edge = soft[i] > 0.04 && soft[i] < 0.96, thin = hard[i] && !thick[i];
    if (!edge && !thin) { alpha[i] = a0; continue; }
    let dot = 0, len = 0;
    for (let c = 0; c < 3; c++) { const f = fg[c][i] - bg[c][i]; dot += (I[c][i] - bg[c][i]) * f; len += f * f; }
    const noise = Math.sqrt(dw[i] > 1e-4 ? busy[i] / dw[i] : 1), far = Math.sqrt(len);
    // The colour decides only where the two sides really differ, and by more than the background varies.
    const sure = smooth(0.1, 0.24, far) * smooth(1.6, 3.6, far / Math.max(0.012, noise));
    let dist = 0;
    for (let c = 0; c < 3; c++) dist += (I[c][i] - bg[c][i]) ** 2;
    // Anything clearly not the background counts as the product, whatever its colour (a highlight, a dark line).
    const ac = Math.max(clamp(dot / Math.max(1e-4, len)), smooth(0.35, 0.9, Math.sqrt(dist) / Math.max(0.02, far)));
    const by = sure * (thin ? 0.92 : 0.8);
    alpha[i] = a0 * (1 - by) + Math.min(ac, thin ? Math.max(a0, 0.5) : Math.max(a0, 0.35) + 0.15) * by;
  }
  for (let i = 0; i < n; i++) alpha[i] = smooth(0.08, 0.96, alpha[i]) * 0.5 + clamp((alpha[i] - 0.08) / 0.88) * 0.5;

  // The product's own colour at the rim (blur fusion, twice: wide, then near).
  let F = I;
  for (const rad of [size * 0.03, size * 0.004]) {
    const r1 = Math.max(2, rad), ba = blur(alpha, w, h, r1, 1);
    const inv = new Float32Array(n), t = new Float32Array(n);
    for (let i = 0; i < n; i++) inv[i] = 1 - alpha[i];
    const bi = blur(inv, w, h, r1, 1);
    F = F.map((f, c) => {
      for (let i = 0; i < n; i++) t[i] = f[i] * alpha[i];
      const fa = blur(t, w, h, r1, 1);
      for (let i = 0; i < n; i++) t[i] = I[c][i] * inv[i];
      const bb = blur(t, w, h, r1, 1), o = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const f0 = fa[i] / (ba[i] + 1e-5), b0 = bb[i] / (bi[i] + 1e-5);
        o[i] = alpha[i] > 0.985 ? I[c][i] : clamp(f0 + alpha[i] * (I[c][i] - alpha[i] * f0 - (1 - alpha[i]) * b0));
      }
      return o;
    });
  }
  const rgb = Buffer.alloc(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) rgb[i * 3 + c] = Math.round(F[c][i] * 255);
  return { alpha, rgb };
}

/* ------------------------------ its shadow ------------------------------ */

/** The shadow a piece really throws on its plain sheet. R: the photo with the sheet's light divided out, one number a pixel. */
export function shadowOf(R, alpha, w, h) {
  const n = w * h, size = Math.max(w, h), a = extreme(alpha, w, h, Math.max(2, size * 0.004), true);
  const free = new Float32Array(n), v = new Float32Array(n);
  for (let i = 0; i < n; i++) { free[i] = a[i] > 0.12 ? 0 : 1; v[i] = Math.min(1, R[i]) * free[i]; }
  const r = Math.max(2, size * 0.004), d = blur(free, w, h, r), s = blur(v, w, h, r), wideD = blur(free, w, h, r * 5), wide = blur(v, w, h, r * 5);
  // Only near the piece: further off it is the sheet's own unevenness, or something else lying there.
  const reach = blur(a, w, h, size * 0.07), out = new Float32Array(n);
  let most = 0, far = 0, rough = 0;
  // A woven or rough sheet would leave its own marks in the shadow.
  for (let i = 0; i < n; i++) if (reach[i] < 0.01 && d[i] > 0.9) { far++; rough += (s[i] / d[i] - wide[i] / wideD[i]) ** 2; }
  if (far > n * 0.02 && Math.sqrt(rough / far) > 0.005) return { s: out, most: 0 };
  for (let i = 0; i < n; i++) {
    const q = d[i] > 0.05 ? s[i] / d[i] : wideD[i] > 0.01 ? wide[i] / wideD[i] : 1;
    const x = (1 - q) * smooth(0.035, 0.1, 1 - q) * smooth(0.004, 0.06, reach[i]);
    out[i] = clamp(x, 0, 0.62);
    if (out[i] > most) most = out[i];
  }
  return { s: out, most };
}
/** A soft shadow for a piece whose own can't be told from its background. */
export function softShadow(alpha, w, h) {
  const size = Math.max(w, h), dx = Math.round(size * 0.008), dy = Math.round(size * 0.014), at = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) at[y * w + x] = y >= dy && x >= dx ? alpha[(y - dy) * w + x - dx] : 0;
  const a = blur(at, w, h, size * 0.007), b = blur(at, w, h, size * 0.022), s = new Float32Array(w * h);
  for (let i = 0; i < s.length; i++) s[i] = a[i] * 0.16 + b[i] * 0.16;
  return s;
}

/* ------------------------------ a photo, start to finish ------------------------------ */

const N = 1024;
const square = (sharp, file, box) => { let p = sharp(file); if (box) p = p.extract(box); return p.resize(N, N, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer(); };
/** Where a mask is on, 0–1. */
function bounds(mask, w, h, at = 90) {
  const cols = new Uint32Array(w), rows = new Uint32Array(h);
  let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x] > at) { cols[x]++; rows[y]++; n++; }
  const span = (a) => { let s = 0, t = a.length - 1; while (s < t && a[s] < 2) s++; while (t > s && a[t] < 2) t--; return [s / a.length, (t + 1) / a.length]; };
  if (n < 30) return null;
  const [x0, x1] = span(cols), [y0, y1] = span(rows);
  return { x0, y0, x1, y1, area: n / (w * h) };
}
/** How much of the photo's own edge the product runs over, 0–1: a lot means it is a scene, not a thing on a ground. */
function edges(mask, w, h) {
  let on = 0;
  for (let x = 0; x < w; x++) { if (mask[x] > 127) on++; if (mask[(h - 1) * w + x] > 127) on++; }
  for (let y = 0; y < h; y++) { if (mask[y * w] > 127) on++; if (mask[y * w + w - 1] > 127) on++; }
  return on / (2 * (w + h));
}

/**
 * Cuts the product out of a photo. ask: the model, or something that answers like it.
 * Returns { png (RGBA), shade (grey PNG: 255 none) or null, w, h, box, own (its real shadow?), sheet, sure } or { why }.
 * sure: is it plainly one thing on a ground? If not, the photo is better left whole unless the owner says otherwise.
 */
export async function cutPhoto(sharp, file, ask, { max = 1700 } = {}) {
  // Turned upright and kept at a workable size.
  const base = await sharp(file).rotate().resize({ width: 2600, height: 3400, fit: 'inside', withoutEnlargement: true }).toColourspace('srgb').png({ compressionLevel: 1 }).toBuffer();
  const meta = await sharp(base).metadata(), W = meta.width, H = meta.height;
  if (meta.hasAlpha) {
    const own = await ownAlpha(sharp, base, W, H, max);
    if (own) return own;
  }
  const flat = await sharp(base).removeAlpha().png({ compressionLevel: 1 }).toBuffer();
  const sq = await square(sharp, flat);
  let first = await ask(sq);
  if (!first) {
    // Without the model: only a piece on a plain sheet can be told from its ground.
    const plain = plainMask(sq);
    if (plain.why) return { why: plain.why };
    first = plain.mask;
  }
  const b = bounds(first, N, N);
  if (!b || b.area < 0.0006) return { why: 'empty' };
  const over = edges(first, N, N), doubt = first.reduce((s, v) => s + (v > 40 && v < 215 ? 1 : 0), 0) / Math.max(1, first.reduce((s, v) => s + (v >= 40 ? 1 : 0), 0));
  const sure = over < 0.14 && b.area < 0.8 && doubt < 0.45;
  // The piece and some room, at a good size: looked at again for a finer edge.
  const bw = (b.x1 - b.x0) * W, bh = (b.y1 - b.y0) * H, m = Math.max(bw, bh) * 0.14 + 8;
  const left = Math.floor(clamp(b.x0 * W - m, 0, W)), top = Math.floor(clamp(b.y0 * H - m, 0, H)), right = Math.ceil(clamp(b.x1 * W + m, 0, W)), bottom = Math.ceil(clamp(b.y1 * H + m * 1.2, 0, H));
  const crop = { left, top, width: right - left, height: bottom - top }, k = Math.min(1, max / Math.max(crop.width, crop.height)), w = Math.max(8, Math.round(crop.width * k)), h = Math.max(8, Math.round(crop.height * k));
  const grown = await sharp(first, { raw: { width: N, height: N, channels: 1 } }).resize(W, H, { fit: 'fill', kernel: 'cubic' }).toColourspace('b-w').raw().toBuffer();
  const fromFirst = await sharp(grown, { raw: { width: W, height: H, channels: 1 } }).extract(crop).resize(w, h, { fit: 'fill' }).toColourspace('b-w').raw().toBuffer();
  let grey = fromFirst;
  if (crop.width < W * 0.86 || crop.height < H * 0.86) {
    const again = await ask(await square(sharp, flat, crop)).catch(() => null);
    if (again) {
      const fine = await sharp(again, { raw: { width: N, height: N, channels: 1 } }).resize(w, h, { fit: 'fill', kernel: 'cubic' }).toColourspace('b-w').raw().toBuffer();
      let both = 0, either = 0;
      for (let i = 0; i < fine.length; i++) { const p = fine[i] > 127, q = fromFirst[i] > 127; if (p && q) both++; if (p || q) either++; }
      // The close look must be of the same thing.
      if (both / Math.max(1, either) > 0.55) grey = fine;
    }
  }
  const mask = Float32Array.from(grey, (v) => v / 255);
  const px = await sharp(flat).extract(crop).resize(w, h, { fit: 'fill' }).removeAlpha().raw().toBuffer();

  // Is it lying on a plain sheet? Then the sheet's light is known, and with it the real shadow.
  const sw = Math.min(220, W), shh = Math.max(8, Math.round((H * sw) / W)), small = await sharp(flat).resize(sw, shh, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const sh = plainSheet(small, sw, shh, first);
  const { alpha, rgb } = refine(px, w, h, mask);
  let s, own = false;
  if (sh) {
    const R = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = ((left + x / k) / (W - 1)) * 2 - 1, v = ((top + y / k) / (H - 1)) * 2 - 1, i = y * w + x;
      let q = 0;
      for (let c = 0; c < 3; c++) q += (px[i * 3 + c] / 255 / Math.exp(poly(sh[c], u, v))) * [0.3, 0.55, 0.15][c];
      R[i] = q;
    }
    const real = shadowOf(R, alpha, w, h);
    if (real.most > 0.06) { s = real.s; own = true; }
  }
  s ??= softShadow(alpha, w, h);
  return finish(sharp, { rgb, alpha, s, w, h, own, sheet: sh ? (sh.white ? 'white' : 'plain') : null, sure, over, full: { top: top <= 1, bottom: bottom >= H - 1, left: left <= 1, right: right >= W - 1 } });
}
/** The product on a plain sheet, by what is not the sheet's colour. px: 1024 × 1024 RGB. */
function plainMask(px) {
  const k = 5, n = Math.floor(N / k), small = Buffer.alloc(n * n * 3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 3; c++) small[(y * n + x) * 3 + c] = px[(y * k * N + x * k) * 3 + c];
  const s = sheet(small, n, n);
  if (!s.ok) return { why: s.why };
  const light = new Float32Array(N * N), tint = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = (x / (N - 1)) * 2 - 1, v = (y / (N - 1)) * 2 - 1, R = [0, 1, 2].map((c) => Math.min(1, px[i * 3 + c] / 255 / Math.exp(poly(s.fit[c], u, v))));
    light[i] = R[0] * 0.3 + R[1] * 0.55 + R[2] * 0.15;
    tint[i] = Math.max(...R) - Math.min(...R);
  }
  const L = blur(light, N, N, 2, 1), T = blur(tint, N, N, 2, 1), out = Buffer.alloc(N * N), off = new Uint8Array(N * N);
  let on = 0;
  for (let i = 0; i < N * N; i++) { out[i] = Math.round(255 * Math.max(1 - smooth(0.54, 0.7, L[i]), smooth(0.12, 0.22, T[i]))); if (out[i] > 110) on++; else off[i] = 1; }
  // A highlight is not a hole; the middle of a hoop is.
  const Z = patches(off, N, N);
  for (let i = 0; i < N * N; i++) if (Z.of[i] && Z.sizes[Z.of[i]] < on * 0.02) out[i] = 255;
  return { mask: out };
}
const poly = (f, x, y) => f[0] + f[1] * x + f[2] * y + f[3] * x * x + f[4] * x * y + f[5] * y * y + f[6] * x * x * x + f[7] * x * x * y + f[8] * x * y * y + f[9] * y * y * y;
/** The sheet's light, if the product (by the model's mask) lies on one plain sheet, light or dark, white or coloured. */
function plainSheet(px, w, h, mask) {
  const s = sheet(px, w, h);
  if (s.ok) return Object.assign(s.fit, { white: true });
  // Coloured or dark sheets serve for the shadow too, as long as what is not the product fits the sheet.
  if (s.why === 'busy') return null;
  let n = 0, fit = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (mask[Math.floor((y / h) * N) * N + Math.floor((x / w) * N)] > 20) continue;
    n++;
    let off = 0;
    for (let c = 0; c < 3; c++) off = Math.max(off, Math.abs(Math.log(Math.max(4, px[(y * w + x) * 3 + c]) / 255) - poly(s.fit[c], (x / (w - 1)) * 2 - 1, (y / (h - 1)) * 2 - 1)));
    if (off < 0.16) fit++;
  }
  return n && fit / n > 0.8 ? s.fit : null;
}
/** A picture that already has nothing behind it. */
async function ownAlpha(sharp, base, W, H, max) {
  const k = Math.min(1, max / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k);
  const { data } = await sharp(base).resize(w, h, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = w * h, alpha = new Float32Array(n), rgb = Buffer.alloc(n * 3);
  let clear = 0, solid = 0;
  for (let i = 0; i < n; i++) {
    alpha[i] = data[i * 4 + 3] / 255;
    if (alpha[i] < 0.05) clear++; else solid++;
    for (let c = 0; c < 3; c++) rgb[i * 3 + c] = data[i * 4 + c];
  }
  if (clear < n * 0.02 || !solid) return null;
  return finish(sharp, { rgb, alpha, s: new Float32Array(n), w, h, own: true, sheet: null, sure: true, over: 0, full: {} });
}
/** Cropped to what is there, faded where it runs off the photo. */
async function finish(sharp, { rgb, alpha, s, w, h, own, sheet: onSheet, sure, over, full }) {
  let x0 = w, x1 = -1, y0 = h, y1 = -1, sx0 = w, sx1 = -1, sy0 = h, sy1 = -1, sum = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (alpha[i] > 0.08) { sum++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (s[i] > 0.02) { if (x < sx0) sx0 = x; if (x > sx1) sx1 = x; if (y < sy0) sy0 = y; if (y > sy1) sy1 = y; }
  }
  if (sum < 40) return { why: 'empty' };
  const X0 = Math.max(0, Math.min(x0, sx0) - 4), Y0 = Math.max(0, Math.min(y0, sy0) - 4), X1 = Math.min(w - 1, Math.max(x1, sx1) + 4), Y1 = Math.min(h - 1, Math.max(y1, sy1) + 4), cw = X1 - X0 + 1, ch = Y1 - Y0 + 1;
  // A chain that runs off the top fades out; a shadow never ends at a line.
  const e = Math.max(4, Math.round(Math.max(cw, ch) * 0.03)), chain = Boolean(full.top) && y0 <= 2, long = Math.round(ch * 0.16);
  const cuts = { l: full.left && x0 <= 2, r: full.right && x1 >= w - 3, b: full.bottom && y1 >= h - 3 };
  const rgba = Buffer.alloc(cw * ch * 4), shade = Buffer.alloc(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const i = (y + Y0) * w + x + X0, o = y * cw + x;
    const f = Math.min(chain ? smooth(0, long, y) : 1, cuts.l ? smooth(0, e, x) : 1, cuts.r ? smooth(0, e, cw - 1 - x) : 1, cuts.b ? smooth(0, e, ch - 1 - y) : 1);
    for (let c = 0; c < 3; c++) rgba[o * 4 + c] = rgb[i * 3 + c];
    rgba[o * 4 + 3] = Math.round(255 * alpha[i] * f);
    const g = Math.min(1, (x + 1) / e, (cw - x) / e, (y + 1) / e, (ch - y) / e);
    shade[o] = Math.round(255 * (1 - s[i] * f * g));
  }
  return {
    png: await sharp(rgba, { raw: { width: cw, height: ch, channels: 4 } }).png().toBuffer(), shade: await sharp(shade, { raw: { width: cw, height: ch, channels: 1 } }).toColourspace('b-w').png().toBuffer(),
    w: cw, h: ch, box: [(x0 - X0) / cw, (y0 - Y0) / ch, (x1 + 1 - X0) / cw, (y1 + 1 - Y0) / ch].map((v) => +v.toFixed(4)), top: chain, own, sheet: onSheet, sure, over: +over.toFixed(3),
  };
}
