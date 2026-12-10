// Is the piece in a made photo (or a clip's frame) still the real piece? Finds it by its shape and compares
// shape and colour with the product photo. A first screen, not a judge: 'bad' is an obvious mismatch (remade);
// 'review' goes on the review sheet for eyes. Known limit: a background in the piece's own colours fools the search.
//
// The product photo is on a plain light ground, so the piece is what differs from the ground. One piece of a pair
// (the left one) is the template; it is searched for in the made picture at many sizes and three tilts, and where
// it fits best its edges and colours are compared with the real piece's.
import { borrow } from '../paths.mjs';

function sharpOrThrow() {
  const s = borrow('sharp');
  if (!s) throw new Error('sharp wasn’t found');
  return s;
}

function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, mx ? d / mx : 0, mx / 255];
}

/** The piece in a product photo: { box [x0,y0,x1,y1] 0–1, parts: [box…] } — what differs from the plain ground. */
async function pieceOfProduct(sharp, file) {
  const W = 256;
  const { data, info } = await sharp(file).resize(W, W, { fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, at = (x, y) => (y * w + x) * 3;
  // The ground: the median of the border.
  const border = [];
  for (let x = 0; x < w; x += 2) border.push(at(x, 0), at(x, h - 1));
  for (let y = 0; y < h; y += 2) border.push(at(0, y), at(w - 1, y));
  const med = [0, 1, 2].map((c) => { const v = border.map((i) => data[i + c]).sort((a, b) => a - b); return v[v.length >> 1]; });
  const bgL = (med[0] + med[1] + med[2]) / 3;
  const on = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = at(x, y), r = data[i], g = data[i + 1], b = data[i + 2];
    const dist = Math.abs(r - med[0]) + Math.abs(g - med[1]) + Math.abs(b - med[2]), [, s] = hsv(r, g, b), L = (r + g + b) / 3;
    // Soft grey shadows on the ground are not the piece.
    const shadow = s < 0.14 && L < bgL && L > bgL - 95 && dist < 150;
    on[y * w + x] = dist > 55 && !shadow ? 1 : 0;
  }
  // Parts: connected pieces bigger than a crumb.
  const label = new Int32Array(w * h), parts = [];
  for (let i = 0; i < w * h; i++) {
    if (!on[i] || label[i]) continue;
    const id = parts.length + 1, st = [i];
    let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    label[i] = id;
    while (st.length) {
      const j = st.pop(), x = j % w, y = (j - x) / w;
      n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const X = x + dx, Y = y + dy, q = Y * w + X;
        if (X >= 0 && Y >= 0 && X < w && Y < h && on[q] && !label[q]) { label[q] = id; st.push(q); }
      }
    }
    parts.push({ n, box: [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h] });
  }
  const big = parts.filter((p) => p.n > w * h * 0.004).sort((a, b) => a.box[0] - b.box[0]);
  if (!big.length) return null;
  // Close parts are one piece (a hook and its drop): merge boxes that overlap in x.
  const merged = [];
  for (const p of big) {
    const m = merged.find((q) => p.box[0] < q.box[2] + 0.02 && p.box[2] > q.box[0] - 0.02);
    if (m) m.box = [Math.min(m.box[0], p.box[0]), Math.min(m.box[1], p.box[1]), Math.max(m.box[2], p.box[2]), Math.max(m.box[3], p.box[3])], m.n += p.n;
    else merged.push({ ...p, box: [...p.box] });
  }
  const all = merged.reduce((a, p) => [Math.min(a[0], p.box[0]), Math.min(a[1], p.box[1]), Math.max(a[2], p.box[2]), Math.max(a[3], p.box[3])], [1, 1, 0, 0]);
  return { box: all, parts: merged.map((p) => p.box) };
}

/** Grey and colour pixels of a crop, at a size. */
async function crop(sharp, file, box, w, h, angle = 0) {
  const m = await sharp(file).metadata(), W = m.width, H = m.height;
  const pad = 0.02, x0 = Math.max(0, box[0] - pad), y0 = Math.max(0, box[1] - pad), x1 = Math.min(1, box[2] + pad), y1 = Math.min(1, box[3] + pad);
  let img = sharp(file).extract({ left: Math.round(x0 * W), top: Math.round(y0 * H), width: Math.max(2, Math.round((x1 - x0) * W)), height: Math.max(2, Math.round((y1 - y0) * H)) });
  if (angle) img = sharp(await img.png().toBuffer()).rotate(angle, { background: { r: 0, g: 0, b: 0, alpha: 0 } });
  const { data, info } = await img.resize(w, h, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { rgb: data, w: info.width, h: info.height };
}

/** Edge strength of a grey image: what the shape is made of, light-independent. */
function edges(rgb, w, h) {
  const g = new Float32Array(w * h), e = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, gx = g[i + 1] - g[i - 1], gy = g[i + w] - g[i - w];
    e[i] = Math.sqrt(gx * gx + gy * gy);
  }
  return e;
}

