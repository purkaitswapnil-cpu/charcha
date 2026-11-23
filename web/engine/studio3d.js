// The site's own 3D pieces and studio light (taarini/scripts/render), for photo shoots.
import { initRenderer, shoot, BACKDROPS } from '/t/scripts/render/lib/studio.js';
import { PRODUCTS } from '/t/scripts/render/products.js';

export { BACKDROPS };
let ready = false;
const start = () => {
  if (!ready) initRenderer(document.getElementById('three'));
  ready = true;
};

const built = new Map();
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
