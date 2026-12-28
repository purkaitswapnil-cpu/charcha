// Every product picture with nothing behind it, made once and kept in data/nobg. A picture of a 3D piece is shot again
// with nothing behind it (exact); any other photo goes through the cut-out engine (lib/cutout.mjs).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA, ROOT, WINNIEE, borrow } from './paths.mjs';
import { VERSION, cutPhoto } from './cutout.mjs';
import * as engine from './mask.mjs';

export const NOBG = path.join(DATA, 'nobg');
const key = (src) => src.replace(/^\//, '').replace(/[^\w.-]+/g, '_');
const dirOf = (src) => path.join(NOBG, key(src));
const ROOTS = { '/shots/': path.join(DATA, 'shots'), '/real/': path.join(DATA, 'real'), '/media/': path.join(DATA, 'media'), '/designs/': path.join(DATA, 'designs'), '/w/images/products/': path.join(WINNIEE, 'public/images/products'), '/w/images/designs/': path.join(WINNIEE, 'public/images/designs') };
/** The file behind a picture's address, or null when it isn't one that can be cut out. */
export function fileOf(src) {
  if (typeof src !== 'string' || src.includes('..') || !/\.(jpe?g|png|webp)$/i.test(src)) return null;
  const root = Object.keys(ROOTS).find((x) => src.startsWith(x));
  return root ? path.join(ROOTS[root], src.slice(root.length)) : null;
}

/* ------------------------------ pictures of 3D pieces ------------------------------ */

const CATS = [['bracelets', /bangle|cuff|bracelet/], ['anklets', /anklet/], ['necklaces', /pendant|choker/]];
/** How the shop's own pictures were taken (taarini/scripts/render/render.mjs). */
function siteShot(slug, kind) {
  const cat = CATS.find(([, re]) => re.test(slug))?.[0] ?? 'earrings', flat = cat === 'bracelets', long = cat === 'anklets';
  return { slug, w: 1080, h: 1350, ...{ product: { elevation: flat ? 50 : 64, azimuth: 0, light: -35, lightHeight: 58, zoom: long ? 0.86 : 0.78, fov: 26 }, detail: { elevation: flat ? 30 : 36, azimuth: 22, light: -55, lightHeight: 48, zoom: 0.92, fov: 22, close: true, part: cat !== 'earrings' }, styled: { elevation: flat ? 62 : 74, azimuth: -12, light: -25, lightHeight: 62, zoom: long ? 0.84 : 0.72, fov: 26 } }[kind] };
}
const SHAPES = { feed: [1080, 1350], square: [1080, 1080], tall: [1080, 1920] };
/** The shot to take again for a picture of a piece, if that's what it is. */
export function shotOf(src, d) {
  const site = src.match(/^\/w\/images\/products\/([\w-]+)\/(product|detail|styled)\.webp$/);
  if (site) return d.piece(site[1]) ? siteShot(site[1], site[2]) : null;
  if (!src.startsWith('/shots/')) return null;
  const name = path.basename(src), slug = d.live.map((p) => p.slug).filter((s) => name.startsWith(`${s}-`)).sort((a, b) => b.length - a.length)[0];
  let how;
  try { how = JSON.parse(fs.readFileSync(path.join(ROOTS['/shots/'], name.replace(/\.jpg$/, '.json')), 'utf8')); } catch { return null; }
  if (!slug) return null;
  const [w, h] = SHAPES[how.shape] ?? SHAPES.feed;
  return { slug, w, h, elevation: how.elevation, azimuth: how.azimuth, light: how.light, zoom: how.zoom, close: Boolean(how.close) };
}
const sha = (x) => crypto.createHash('sha1').update(x).digest('hex').slice(0, 12);
const read = (f) => { try { return fs.readFileSync(f); } catch { return ''; } };
let model = null;
/** Changes when the pieces' 3D models or the way they are shot change. */
const models = () => (model ??= sha(Buffer.concat([...['products.js', 'lib/geometry.js', 'lib/textures.js', 'lib/studio.js'].map((f) => Buffer.from(read(path.join(WINNIEE, 'scripts/render', f)))), Buffer.from(read(path.join(ROOT, 'web/engine/studio3d.js')))])));

/* ------------------------------ making and finding ------------------------------ */

/** What a cut-out was made from. A change means it's made again. */
function stampOf(src, d) {
  const file = fileOf(src);
  if (!file || !fs.existsSync(file)) return null;
  const s = fs.statSync(file), shot = shotOf(src, d);
  if (shot) return sha(`3d|${VERSION}|${models()}|${JSON.stringify(shot)}|${JSON.stringify(d.real?.[shot.slug]?.find((m) => m.cut)?.src ?? '')}`);
  return sha(`photo|${VERSION}|${s.size}|${Math.round(s.mtimeMs)}|${engine.ready()}`);
}
const known = new Map();
/** A picture's cut-out, if it has been made: { src, kind, p | b + t, s, png, w, h, box, sure, … } or { src, why }. */
export function look(src, d) {
  const now = stampOf(src, d);
  if (!now) return null;
  const had = known.get(src);
  if (had?.stamp === now) return had;
  try {
    const i = JSON.parse(fs.readFileSync(path.join(dirOf(src), 'info.json'), 'utf8'));
    if (i.stamp === now) { known.set(src, i); return i; }
  } catch { /* not made yet */ }
  return null;
}
/** The pictures that have been cut out so far. */
export function made() {
  if (!fs.existsSync(NOBG)) return [];
  return fs.readdirSync(NOBG).map((x) => { try { return JSON.parse(fs.readFileSync(path.join(NOBG, x, 'info.json'), 'utf8')).src; } catch { return null; } }).filter(Boolean);
}
/** Every cut-out there is for these pictures. */
export const all = (list, d) => Object.fromEntries(list.map((s) => [s, look(s, d)]).filter(([, i]) => i));

const making = new Map();
/** The cut-out of a picture, made now if it must be. render: the hidden browser (for 3D pieces). Never throws. */
export function cut(src, d, render) {
  const had = look(src, d);
  if (had) return Promise.resolve(had);
  if (!making.has(src)) making.set(src, make(src, d, render).catch((e) => { console.error('[cut-out]', src, e.message); return { src, why: 'failed', error: e.message }; }).finally(() => making.delete(src)));
  return making.get(src);
}
export const busy = () => [...making.keys()];

let line = Promise.resolve();
/** Photos one at a time: the model fills the graphics chip. */
const inTurn = (f) => { const p = line.then(f, f); line = p.catch(() => {}); return p; };
async function make(src, d, render) {
  const stamp = stampOf(src, d), sharp = borrow('sharp');
  if (!stamp) return { src, why: 'missing' };
  if (!sharp) return { src, why: 'sharp' };
  const shot = shotOf(src, d), dir = dirOf(src);
  const keep = (files, info) => {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const at = {};
    for (const [k, buf] of Object.entries(files)) {
      const f = `${k}.${k === 'png' ? 'png' : 'webp'}`;
      fs.writeFileSync(path.join(dir, f), buf);
      at[k] = `/nobg/${key(src)}/${f}?${stamp}`;
    }
    const i = { src, stamp, ...info, ...at };
    fs.writeFileSync(path.join(dir, 'info.json'), JSON.stringify(i));
    known.set(src, i);
    return i;
  };
  const webp = (b, o = { lossless: true, effort: 2 }) => sharp(b).webp(o).toBuffer();
  if (shot) {
    const m = await render.photoMatte(shot);
    return keep({ b: await webp(m.b), t: await webp(m.t), s: await webp(m.s), png: await flatten(sharp, m) }, { kind: '3d', w: m.w, h: m.h, box: m.box, top: m.top, sure: true, own: true });
  }
  return inTurn(async () => {
    // Read whole, so nothing keeps the file open.
    const c = await cutPhoto(sharp, fs.readFileSync(fileOf(src)), engine.mask);
    if (c.why) return keep({}, { why: c.why });
    return keep({ p: await webp(c.png, { quality: 95, alphaQuality: 100, effort: 3 }), s: await webp(c.shade), png: await withShade(sharp, c) }, { kind: 'photo', w: c.w, h: c.h, box: c.box, top: c.top, sure: c.sure, own: c.own, sheet: c.sheet, over: c.over });
  });
}
/** A 3D piece's three parts as one see-through picture, for use anywhere else. */
export async function flatten(sharp, { b, t, s, w, h }) {
  const raw = (x) => sharp(x).removeAlpha().toColourspace('srgb').raw().toBuffer();
  const [B, T, S] = await Promise.all([raw(b), raw(t), raw(s)]), o = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const thru = ((T[i * 3] + T[i * 3 + 1] + T[i * 3 + 2]) / 765) * (S[i * 3] / 255), a = Math.max(1 - thru, B[i * 3] / 255, B[i * 3 + 1] / 255, B[i * 3 + 2] / 255);
    if (a < 0.004) continue;
    for (let c = 0; c < 3; c++) o[i * 4 + c] = Math.min(255, B[i * 3 + c] / a);
    o[i * 4 + 3] = Math.round(a * 255);
  }
  return sharp(o, { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 7 }).toBuffer();
}
/** A cut-out photo with its shadow under it, as one see-through picture. */
async function withShade(sharp, { png, shade, w, h }) {
  const [P, S] = await Promise.all([sharp(png).ensureAlpha().raw().toBuffer(), sharp(shade).toColourspace('b-w').raw().toBuffer()]), o = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const a = P[i * 4 + 3] / 255, sh = (1 - S[i] / 255) * (1 - a), all1 = a + sh;
    if (all1 < 0.004) continue;
    for (let c = 0; c < 3; c++) o[i * 4 + c] = Math.round((P[i * 4 + c] * a) / all1);
    o[i * 4 + 3] = Math.round(all1 * 255);
  }
  return sharp(o, { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 7 }).toBuffer();
}
export function remove(src) {
  known.delete(src);
  fs.rmSync(dirOf(src), { recursive: true, force: true });
}
