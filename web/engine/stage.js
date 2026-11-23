// Runs in a hidden browser: draws finished pictures, and streams a reel's frames to the server.
import { index } from '../shared/data.js';
import { image, loadFonts } from './draw.js';
import { FPS, frame, prepareAll, seek, still, timeline } from './play.js';
import { COVER } from './motion.js';

const canvas = document.createElement('canvas');
let data;

const load = async () => { data = index(await (await fetch('/api/winniee')).json()); };
const fonts = loadFonts();
const ready = Promise.all([fonts, load()]);

const jpeg = (c, q) => new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
const base64 = async (blob) => {
  const b = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return btoa(s);
};

/** Every scene as a finished JPEG (base64). */
window.stills = async (spec, only) => {
  await fonts;
  await load();
  const [w, h] = spec.size;
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  const assets = await prepareAll(spec, data);
  const out = [];
  for (let i = 0; i < spec.scenes.length; i++) {
    if (only !== undefined && i !== only) continue;
    still(g, spec, i, { w, h, d: data, assets });
    out.push(await base64(await jpeg(canvas, 0.93)));
  }
  return out;
};

const three = async () => {
  const m = await import('./stage3d.js').catch((e) => { console.error('3D', e); return null; });
  m?.clear();
  return m;
};

/** A reel's cover: its first shot, finished. */
window.cover = async (spec) => {
  const at = COVER[spec.scenes[0].scene];
  if (at === undefined) return (await window.stills(spec, 0))[0];
  await fonts;
  await load();
  const [w, h] = spec.size;
  canvas.width = w;
  canvas.height = h;
  const assets = await prepareAll(spec, data);
  const tl = timeline(spec);
  const t = tl.shots[0].dur * at;
  await seek(tl, t, assets);
  frame(canvas.getContext('2d'), spec, tl, t, { w, h, d: data, assets, three: await three() });
  return base64(await jpeg(canvas, 0.93));
};

/** Streams every frame in order. Returns how long it is. */
window.reel = async (spec, bpm, job) => {
  await fonts;
  await load();
  const [w, h] = spec.size;
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d', { alpha: false });
  const assets = await prepareAll(spec, data);
  const tl = timeline(spec, bpm);
  const n = Math.round(tl.total * FPS);
  const stage = await three();
  const clips = assets.some((a) => Object.values(a.real ?? {}).flat().some((m) => m.clip));
  for (let i = 0; i < n; i++) {
    const t = i / FPS;
    if (clips) await seek(tl, t, assets);
    frame(g, spec, tl, t, { w, h, d: data, assets, three: stage });
    const res = await fetch(`/_frames/${job}`, { method: 'POST', body: await jpeg(canvas, 0.94) });
    if (!res.ok) throw new Error(`frame ${i}: ${res.status}`);
  }
  return { total: n / FPS, frames: n };
};

/** A photo of a piece from its 3D model. */
window.photoShoot = async (o) => {
  await load();
  const up = data.real?.[o.slug]?.find((m) => m.lift)?.lift;
  return (await import('./studio3d.js')).shot(o, up ? { ...up, el: await image(up.src) } : null).split(',')[1];
};

ready.then(() => (window.ready = true));
