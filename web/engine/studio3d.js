// The site's own 3D pieces and studio light (taarini/scripts/render), for photo shoots.
import { getStudio, initRenderer, shoot, BACKDROPS } from '/t/scripts/render/lib/studio.js';
import { PRODUCTS } from '/t/scripts/render/products.js';
import * as THREE from 'three';
import { flatLayer } from './stage3d.js';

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
/** A real piece cut out of its photo, as a flat thing to photograph on the studio's cloths. m: its matte (draw.js). */
function flat(m) {
  const { W, H, box } = m;
  const bw = (box[2] - box[0]) * W, bh = (box[3] - box[1]) * H, k = 8 / Math.max(bw, bh);
  const root = new THREE.Group(), x = (0.5 - (box[0] + box[2]) / 2) * W * k, z = (0.5 - (box[1] + box[3]) / 2) * H * k;
  for (const [img, shadow, y] of [[m.S, true, 0.05], [m.P, false, 0.06]]) {
    if (!img) continue;
    const p = flatLayer(img, W * k, H * k, shadow);
    p.position.set(x, y, z);
    root.add(p);
  }
  const focus = new THREE.Mesh(new THREE.BoxGeometry(bw * k, 0.1, bh * k));
  focus.visible = false;
  root.add(focus);
  return { root, focus, detail: focus };
}
const pieceOf = (slug, m) => {
  start();
  const key = `${slug}|${m?.src ?? 'still'}`;
  if (!built.has(key)) built.set(key, m ? flat(m) : PRODUCTS[slug]());
  return built.get(key);
};
/** One photo. o: { slug, backdrop, elevation, azimuth, light, zoom, close, w, h }. m: a real piece's matte. Returns a JPEG data URL. */
export function shot(o, m = null) {
  const piece = pieceOf(o.slug, m);
  return shoot(piece.root, {
    outW: o.w, outH: o.h, ss: o.ss ?? 1.5, backdrop: o.backdrop, elevation: m ? Math.max(62, o.elevation) : o.elevation, azimuth: o.azimuth, keyAzimuth: o.light, keyElevation: 54,
    fill: m && o.close ? o.zoom * 1.15 : o.zoom, fov: 25, focusObject: o.close ? piece.detail : piece.focus, vignette: 0.12, grain: !o.draft, format: 'jpeg',
  });
}

/* ------------------------------ with nothing behind it ------------------------------ */

const rad = THREE.MathUtils.degToRad;
const boxOf = (obj) => {
  obj.updateWorldMatrix(true, true);
  const box = new THREE.Box3();
  let any = false;
  obj.traverse((m) => {
    if (!m.isMesh || m.userData.noFrame || (!m.visible && m !== obj)) return;
    box.union(new THREE.Box3().setFromObject(m, true));
    any = true;
  });
  return any ? box : new THREE.Box3().setFromObject(obj, true);
};
const corners = (b) => [b.min.x, b.max.x].flatMap((x) => [b.min.y, b.max.y].flatMap((y) => [b.min.z, b.max.z].map((z) => new THREE.Vector3(x, y, z))));
const SOLID = new THREE.MeshBasicMaterial({ color: '#000', side: THREE.DoubleSide });
let set = null;
function table() {
  if (set) return set;
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.9;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#000', opacity: 0.2, depthWrite: false }));
  floor.receiveShadow = true;
  const key = new THREE.DirectionalLight('#fff8f0', 2.1);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow, { radius: 14, blurSamples: 25, bias: -0.0004 });
  const fill = new THREE.DirectionalLight('#eef2ff', 0.45);
  scene.add(floor, key, key.target, fill, new THREE.HemisphereLight('#fffaf2', '#d8cbbb', 0.55));
  return (set = { scene, floor, key, fill, cam: new THREE.PerspectiveCamera(25, 1, 0.05, 2000) });
}
/**
 * A photo of a piece with nothing behind it, in three parts: what it sends back (b, on black), what it lets through
 * (t, on white) and its shadow (s, on white). Laid over any ground as ground x s x t + b, it sits there as if shot there.
 * Worked out from the same shot over white and over black, so clear resin stays clear; tinted resin keeps the colour it has
 * on a light ground, whatever it is laid on.
 * Returns { b, t, s: PNG data URLs, w, h, box } with box the piece itself, 0-1.
 */
