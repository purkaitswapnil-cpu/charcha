// Runs in a hidden browser: draws finished pictures, and streams a reel's frames to the server.
import { index } from '../shared/data.js';
import { loadFonts } from './draw.js';
import { FPS, frame, prepareAll, still, timeline } from './play.js';

const canvas = document.createElement('canvas');
let data;

const ready = (async () => {
  await loadFonts();
  data = index(await (await fetch('/api/winniee')).json());
})();

const jpeg = (c, q) => new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
const base64 = async (blob) => {
  const b = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return btoa(s);
};

/** Every scene as a finished JPEG (base64). */
window.stills = async (spec, only) => {
  await ready;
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

/** A reel's cover: its first shot, finished. */
window.cover = async (spec) => (await window.stills(spec, 0))[0];

/** Streams every frame in order. Returns how long it is. */
window.reel = async (spec, bpm, job) => {
  await ready;
  const [w, h] = spec.size;
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d', { alpha: false });
  const assets = await prepareAll(spec, data);
  const tl = timeline(spec, bpm);
  const n = Math.round(tl.total * FPS);
  const turns = spec.scenes.some((s) => s.scene === 'turn');
  const three = turns ? await import('./studio3d.js') : null;
  const frames = [];
  for (let i = 0; i < n; i++) {
    const t = i / FPS;
    if (three) {
      tl.shots.forEach((shot, k) => {
        const p = (t - shot.at) / shot.dur;
        if (shot.s.scene === 'turn' && p >= 0 && p <= 1.02) frames[k] = three.turn(shot.s.slug, shot.s.cam, Math.min(1, p), w, h, Boolean(data.piece(shot.s.slug)?.bounds?.top));
      });
    }
    frame(g, spec, tl, t, { w, h, d: data, assets, frames });
    const res = await fetch(`/_frames/${job}`, { method: 'POST', body: await jpeg(canvas, 0.94) });
    if (!res.ok) throw new Error(`frame ${i}: ${res.status}`);
  }
  return { total: n / FPS, frames: n };
};

/** A photo of a piece from its 3D model. */
window.photoShoot = async (o) => (await import('./studio3d.js')).shot(o).split(',')[1];

ready.then(() => (window.ready = true));
