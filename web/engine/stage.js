// Runs in a hidden browser: draws finished pictures, and streams a reel's frames to the server.
import { index } from '../shared/data.js';
import { image, loadFonts } from './draw.js';
import { FPS, addFonts, coverAt, forget, frame, hasClips, prepare, seek, still, timeline } from './layers.js';

const canvas = document.createElement('canvas');
let data;

const load = async () => {
  data = index(await (await fetch('/api/winniee')).json());
  addFonts(data.fonts);
  forget();
};
const fonts = loadFonts();
const ready = Promise.all([fonts, load()]);

const jpeg = (c, q) => new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
const base64 = async (blob) => {
  const b = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return btoa(s);
};
const solid = (doc) => doc.scenes.some((sc) => sc.layers.some((l) => !l.hide && (l.type === 'box' || (l.type === 'piece' && l.look === '3d') || (l.type === 'group' && l.look !== 'cut') || (l.type === 'card' && l.look !== '2d'))));
const stage = async (doc) => {
  if (!solid(doc)) return null;
  const m = await import('./stage3d.js').catch((e) => { console.error('3D', e); return null; });
  m?.clear();
  return m;
};
async function open(doc) {
  await fonts;
  await load();
  const [w, h] = doc.size;
  canvas.width = w;
  canvas.height = h;
  await Promise.all(doc.scenes.map((sc) => prepare(doc, sc, data)));
  return { w, h, d: data, three: await stage(doc) };
}

/** Every scene as a finished JPEG (base64). */
window.stills = async (doc, only) => {
  const o = await open(doc);
  const g = canvas.getContext('2d');
  const out = [];
  for (let i = 0; i < doc.scenes.length; i++) {
    if (only !== undefined && i !== only) continue;
    still(g, doc, i, { ...o, clean: true });
    out.push(await base64(await jpeg(canvas, 0.93)));
  }
  return out;
};

/** A reel's cover: its first shot, finished. */
window.cover = async (doc) => {
  const at = coverAt(doc.scenes[0]);
  if (at === null) return (await window.stills(doc, 0))[0];
  const o = await open(doc);
  const tl = timeline(doc), t = tl.shots[0].dur * at;
  await seek(doc, tl, t, data);
  frame(canvas.getContext('2d'), doc, tl, t, { ...o, clean: true });
  return base64(await jpeg(canvas, 0.93));
};

/** Streams every frame in order. Returns how long it is. */
window.reel = async (doc, bpm, job) => {
  const o = await open(doc);
  const g = canvas.getContext('2d');
  const tl = timeline(doc, bpm);
  const n = Math.round(tl.total * FPS), clips = hasClips(doc, data);
  for (let i = 0; i < n; i++) {
    const t = i / FPS;
    if (clips) await seek(doc, tl, t, data);
    frame(g, doc, tl, t, { ...o, clean: true });
    const res = await fetch(`/_frames/${job}`, { method: 'POST', body: await jpeg(canvas, 0.94) });
    if (!res.ok) throw new Error(`frame ${i}: ${res.status}`);
  }
  return { total: n / FPS, frames: n };
};

/** A photo of a piece, real or from its 3D model. */
window.photoShoot = async (o) => {
  await load();
  const up = data.real?.[o.slug]?.find((m) => m.lift)?.lift;
  return (await import('./studio3d.js')).shot(o, up ? { ...up, el: await image(up.src) } : null).split(',')[1];
};

window.cloth = async (name) => (await import('./studio3d.js')).cloth(name).split(',')[1];

ready.then(() => (window.ready = true));