export function matte(o, m = null) {
  const piece = pieceOf(o.slug, m);
  const { renderer } = getStudio(), { scene, floor, key, fill, cam } = table();
  const focus = o.close ? piece.detail : piece.focus ?? piece.root;
  scene.environment = getStudio().envTex;
  scene.add(piece.root);
  piece.root.updateMatrixWorld(true);
  const frame = boxOf(focus), all = new THREE.Box3().setFromObject(piece.root, true), whole = boxOf(piece.focus ?? piece.root);
  const size = frame.getSize(new THREE.Vector3()), center = frame.getCenter(new THREE.Vector3());
  const extent = Math.max(size.x, size.z, all.getSize(new THREE.Vector3()).length() * 0.5);
  const ka = rad(o.light), ke = rad(o.lightHeight ?? 54), kd = extent * 4 + 20;
  key.position.set(center.x + Math.sin(ka) * Math.cos(ke) * kd, Math.sin(ke) * kd, center.z - Math.cos(ka) * Math.cos(ke) * kd);
  key.target.position.copy(center);
  const sc = extent * 0.9 + 2;
  Object.assign(key.shadow.camera, { left: -sc, right: sc, top: sc, bottom: -sc, near: 1, far: kd * 2.5 });
  key.shadow.camera.updateProjectionMatrix();
  fill.position.set(center.x + kd * 0.6, kd * 0.5, center.z + kd * 0.5);

  // The same framing as a studio photo, then room round it for the rest of the piece and its shadow.
  const fov = o.fov ?? 25, aspect = o.w / o.h, el = rad(m ? Math.max(62, o.elevation) : o.elevation), az = rad(o.azimuth);
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  const target = center.clone(), pts = corners(frame);
  let dist = extent * 6;
  const look = () => {
    cam.position.copy(target).addScaledVector(dir, dist);
    cam.up.set(0, 1, 0);
    cam.lookAt(target);
    cam.updateMatrixWorld(true);
  };
  const seen = (list) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const c of list) { const p = c.clone().project(cam); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    return [x0, x1, y0, y1];
  };
  Object.assign(cam, { fov, aspect, near: 0.05, far: 4000 });
  cam.updateProjectionMatrix();
  for (let i = 0; i < 7; i++) {
    look();
    const [x0, x1, y0, y1] = seen(pts);
    dist *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) / o.zoom;
    const hh = Math.tan(rad(fov / 2)) * dist;
    target.addScaledVector(new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), ((x0 + x1) / 2) * hh * aspect).addScaledVector(new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1), ((y0 + y1) / 2) * hh);
  }
  look();
  const f = seen(pts), g = seen(corners(whole)), a = seen(corners(all));
  const wide = Math.max(1, Math.min(2.7, Math.max(-g[0], g[1]) + 0.35)), tall = Math.max(1, Math.min(2.4, Math.max(-g[2], g[3]) + 0.35));
  // A chain runs on out of the picture.
  const chain = !m && a[3] > tall;
  Object.assign(cam, { fov: (Math.atan(Math.tan(rad(fov / 2)) * tall) * 360) / Math.PI, aspect: (aspect * wide) / tall, near: dist * 0.05, far: dist * 60 });
  cam.updateProjectionMatrix();
  // About 1200 px across the part that was framed.
  const fw = ((f[1] - f[0]) / 2) * o.w, fh = ((f[3] - f[2]) / 2) * o.h;
  let k = (o.px ?? 1200) / Math.max(fw, fh);
  k = Math.min(k, 3600 / (o.w * wide), 3600 / (o.h * tall), Math.sqrt(9e6 / (o.w * wide * o.h * tall)));
  const W = Math.round(o.w * wide * k), H = Math.round(o.h * tall * k);
  renderer.setPixelRatio(1);
  renderer.setScissorTest(false);
  renderer.setSize(W, H, false);
  renderer.toneMappingExposure = 1;
  const take = (ground, shadow) => {
    scene.background = new THREE.Color(ground);
    floor.visible = shadow;
    renderer.render(scene, cam);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const q = c.getContext('2d', { willReadFrequently: true });
    q.drawImage(renderer.domElement, 0, 0);
    return q.getImageData(0, 0, W, H);
  };
  const white = take('#ffffff', false), black = take('#000000', false), shade = take('#ffffff', true);
  scene.overrideMaterial = SOLID;
  const solid = m ? null : take('#ffffff', false);
  scene.overrideMaterial = null;
  scene.remove(piece.root);
  return pack(white, black, shade, solid, W, H, { chain, box: o.part ? [f[0] / wide, f[1] / wide, f[2] / tall, f[3] / tall] : null });
}
/** Turns the three shots into the three parts, cropped to what is there. box: what to frame, -1…1, or the piece itself. */
function pack(white, black, shade, solid, W, H, { chain, box }) {
  const w = white.data, b = black.data, s = shade.data, on = solid?.data;
  const step = (a, z, v) => { const t = Math.max(0, Math.min(1, (v - a) / (z - a))); return t * t * (3 - 2 * t); };
  let x0 = W, x1 = 0, y0 = H, y1 = 0, px0 = W, px1 = 0, py0 = H, py1 = 0;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
    let piece = false, shadow = 255;
    for (let c = 0; c < 3; c++) {
      const t = Math.max(0, Math.min(255, w[i + c] - b[i + c]));
      const sh = w[i + c] > 8 ? Math.min(255, (s[i + c] * 255) / w[i + c]) : 255;
      if (sh < shadow) shadow = sh;
      if (t < 246 || b[i + c] > 8) piece = true;
      w[i + c] = t;
    }
    if (piece && on) {
      // What comes through the piece itself, without the ground beside it.
      const past = on[i], r = Math.max(0, w[i] - past), g = Math.max(0, w[i + 1] - past), l = Math.max(0, w[i + 2] - past), most = Math.max(r, g, l);
      const k = most > 6 ? step(0.1, 0.27, (most - Math.min(r, g, l)) / most) : 0;
      if (k) for (const [c, v] of [r, g, l].entries()) { w[i + c] -= v * k; b[i + c] = Math.min(255, b[i + c] + v * k * 0.95); }
    }
    s[i] = s[i + 1] = s[i + 2] = shadow;
    if (piece || shadow < 250) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (piece) { if (x < px0) px0 = x; if (x > px1) px1 = x; if (y < py0) py0 = y; if (y > py1) py1 = y; }
  }
  if (x1 < x0) return null;
  const pad = 6;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(W - 1, x1 + pad);
  y1 = Math.min(H - 1, y1 + pad);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  // Whatever runs off the picture fades out before its edge.
  const e = Math.round(Math.max(cw, ch) * 0.05), top = chain ? Math.round(ch * 0.2) : y0 > 0 ? 0 : e;
  const L = x0 > 0 ? 0 : e, R = x1 < W - 1 ? 0 : e, B = y1 < H - 1 ? 0 : e;
  const ease = (v) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
  if (L || R || B || top) for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const f = Math.min(L ? ease(x / L) : 1, R ? ease((cw - 1 - x) / R) : 1, B ? ease((ch - 1 - y) / B) : 1, top ? ease(y / top) : 1);
    if (f >= 1) continue;
    const i = ((y + y0) * W + x + x0) * 4;
    for (let c = 0; c < 3; c++) { b[i + c] *= f; w[i + c] = 255 - (255 - w[i + c]) * f; s[i + c] = 255 - (255 - s[i + c]) * f; }
  }
  const out = (img) => {
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    c.getContext('2d').putImageData(img, -x0, -y0);
    return c.toDataURL('image/png');
  };
  const at = box ? [((box[0] + 1) / 2) * W, ((1 - box[3]) / 2) * H, ((box[1] + 1) / 2) * W, ((1 - box[2]) / 2) * H] : [px0, py0, px1 + 1, py1 + 1];
  return { b: out(black), t: out(white), s: out(shade), w: cw, h: ch, box: [(at[0] - x0) / cw, (at[1] - y0) / ch, (at[2] - x0) / cw, (at[3] - y0) / ch].map((v) => Math.max(0, Math.min(1, +v.toFixed(4)))), top: chain };
}
