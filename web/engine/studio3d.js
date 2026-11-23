// The site's own 3D pieces and studio light (taarini/scripts/render), for photo shoots.
import { initRenderer, shoot, BACKDROPS } from '/t/scripts/render/lib/studio.js';
import { PRODUCTS } from '/t/scripts/render/products.js';
import * as THREE from 'three';

export { BACKDROPS };
/** A cloth or paper on its own, as a picture to put behind things. */
export function cloth(name, w = 1080, h = 1920) {
  start();
  const b = new THREE.Mesh(new THREE.BoxGeometry(9, 0.05, 9));
  b.visible = false;
  const root = new THREE.Group().add(b);
  return shoot(root, { outW: w, outH: h, ss: 1, backdrop: name, elevation: 78, azimuth: 6, keyAzimuth: -38, keyElevation: 50, fill: 0.9, fov: 25, focusObject: b, vignette: 0.1, grain: true, format: 'jpeg', subject: false });
}
let ready = false;
const start = () => {
  if (!ready) initRenderer(document.getElementById('three'));
  ready = true;
};

const built = new Map();
/** A real piece off its sheet, as a flat thing to photograph on the studio's cloths. */
function flat({ el, box }) {
  const W = el.naturalWidth, H = el.naturalHeight;
  const bw = (box[2] - box[0]) * W, bh = (box[3] - box[1]) * H, k = 8 / Math.max(bw, bh);
  // A chain that runs off the photo fades out instead of stopping.
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const q = cv.getContext('2d');
  q.drawImage(el, 0, 0);
  if (box[1] < 0.045) {
    const gr = q.createLinearGradient(0, 0, 0, H * 0.18);
    gr.addColorStop(0, '#fff');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    q.fillStyle = gr;
    q.fillRect(0, 0, W, H * 0.18);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W * k, H * k).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, toneMapped: false }));
  mesh.position.set((0.5 - (box[0] + box[2]) / 2) * W * k, 0.06, (0.5 - (box[1] + box[3]) / 2) * H * k);
  mesh.userData.noFrame = true;
  const focus = new THREE.Mesh(new THREE.BoxGeometry(bw * k, 0.1, bh * k));
  focus.visible = false;
  return { root: new THREE.Group().add(mesh, focus), focus, detail: focus };
}
/** One photo. o: { slug, backdrop, elevation, azimuth, light, zoom, close, w, h }. Returns a JPEG data URL. */
export function shot(o, lift = null) {
  start();
  const key = `${o.slug}|${lift?.src ?? 'still'}`;
  if (!built.has(key)) built.set(key, { piece: lift ? flat(lift) : PRODUCTS[o.slug]() });
  const { piece } = built.get(key);
  return shoot(piece.root, {
    outW: o.w, outH: o.h, ss: o.ss ?? 1.5, backdrop: o.backdrop, elevation: lift ? Math.max(62, o.elevation) : o.elevation, azimuth: o.azimuth, keyAzimuth: o.light, keyElevation: 54,
    fill: lift && o.close ? o.zoom * 1.15 : o.zoom, fov: 25, focusObject: o.close ? piece.detail : piece.focus, vignette: 0.12, grain: !o.draft, format: 'jpeg',
  });
}
