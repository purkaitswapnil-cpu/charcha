// The site's own 3D pieces and studio light (taarini/scripts/render), drawn live: for reels and for photo shoots.
import { initRenderer, shoot, getLastCamera, BACKDROPS } from '/t/scripts/render/lib/studio.js';
import { PRODUCTS } from '/t/scripts/render/products.js';
import { inOut, lerp } from './draw.js';

export { BACKDROPS };
let ready = false;
const start = () => {
  if (!ready) initRenderer(document.getElementById('three'));
  ready = true;
};

const CAM = {
  macro: { useDetail: true, backdrop: 'stone', el: [42, 32], az: [24, -12], key: [-62, 24], fill: [0.7, 0.86], offsetY: -0.16, vignette: 0.12 },
  sweep: { backdrop: 'ivory', el: [66, 54], az: [-16, 14], key: [-70, 40], fill: [0.84, 0.9], offsetY: 0.2, vignette: 0.08 },
};
const built = new Map();
/** A smooth curve through three values, at 0, half and 1. */
const through = ([a, b, c], x) => a * 2 * (x - 0.5) * (x - 1) - b * 4 * x * (x - 1) + c * 2 * x * (x - 0.5);

/** A frame of a moving shot, as a canvas. */
export function turn(slug, cam, progress, w, h, up = false) {
  start();
  // A pendant hangs from a chain that leaves the frame at the top, so it sits higher, with the words below it.
  const o = up && cam === 'macro' ? { ...CAM.macro, offsetY: 0.16 } : CAM[cam] ?? CAM.macro;
  const key = `${slug}|${cam}|${w}x${h}`;
  let b = built.get(key);
  if (!b) {
    const piece = PRODUCTS[slug]();
    const focusObject = o.useDetail ? piece.detail : piece.focus;
    // Framed at the start, middle and end of the move, so the piece never leaves the picture.
    const cams = [0, 0.5, 1].map((x) => {
      shoot(piece.root, { outW: Math.round(w / 20), outH: Math.round(h / 20), ss: 1, backdrop: o.backdrop, elevation: lerp(o.el[0], o.el[1], x), azimuth: lerp(o.az[0], o.az[1], x), fill: lerp(o.fill[0], o.fill[1], x), focusObject, fov: 24, offsetY: o.offsetY, grain: false });
      return getLastCamera();
    });
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    b = { piece, focusObject, cams, out };
    built.set(key, b);
  }
  const e = inOut(progress) * 0.7 + progress * 0.3;
  shoot(b.piece.root, {
    outW: w, outH: h, ss: 1, backdrop: o.backdrop, fov: 24, elevation: lerp(o.el[0], o.el[1], e), azimuth: lerp(o.az[0], o.az[1], e),
    keyAzimuth: lerp(o.key[0], o.key[1], progress), keyElevation: 52, vignette: o.vignette, grain: false, format: 'jpeg',
    camera: { target: [0, 1, 2].map((i) => through(b.cams.map((c) => c.target[i]), e)), distance: through(b.cams.map((c) => c.distance), e) }, focusObject: b.focusObject,
    overlay: (ctx) => b.out.getContext('2d').drawImage(ctx.canvas, 0, 0),
  });
  return b.out;
}

/** One photo. o: { slug, backdrop, elevation, azimuth, light, zoom, close, w, h }. Returns a JPEG data URL. */
export function shot(o) {
  start();
  const key = `${o.slug}|still`;
  if (!built.has(key)) built.set(key, { piece: PRODUCTS[o.slug]() });
  const { piece } = built.get(key);
  return shoot(piece.root, {
    outW: o.w, outH: o.h, ss: o.ss ?? 1.5, backdrop: o.backdrop, elevation: o.elevation, azimuth: o.azimuth, keyAzimuth: o.light, keyElevation: 54,
    fill: o.zoom, fov: 25, focusObject: o.close ? piece.detail : piece.focus, vignette: 0.12, grain: !o.draft, format: 'jpeg',
  });
}