/** Normalized cross-correlation of template t (tw×th) at (ox, oy) in image f (fw). */
function ncc(f, fw, t, tw, th, ox, oy, tMean, tNorm) {
  let s = 0, fs = 0, fs2 = 0;
  for (let y = 0; y < th; y++) { const r = (oy + y) * fw + ox, q = y * tw; for (let x = 0; x < tw; x++) { const v = f[r + x]; s += v * t[q + x]; fs += v; fs2 += v * v; } }
  const n = tw * th, fMean = fs / n, fVar = fs2 - n * fMean * fMean;
  if (fVar <= 1e-6 || tNorm <= 1e-6) return 0;
  return (s - n * fMean * tMean) / Math.sqrt(fVar * tNorm);
}

/** Hue histogram (24 bins, saturation-weighted) of colourful pixels, plus the share of warm metal and of grey metal. */
function palette(rgb, n) {
  const hist = new Float64Array(24);
  let warm = 0, grey = 0, tot = 0;
  for (let i = 0; i < n; i++) {
    const [h, s, v] = hsv(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
    if (v < 0.12) continue;
    tot++;
    if (s > 0.22) hist[Math.floor(h / 15) % 24] += s;
    if (s > 0.2 && s < 0.75 && h >= 30 && h <= 58 && v > 0.45) warm++;
    if (s < 0.1 && v > 0.55) grey++;
  }
  const sum = hist.reduce((a, b) => a + b, 0) || 1;
  return { hist: Array.from(hist, (v) => v / sum), warm: warm / (tot || 1), grey: grey / (tot || 1) };
}
const overlap = (a, b) => a.reduce((s, v, i) => s + Math.min(v, b[i]), 0);

/** The pixels of a template that are the piece (not the ground), as 0/1. */
function maskOf(rgb, w, h) {
  const at = (x, y) => (y * w + x) * 3, border = [];
  for (let x = 0; x < w; x++) border.push(at(x, 0), at(x, h - 1));
  for (let y = 0; y < h; y++) border.push(at(0, y), at(w - 1, y));
  const med = [0, 1, 2].map((c) => { const v = border.map((i) => rgb[i + c]).sort((a, b) => a - b); return v[v.length >> 1]; });
  const m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) m[i] = Math.abs(rgb[i * 3] - med[0]) + Math.abs(rgb[i * 3 + 1] - med[1]) + Math.abs(rgb[i * 3 + 2] - med[2]) > 45 ? 1 : 0;
  return m;
}

/**
 * Compares a made picture (or frame) with the real product photo. → { score 0–1, verdict, shape, colour, box, why }
 * Where the piece is: its outline (edges, only where the template is the piece) and its own colours must both be
 * there. Then the colours found there are compared with the real piece's, and the metal (warm gold or grey silver).
 */
