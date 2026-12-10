// The products a reel can show, and each one cut out once: data/reels/cut/<id>.png (the piece, see-through around it),
// <id>.shade.png (its own shadow, 255 = none) and <id>.json (size, where it hangs from, where it sparkles, its colours).
import fs from 'node:fs';
import path from 'node:path';
import { DATA, borrow } from '../paths.mjs';
import { VERSION, cutPhoto } from '../cutout.mjs';
import * as engine from '../mask.mjs';
import { list as designs } from '../newdesigns.mjs';

export const CUT = path.join(DATA, 'reels', 'cut');
const NEW = path.join(DATA, 'new');
const safe = (id) => /^[a-z0-9-]+$/i.test(id);

/** Every product with a photo: { id, name, category, colours, text, brand, group, photo (file), ai }. */
export function catalog() {
  return designs()
    .map((d) => {
      const p = d.photos.find((x) => x.kind === 'product') ?? d.photos[0];
      const photo = p ? path.join(NEW, p.src.replace(/^\/new\//, '')) : null;
      return { id: d.id, name: d.name, category: d.category, colours: d.colours, text: d.text, brand: d.brand, group: d.group, photo, ai: d.group === 'new' };
    })
    .filter((p) => safe(p.id) && p.photo && fs.existsSync(p.photo));
}

/** One product by id, or null. */
export const product = (id) => catalog().find((p) => p.id === id) ?? null;

const files = (id) => ({ png: path.join(CUT, `${id}.png`), shade: path.join(CUT, `${id}.shade.png`), json: path.join(CUT, `${id}.json`) });

/** The cut-out's facts if it has been made from the photo as it is now, else null. */
export function cutOf(p) {
  const f = files(p.id);
  try {
    const i = JSON.parse(fs.readFileSync(f.json, 'utf8'));
    const s = fs.statSync(p.photo);
    if (i.v !== VERSION || i.from !== `${s.size}:${Math.round(s.mtimeMs)}`) return null;
    if (i.why) return i;
    return fs.existsSync(f.png) ? { ...i, png: f.png, shade: fs.existsSync(f.shade) ? f.shade : null } : null;
  } catch { return null; }
}

/* ------------------------------ what a cut-out tells ------------------------------ */

/** Where a piece hangs from: the middle of its topmost part (a chain's end, the hooks). 0–1 of its box. */
export function hangOf(alpha, w, h) {
  let top = -1;
  for (let y = 0; y < h && top < 0; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 128) { top = y; break; }
  if (top < 0) return [0.5, 0];
  const band = Math.max(2, Math.round(h * 0.04));
  let sx = 0, n = 0;
  for (let y = top; y < Math.min(h, top + band); y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 128) { sx += x; n++; }
  return [+(sx / Math.max(1, n) / w).toFixed(4), +(top / h).toFixed(4)];
}

/** The brightest points on the piece, where sparkles go: [[x, y, strength]] in 0–1 of its box, strongest first. */
export function brightOf(rgba, w, h, most = 14) {
  const cell = Math.max(4, Math.round(Math.max(w, h) / 48)), out = [];
  for (let cy = 0; cy + cell <= h; cy += cell) for (let cx = 0; cx + cell <= w; cx += cell) {
    let best = -1, bx = 0, by = 0;
    for (let y = cy; y < cy + cell; y++) for (let x = cx; x < cx + cell; x++) {
      const i = (y * w + x) * 4;
      if (rgba[i + 3] < 230) continue;
      const l = rgba[i] * 0.3 + rgba[i + 1] * 0.55 + rgba[i + 2] * 0.15;
      if (l > best) { best = l; bx = x; by = y; }
    }
    if (best > 200) out.push([bx / w, by / h, best / 255]);
  }
  out.sort((a, b) => b[2] - a[2]);
  const kept = [];
  for (const p of out) {
    if (kept.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.09)) kept.push(p.map((v) => +v.toFixed(3)));
    if (kept.length >= most) break;
  }
  return kept;
}

/** The piece's own colours, most of it first, as hex. Near-white and near-grey count less: they are resin and metal. */
export function coloursOf(rgba, w, h, most = 4) {
  const bins = new Map();
  for (let i = 0; i < w * h; i += 3) {
    const o = i * 4;
    if (rgba[o + 3] < 200) continue;
    const r = rgba[o], g = rgba[o + 1], b = rgba[o + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx ? (mx - mn) / mx : 0, k = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const e = bins.get(k) ?? { n: 0, r: 0, g: 0, b: 0, sat: 0 };
    const wgt = 0.25 + sat * 2;
    e.n += wgt; e.r += r * wgt; e.g += g * wgt; e.b += b * wgt; e.sat += sat * wgt;
    bins.set(k, e);
  }
  const hex = (v) => Math.round(v).toString(16).padStart(2, '0');
  return [...bins.values()].sort((a, b) => b.n - a.n).slice(0, most).map((e) => `#${hex(e.r / e.n)}${hex(e.g / e.n)}${hex(e.b / e.n)}`);
}

/* ------------------------------ making them ------------------------------ */

/** Cuts one product out (about 10–20 s with the model). Returns its facts, or { why } when it can't be. */
export async function makeCut(p) {
  const sharp = borrow('sharp');
  if (!sharp) throw new Error('sharp wasn’t found (it comes from the Winniee site’s node_modules)');
  const f = files(p.id), s = fs.statSync(p.photo), t0 = Date.now();
  fs.mkdirSync(CUT, { recursive: true });
  const base = { v: VERSION, id: p.id, from: `${s.size}:${Math.round(s.mtimeMs)}`, model: engine.ready() };
  const c = await cutPhoto(sharp, fs.readFileSync(p.photo), engine.mask);
  if (c.why) {
    fs.writeFileSync(f.json, JSON.stringify({ ...base, why: c.why }));
    return { ...base, why: c.why };
  }
  const { data } = await sharp(c.png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const alpha = new Uint8Array(c.w * c.h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
  fs.writeFileSync(f.png, c.png);
  if (c.shade) fs.writeFileSync(f.shade, c.shade);
  const info = {
    ...base, w: c.w, h: c.h, box: c.box, top: c.top, sure: c.sure, own: c.own, sheet: c.sheet,
    hang: hangOf(alpha, c.w, c.h), bright: brightOf(data, c.w, c.h), colours: coloursOf(data, c.w, c.h), ms: Date.now() - t0,
  };
  fs.writeFileSync(f.json, JSON.stringify(info));
  return { ...info, png: f.png, shade: c.shade ? f.shade : null };
}

/** The cut-out, made now if it must be. */
export async function cut(p) { return cutOf(p) ?? makeCut(p); }

/** Lets the model's process go. */
export const done = () => engine.close();