export async function compare(productFile, file) {
  const sharp = sharpOrThrow();
  const piece = await pieceOfProduct(sharp, productFile);
  if (!piece) return { score: 0, verdict: 'look', why: 'couldn’t find the piece in the product photo' };
  const part = piece.parts[0];
  const pm = await sharp(productFile).metadata(), aspect = ((part[3] - part[1]) * pm.height) / ((part[2] - part[0]) * pm.width);
  // The real piece's colours.
  const real = await crop(sharp, productFile, part, 64, Math.max(8, Math.round(64 * aspect)));
  const realMask = maskOf(real.rgb, real.w, real.h), realPix = [];
  for (let i = 0; i < realMask.length; i++) if (realMask[i]) realPix.push(real.rgb[i * 3], real.rgb[i * 3 + 1], real.rgb[i * 3 + 2]);
  const pr = palette(Uint8Array.from(realPix), realPix.length / 3);
  // The made picture, small: edges, and how much each pixel looks like the piece's colours.
  const meta = await sharp(file).metadata();
  const FW = 150, FH = Math.round((FW * meta.height) / meta.width);
  const big = await sharp(file).resize(FW, FH, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const fE = edges(big, FW, FH);
  const like = new Float32Array(FW * FH);
  for (let i = 0; i < FW * FH; i++) {
    const [h, s, v] = hsv(big[i * 3], big[i * 3 + 1], big[i * 3 + 2]);
    if (v < 0.12) continue;
    let l = s > 0.22 ? pr.hist[Math.floor(h / 15) % 24] * 4 : 0;
    if (pr.warm > pr.grey ? s > 0.2 && s < 0.75 && h >= 30 && h <= 58 && v > 0.45 : s < 0.1 && v > 0.55) l += 0.25;
    like[i] = Math.min(1, l);
  }
  const II = new Float64Array((FW + 1) * (FH + 1));
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) II[(y + 1) * (FW + 1) + x + 1] = like[y * FW + x] + II[y * (FW + 1) + x + 1] + II[(y + 1) * (FW + 1) + x] - II[y * (FW + 1) + x];
  const dens = (x, y, w, h) => (II[(y + h) * (FW + 1) + x + w] - II[y * (FW + 1) + x + w] - II[(y + h) * (FW + 1) + x] + II[y * (FW + 1) + x]) / (w * h);
  let best = null;
  for (const angle of [0, -15, 15]) for (let f = 0.12; f <= 0.75; f *= 1.18) {
    const tw = Math.max(8, Math.round(FW * f)), th = Math.max(8, Math.round(tw * aspect));
    if (th >= FH - 2 || tw >= FW - 2) continue;
    const t = await crop(sharp, productFile, part, tw, th, angle), tE = edges(t.rgb, tw, th), tm = maskOf(t.rgb, tw, th);
    // Only the piece's own edges (and a pixel around them) count.
    const idx = [];
    for (let y = 1; y < th - 1; y++) for (let x = 1; x < tw - 1; x++) if (tm[y * tw + x] || tm[y * tw + x + 1] || tm[y * tw + x - 1] || tm[(y + 1) * tw + x] || tm[(y - 1) * tw + x]) idx.push([x, y]);
    if (idx.length < 20) continue;
    let tmn = 0; for (const [x, y] of idx) tmn += tE[y * tw + x]; tmn /= idx.length;
    let tn = 0; const tv = idx.map(([x, y]) => { const v = tE[y * tw + x] - tmn; tn += v * v; return v; });
    const step = tw > 40 ? 2 : 1;
    for (let oy = 0; oy + th <= FH; oy += step) for (let ox = 0; ox + tw <= FW; ox += step) {
      let sv = 0, fs = 0, fs2 = 0;
      for (let k = 0; k < idx.length; k++) { const v = fE[(oy + idx[k][1]) * FW + ox + idx[k][0]]; sv += v * tv[k]; fs += v; fs2 += v * v; }
      const n = idx.length, fm = fs / n, fvar = fs2 - n * fm * fm;
      const c = fvar > 1e-6 && tn > 1e-6 ? sv / Math.sqrt(fvar * tn) : 0;
      const d = dens(ox, oy, tw, th);
      const obj = Math.max(0, c) * 0.6 + d * 0.4;
      if (!best || obj > best.obj) best = { obj, c, d, ox, oy, tw, th, angle };
    }
  }
  if (!best) return { score: 0, verdict: 'look', why: 'nothing to compare' };
  // The colours where it was found (the middle of the window, where the piece is).
  const patch = [];
  for (let y = Math.floor(best.th * 0.1); y < best.th * 0.9; y++) for (let x = Math.floor(best.tw * 0.1); x < best.tw * 0.9; x++) { const i = ((best.oy + y) * FW + best.ox + x) * 3; patch.push(big[i], big[i + 1], big[i + 2]); }
  const pm2 = palette(Uint8Array.from(patch), patch.length / 3);
  const hueSim = overlap(pr.hist, pm2.hist);
  const metal = pr.warm > pr.grey ? (pm2.warm >= pr.warm * 0.3 ? 1 : 0.3) : (pm2.grey >= pr.grey * 0.3 ? 1 : 0.3);
  const shape = Math.max(0, Math.min(1, (best.c - 0.12) / 0.38));
  const colour = Math.max(0, Math.min(1, hueSim * 0.75 + metal * 0.25));
  const score = +(shape * 0.45 + colour * 0.55).toFixed(3);
  // Only an obvious mismatch is decided here. Busy scenes (orange flowers around an orange piece) fool the search,
  // so everything else is 'review': the review sheet is looked at before a photo is used.
  const verdict = colour < 0.3 || score < 0.4 ? 'bad' : 'review';
  const why = [shape < 0.4 && 'its outline doesn’t match well', colour < 0.5 && 'its colours have changed', metal < 1 && 'the metal looks different'].filter(Boolean).join('; ');
  return {
    score, verdict, shape: +shape.toFixed(3), colour: +colour.toFixed(3), ncc: +best.c.toFixed(3), density: +best.d.toFixed(3),
    box: [best.ox / FW, best.oy / FH, (best.ox + best.tw) / FW, (best.oy + best.th) / FH].map((v) => +v.toFixed(3)),
    why: why || 'matches',
  };
}
