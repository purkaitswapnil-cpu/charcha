// Live 3D: pieces, a gift box and a note card, drawn over whatever is already on the canvas, with their shadow and the
// light through them. Camera moves are fitted to the piece, so any piece can be put into any move.
import * as THREE from 'three';
import { getStudio, initRenderer } from '/t/scripts/render/lib/studio.js';
import { makeNoise } from '/t/scripts/render/lib/textures.js';
import { PRODUCTS } from '/t/scripts/render/products.js';
import { boxPose, cardPose, groupPose, poseOf } from '../shared/poses.js';
import { SERIF, clamp, ease, inOut, lerp } from './draw.js';

const rad = THREE.MathUtils.degToRad;
/* ------------------------------ the set ------------------------------ */

let W = null;
function world() {
  if (W) return W;
  initRenderer(document.createElement('canvas'));
  const { renderer, envTex } = getStudio();
  renderer.setPixelRatio(1);
  const scene = new THREE.Scene();
  scene.environment = envTex;
  scene.environmentIntensity = 0.9;
  // Only its shadow shows: the ground is whatever the piece is drawn over.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#2a1f14', opacity: 0.24, depthWrite: false }));
  floor.receiveShadow = true;
  const key = new THREE.DirectionalLight('#fff8f0', 2.1);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 9;
  key.shadow.blurSamples = 16;
  key.shadow.bias = -0.0004;
  const fill = new THREE.DirectionalLight('#eef2ff', 0.45);
  const props = new THREE.Group();
  scene.add(floor, key, key.target, fill, new THREE.HemisphereLight('#fffaf2', '#d8cbbb', 0.55), props);
  return (W = { renderer, scene, floor, key, fill, props, cam: new THREE.PerspectiveCamera(24, 1, 0.05, 2000), w: 0, h: 0, under: document.createElement('canvas'), tex: null });
}
const boxOf = (obj) => {
  obj.updateWorldMatrix(true, true);
  const box = new THREE.Box3();
  let any = false;
  obj.traverse((o) => {
    if (!o.isMesh || o.userData.noFrame || (!o.visible && o !== obj)) return;
    box.union(new THREE.Box3().setFromObject(o, true));
    any = true;
  });
  return any ? box : new THREE.Box3().setFromObject(obj, true);
};
const corners = (b) => [b.min.x, b.max.x].flatMap((x) => [b.min.y, b.max.y].flatMap((y) => [b.min.z, b.max.z].map((z) => new THREE.Vector3(x, y, z))));

const pieces = new Map(), flats = new Map();
export const has = (slug) => flats.has(slug) || Boolean(PRODUCTS[slug]);
/** One layer of a cut-out photo lying flat: itself, or its shadow multiplied onto what is under it. */
export function flatLayer(img, w, h, shadow) {
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.premultiplyAlpha = !shadow;
  tex.needsUpdate = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, blending: shadow ? THREE.MultiplyBlending : THREE.NormalBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, toneMapped: false }));
  mesh.renderOrder = shadow ? 1 : 2;
  mesh.userData.noFrame = true;
  return mesh;
}
/** A real piece cut out of its photo, lying on the set: its own pixels and shadow, on our ground. */
export function photo(slug, m) {
  if (flats.get(slug)?.src === m.src) return;
  const { W, H, box, top, src } = m;
  const bw = (box[2] - box[0]) * W, bh = (box[3] - box[1]) * H, k = 8 / Math.max(bw, bh);
  const holder = new THREE.Group(), x = (0.5 - (box[0] + box[2]) / 2) * W * k, z = (0.5 - (box[1] + box[3]) / 2) * H * k;
  for (const [img, shadow, y] of [[m.S, true, 0.015], [m.P, false, 0.02]]) {
    if (!img) continue;
    const mesh = flatLayer(img, W * k, H * k, shadow);
    mesh.position.set(x, y, z);
    holder.add(mesh);
  }
  const b = corners(new THREE.Box3(new THREE.Vector3((-bw * k) / 2, 0, (-bh * k) / 2), new THREE.Vector3((bw * k) / 2, 0.05, (bh * k) / 2)));
  flats.set(slug, { src, pc: { holder, all: b, detail: b, size: 8, chain: top, flat: true } });
}
/** Takes real photos off again (a piece that lost its photos goes back to its model). */
export const clear = () => flats.clear();
/** Does light come through it in a colour of its own (amber, rose)? */
const tinted = (root) => {
  let yes = false;
  root.traverse((m) => {
    const t = m.material;
    if (!m.isMesh || !t || !(t.transmission > 0.2)) return;
    const c = (t.attenuationColor ?? t.color), hi = Math.max(c.r, c.g, c.b), lo = Math.min(c.r, c.g, c.b);
    if (hi > 0 && (hi - lo) / hi > 0.12) yes = true;
  });
  return yes;
};
// What a jeweller does on a dark cloth: a light card under tinted resin, so it keeps its colour. Only the resin sees it.
const CARD = { on: false, colour: new THREE.Color('#efe7d8') };
function cardUnder(all, mid) {
  const s = all.getSize(new THREE.Vector3()), c = all.getCenter(new THREE.Vector3()).sub(mid);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(s.x * 1.4 + 2, s.z * 1.4 + 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: CARD.colour, toneMapped: false }));
  m.position.set(c.x, 0.004, c.z);
  m.userData.noFrame = true;
  m.renderOrder = -1;
  m.onBeforeRender = (renderer) => {
    // Drawn into what is seen through the resin, never into the picture itself.
    const inside = CARD.on && renderer.getRenderTarget() !== null;
    m.material.colorWrite = inside;
    m.material.depthWrite = inside;
  };
  return m;
}
/** A piece, centred on its own middle, with the corners of the whole and of its best part. */
function model(slug) {
  if (flats.has(slug)) return flats.get(slug).pc;
  if (!pieces.has(slug)) {
    const p = PRODUCTS[slug]();
    const all = boxOf(p.focus ?? p.root), detail = boxOf(p.detail ?? p.root);
    const mid = all.getCenter(new THREE.Vector3());
    mid.y = 0;
    const holder = new THREE.Group();
    p.root.position.sub(mid);
    holder.add(p.root);
    const shift = (b) => corners(b.clone().translate(mid.clone().negate()));
    const size = all.getSize(new THREE.Vector3());
    if (tinted(p.root)) holder.add(cardUnder(all, mid));
    pieces.set(slug, { holder, all: shift(all), detail: shift(detail), size: Math.max(size.x, size.z), chain: Boolean(p.focus && boxOf(p.root).min.z < all.min.z - 3) });
  }
  return pieces.get(slug);
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3();
const matrix = ({ x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1 }) => M.compose(P3.set(x, y, z), Q.setFromEuler(EU.set(rx, ry, rz, 'YXZ')), S3.setScalar(s)).clone();

/** Where the camera must be for `points` to fill `rect` (−1…1) from a direction. */
function frameUp(points, { el, az, fov, aspect, rect }) {
  const { cam } = world();
  cam.fov = fov;
  cam.aspect = aspect;
  cam.near = 0.05;
  cam.far = 4000;
  cam.updateProjectionMatrix();
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  const target = points.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(points.length);
  let dist = 60;
  const right = new THREE.Vector3(), up = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    cam.position.copy(target).addScaledVector(dir, dist);
    cam.up.set(0, 1, 0);
    cam.lookAt(target);
    cam.updateMatrixWorld(true);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const c of points) {
      const p = c.clone().project(cam);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    dist *= Math.max((x1 - x0) / (rect[1] - rect[0]), (y1 - y0) / (rect[3] - rect[2]));
    right.setFromMatrixColumn(cam.matrixWorld, 0);
    up.setFromMatrixColumn(cam.matrixWorld, 1);
    const hh = Math.tan(rad(fov / 2)) * dist;
    target.addScaledVector(right, ((x0 + x1) / 2 - (rect[0] + rect[1]) / 2) * hh * aspect).addScaledVector(up, ((y0 + y1) / 2 - (rect[2] + rect[3]) / 2) * hh);
  }
  return { t: target.toArray(), d: dist };
}
const framed = new Map();
/** A smooth curve through evenly spaced values. */
function along(v, x) {
  const n = v.length - 1, u = Math.min(n - 1e-6, Math.max(0, x * n)), i = Math.floor(u), t = u - i;
  const a = v[Math.max(0, i - 1)], b = v[i], c = v[i + 1], d = v[Math.min(n, i + 2)];
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
}
/** The move's framing, worked out along its way, so nothing leaves the picture. */
function path(key, pose) {
  if (!framed.has(key)) {
    if (framed.size > 600) framed.clear();
    framed.set(key, [0, 0.25, 0.5, 0.75, 1].map((p) => { const o = pose(p); return frameUp(o.points, o); }));
  }
  return framed.get(key);
}

/** The part of the canvas a drawing may touch: its box and room for its shadow. */
function regionOf(g, r, bleed) {
  const W = g.canvas.width, H = g.canvas.height;
  const x0 = Math.max(0, Math.floor(r.x - r.w * bleed)), y0 = Math.max(0, Math.floor(r.y - r.h * bleed));
  const x1 = Math.min(W, Math.ceil(r.x + r.w * (1 + bleed))), y1 = Math.min(H, Math.ceil(r.y + r.h * (1 + bleed)));
  return { x: x0, y: y0, w: Math.max(2, x1 - x0), h: Math.max(2, y1 - y0) };
}
let fadeC = null;
/** Draws the set over what is on the canvas. r: the box to stay in, in canvas pixels. */
function draw(g, r, things, { key, pose, p, light, centre = [0, 0, 0], extent, push = 1, bleed = 0.3, alpha = 1, shadow = 0.24, roll = 0, fadeTop = false, whole = false, card = false }) {
  const s = world();
  const W = g.canvas.width, H = g.canvas.height;
  const q = whole ? { x: 0, y: 0, w: W, h: H } : regionOf(g, r, bleed);
  // A studio photo in between may have changed its size.
  const el0 = s.renderer.domElement;
  if (s.w < q.w || s.h < q.h || el0.width !== s.w || el0.height !== s.h) {
    s.w = Math.max(s.w, q.w, W);
    s.h = Math.max(s.h, q.h, H);
    s.renderer.setSize(s.w, s.h, false);
  }
  // What is already there becomes the backdrop, so shadows and resin sit on it.
  if (s.under.width !== q.w || s.under.height !== q.h) {
    s.under.width = q.w;
    s.under.height = q.h;
    s.tex?.dispose();
    s.tex = new THREE.CanvasTexture(s.under);
    s.tex.colorSpace = THREE.SRGBColorSpace;
    s.tex.generateMipmaps = false;
    s.tex.minFilter = THREE.LinearFilter;
  }
  const u = s.under.getContext('2d', { willReadFrequently: true });
  u.globalCompositeOperation = 'copy';
  u.drawImage(g.canvas, q.x, q.y, q.w, q.h, 0, 0, q.w, q.h);
  s.tex.needsUpdate = true;
  s.scene.background = s.tex;
  // A dark ground under tinted resin: the card goes in.
  const at = u.getImageData(Math.max(0, Math.round(r.x - q.x + r.w * 0.3)), Math.max(0, Math.round(r.y - q.y + r.h * 0.3)), Math.max(1, Math.round(r.w * 0.4)), Math.max(1, Math.round(r.h * 0.4))).data;
  let lum = 0;
  for (let i = 0; i < at.length; i += 16) lum += 0.2126 * at[i] + 0.7152 * at[i + 1] + 0.0722 * at[i + 2];
  CARD.on = card || lum / (at.length / 16) / 255 < 0.5;

  const R = [((r.x - q.x) / q.w) * 2 - 1, ((r.x + r.w - q.x) / q.w) * 2 - 1, 1 - ((r.y + r.h - q.y) / q.h) * 2, 1 - ((r.y - q.y) / q.h) * 2];
  const full = (x) => { const o = pose(x); return { ...o, fov: 24, aspect: q.w / q.h, rect: grow(R, o.k) }; };
  const f = path(`${key}|${q.w}x${q.h}|${R.map((v) => v.toFixed(3))}`, full);
  const o = full(p);
  const t = [0, 1, 2].map((i) => along(f.map((v) => v.t[i]), p)), d = along(f.map((v) => v.d), p) * push;
  s.props.clear();
  s.props.add(...things);
  s.floor.material.opacity = shadow;
  s.floor.visible = shadow > 0.001;
  const kd = extent * 4 + 20, ka = rad(light), ke = rad(52);
  s.key.position.set(centre[0] + Math.sin(ka) * Math.cos(ke) * kd, Math.sin(ke) * kd, centre[2] - Math.cos(ka) * Math.cos(ke) * kd);
  s.key.target.position.set(...centre);
  const sc = extent * 0.95 + 3;
  Object.assign(s.key.shadow.camera, { left: -sc, right: sc, top: sc, bottom: -sc, near: 1, far: kd * 2.5 });
  s.key.shadow.camera.updateProjectionMatrix();
  s.fill.position.set(centre[0] + kd * 0.6, kd * 0.5, centre[2] + kd * 0.5);
  const dir = new THREE.Vector3(Math.sin(o.az) * Math.cos(o.el), Math.sin(o.el), Math.cos(o.az) * Math.cos(o.el));
  const target = new THREE.Vector3(...t);
  s.cam.fov = 24;
  s.cam.aspect = q.w / q.h;
  s.cam.near = d * 0.05;
  s.cam.far = d * 90;
  s.cam.position.copy(target).addScaledVector(dir, d);
  s.cam.up.set(0, 1, 0);
  s.cam.lookAt(target);
  if (roll) s.cam.rotateZ(roll);
  s.cam.updateProjectionMatrix();
  // The picture uses the canvas's lower left corner.
  s.renderer.setViewport(0, 0, q.w, q.h);
  s.renderer.setScissor(0, 0, q.w, q.h);
  s.renderer.setScissorTest(true);
  s.renderer.render(s.scene, s.cam);
  s.renderer.setScissorTest(false);
  g.save();
  g.globalAlpha *= alpha;
  g.drawImage(s.renderer.domElement, 0, s.h - q.h, q.w, q.h, q.x, q.y, q.w, q.h);
  g.restore();
  // A chain fades out above its box instead of running through the words there.
  if (fadeTop && r.y > 230 * (W / 1080) && r.y > q.y) {
    const band = 120 * (W / 1080), h = Math.ceil(r.y - q.y + band * 0.25);
    fadeC ??= document.createElement('canvas');
    if (fadeC.width !== q.w || fadeC.height < h) { fadeC.width = q.w; fadeC.height = h; }
    const c = fadeC.getContext('2d');
    c.globalCompositeOperation = 'copy';
    c.drawImage(s.under, 0, 0, q.w, h, 0, 0, q.w, h);
    c.globalCompositeOperation = 'destination-in';
    const gr = c.createLinearGradient(0, h - band, 0, h);
    gr.addColorStop(0, '#000');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gr;
    c.fillRect(0, 0, q.w, fadeC.height);
    g.drawImage(fadeC, 0, 0, q.w, h, q.x, q.y, q.w, h);
  }
}
const set = (holder, it) => {
  holder.position.set(it.x ?? 0, it.y ?? 0, it.z ?? 0);
  holder.rotation.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0, 'YXZ');
  holder.scale.setScalar(it.s ?? 1);
  return holder;
};
const grow = ([x0, x1, y0, y1], k) => { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; return [cx + (x0 - cx) * k, cx + (x1 - cx) * k, cy + (y0 - cy) * k, cy + (y1 - cy) * k]; };

/* ------------------------------ shots ------------------------------ */

/** One piece. r: its box on the canvas in pixels; p: 0–1 through the move. */
export function piece(g, r, { slug, move = 'sweep', pose = null, p, punch = 0, alpha = 1, shadow = 0.24, roll = 0, fadeTop = true, bleed, card = false }) {
  const pc = model(slug);
  const o = poseOf(move, pose);
  const at = (pair, x, def = 0) => (pair ? lerp(pair[0], pair[1], x) : def);
  const turn = o.ry ? Math.abs(o.ry[1] - o.ry[0]) : 0;
  // A photo lying flat only turns on the table: tipped, it would show it is flat.
  const tip = pc.flat ? 0.15 : 1;
  const it = (x) => ({ y: pc.flat ? 0 : at(o.y, x), ry: rad(at(o.ry, x)), rz: tip * (o.rz ? rad(at(o.rz, x)) : o.swing ? Math.sin(lerp(-1.5, 1.7, x)) * rad(o.swing) : 0), rx: tip * rad(o.rx ?? 0) });
  // Right round: framed on the circle it sweeps, so it doesn't breathe.
  const pts = turn > 100 ? ring(pc[o.part] ?? pc.all) : pc[o.part] ?? pc.all;
  const el = (x) => rad(pc.flat ? Math.max(62, at(o.el, x, 66)) : at(o.el, x, 66));
  const pose3 = (x) => {
    const m = matrix(turn > 100 ? { ...it(x), ry: 0 } : it(x));
    return { points: pts.map((c) => c.clone().applyMatrix4(m)), el: el(x), az: rad(at(o.az, x)), k: at(o.k, x, 0.9) };
  };
  draw(g, r, [set(pc.holder, it(p))], { key: `${slug}|${flats.get(slug)?.src ?? ''}|${JSON.stringify(o)}`, pose: pose3, p, light: at(o.light, p, -45), extent: Math.max(4, pc.size), push: 1 + 0.09 * punch, alpha, shadow, roll, fadeTop: fadeTop && (pc.chain || o.part === 'detail'), bleed, card });
}
const ring = (pts) => {
  const R = Math.max(...pts.map((p) => Math.hypot(p.x, p.z))), ys = pts.map((p) => p.y);
  return [Math.min(...ys), Math.max(...ys)].flatMap((y) => Array.from({ length: 12 }, (_, i) => new THREE.Vector3(Math.cos((i / 12) * Math.PI * 2) * R, y, Math.sin((i / 12) * Math.PI * 2) * R)));
};

const SPOTS = {
  1: [[0, 0]], 2: [[-5, -3.4], [5, 3.4]], 3: [[-5.2, -5.4], [5.2, -4.6], [0, 5.4]], 4: [[-5.2, -6.2], [5.2, -5.6], [-5.2, 5.6], [5.2, 6.4]],
  5: [[-5.4, -9.4], [5.4, -8.8], [0, 0], [-5.4, 8.8], [5.4, 9.4]], 6: [[-5.4, -9.4], [5.4, -8.8], [-5.2, 0.2], [5.2, 0.8], [-5.4, 9.6], [5.4, 10.2]],
};
/** Several pieces landing on one ground. at: when each lands, in seconds. */
export function group(g, r, { slugs, pose = null, p, t, at, alpha = 1, shadow = 0.24, roll = 0, card = false }) {
  const list = slugs.map((s, i) => ({ s, i, pc: model(s) }));
  if (!list.length) return;
  // A pendant's chain runs up out of the picture, so those go in the back row, on the right, clear of a name at the top left.
  const order = [...list].sort((a, b) => b.pc.chain - a.pc.chain);
  const spots = list.length > 1 && order[0].pc.chain ? SPOTS[list.length].map(([x, z]) => [-x, z]) : SPOTS[list.length];
  const home = new Map(order.map((o, i) => [o.i, { x: spots[i][0], z: spots[i][1], s: Math.min(2, Math.max(0.75, 8.6 / o.pc.size)) }]));
  const pts = list.flatMap(({ i, pc }) => { const m = matrix(home.get(i)); return pc.all.map((c) => c.clone().applyMatrix4(m)); });
  const o = groupPose(pose);
  const pose3 = (x) => ({ points: pts, el: rad(Math.max(list.some((v) => v.pc.flat) ? 58 : 5, lerp(...o.el, x))), az: rad(lerp(...o.az, x)), k: lerp(...o.k, x) });
  const seen = new Set();
  const things = list.flatMap(({ s, i, pc }) => {
    const k = clamp((t - at[i] + 0.34) / 0.34);
    // The same piece twice would move the first one.
    if (k <= 0 || seen.has(s)) return [];
    seen.add(s);
    const b = home.get(i), q = 1 - (1 - k) ** 2;
    if (pc.flat) return [set(pc.holder, { ...b, z: b.z + (1 - q) * 18, ry: (1 - q) * 0.4 })];
    return [set(pc.holder, { ...b, y: (1 - q) * 11, ry: (1 - q) * 0.7, rx: (1 - q) * -0.25 })];
  });
  draw(g, r, things, { key: `g${slugs}|${slugs.map((x) => flats.get(x)?.src ?? '')}|${JSON.stringify(o)}`, pose: pose3, p, light: lerp(...o.light, p), extent: list.length > 4 ? 22 : 17, alpha, shadow, roll, card, whole: true, fadeTop: list.some((v) => v.pc.chain) });
}

/* ------------------------------ gift box ------------------------------ */

let box = null;
function giftBox({ colour = '#173d35', ribbon = '#d6c9a9', name = 'WINNIEE', ink = '#173d35', font = SERIF }) {
  if (!box) {
    const std = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, envMapIntensity: 0.7, ...o });
    const green = std(), inside = std(), gold = std({ roughness: 0.42, envMapIntensity: 1 });
    const solid = (w, h, d, m) => { const x = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); x.castShadow = x.receiveShadow = true; return x; };
    const B = { w: 13, h: 5.6, d: 10, t: 0.28 };
    const body = new THREE.Group();
    const side = (w, d, x, z) => { const m = solid(w, B.h, d, green); m.position.set(x, B.h / 2, z); body.add(m); };
    side(B.w, B.t, 0, B.d / 2 - B.t / 2);
    side(B.w, B.t, 0, -B.d / 2 + B.t / 2);
    side(B.t, B.d, B.w / 2 - B.t / 2, 0);
    side(B.t, B.d, -B.w / 2 + B.t / 2, 0);
    const base = solid(B.w - 0.6, 0.3, B.d - 0.6, inside);
    base.position.y = 0.2;
    body.add(base);
    // A band with the name, round the front and sides.
    const cv = document.createElement('canvas');
    cv.width = 1300;
    cv.height = 170;
    const label = new THREE.CanvasTexture(cv);
    label.colorSpace = THREE.SRGBColorSpace;
    const front = new THREE.Mesh(new THREE.BoxGeometry(B.w + 0.12, 1.7, B.d + 0.12), [gold, gold, gold, gold, new THREE.MeshStandardMaterial({ map: label, roughness: 0.5 }), gold]);
    front.position.y = B.h * 0.5;
    // Only its sides may show.
    front.geometry.groups = front.geometry.groups.filter((x) => x.materialIndex !== 2 && x.materialIndex !== 3);
    body.add(front);
    // Tissue: crumpled sheets round the rim.
    const n = makeNoise(5), sheets = new THREE.Group();
    body.add(sheets);
    const paper = new THREE.MeshStandardMaterial({ color: '#fbf7ee', roughness: 0.95, side: THREE.DoubleSide, envMapIntensity: 0.5 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const geo = new THREE.PlaneGeometry(5, 3.2, 14, 10);
      const pos = geo.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        const x = pos.getX(j), y = pos.getY(j);
        pos.setZ(j, (n(x * 0.45 + i * 3, y * 0.4) - 0.5) * 1.7);
        pos.setY(j, y + (n(x * 0.8 + i * 7, 4) - 0.5) * 1.3 * (y > 0 ? 1 : 0));
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, paper);
      m.castShadow = m.receiveShadow = true;
      m.position.set(Math.cos(a) * B.w * 0.33, B.h - 0.25 + (i % 3) * 0.22, Math.sin(a) * B.d * 0.3);
      m.rotation.set(0.3, Math.PI / 2 - a, (i % 5 - 2) * 0.12, 'YXZ');
      sheets.add(m);
    }
    const lid = new THREE.Group();
    lid.add(solid(B.w + 0.6, 2.2, B.d + 0.6, green), solid(1.7, 2.24, B.d + 0.66, gold));
    for (const s of [-1, 1]) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.3, 14, 40), gold);
      loop.scale.set(1.25, 0.72, 1.4);
      loop.position.set(s * 1.35, 1.75, 0);
      loop.rotation.z = s * -0.35;
      loop.castShadow = true;
      lid.add(loop);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 16), gold);
    knot.position.y = 1.4;
    knot.castShadow = true;
    lid.add(knot);
    box = { B, body, lid, sheets, green, inside, gold, cv, label, said: null };
  }
  const said = [colour, ribbon, name, ink, font].join('|');
  if (box.said !== said) {
    box.said = said;
    box.green.color.set(colour).multiplyScalar(1.15);
    box.inside.color.set(colour).multiplyScalar(0.6);
    box.gold.color.set(ribbon);
    const q = box.cv.getContext('2d');
    q.fillStyle = ribbon;
    q.fillRect(0, 0, 1300, 170);
    q.fillStyle = ink;
    q.textAlign = 'center';
    q.letterSpacing = '34px';
    let size = 92;
    do { q.font = `600 ${size}px ${font}`; size -= 4; } while (q.measureText(name).width > 1180 && size > 20);
    q.fillText(name, 667, 85 + size * 0.36);
    box.label.needsUpdate = true;
  }
  return box;
}
/** The gift box: shut and turning, or opening with the piece rising out of it, facing us. */
export function gift(g, r, { slug = null, open = true, pose = null, look = {}, t, p, alpha = 1, shadow = 0.24, roll = 0 }) {
  const { B, body, lid, sheets } = giftBox(look);
  const pc = slug ? model(slug) : null;
  const o = boxPose(open, pc?.flat, pose);
  const view = (pts) => (x) => ({ points: pts, el: rad(lerp(...o.el, x)), az: rad(lerp(...o.az, x)), k: lerp(...o.k, x) });
  const opt = { p, light: lerp(...o.light, p), alpha, shadow, roll, bleed: 0.22 };
  if (!open) {
    sheets.visible = false;
    lid.position.set(0, B.h + 0.55, 0);
    lid.rotation.set(0, 0, 0);
    const all = corners(new THREE.Box3(new THREE.Vector3(-B.w / 2 - 0.4, 0, -B.d / 2 - 0.4), new THREE.Vector3(B.w / 2 + 0.4, B.h + 4, B.d / 2 + 0.4)));
    return draw(g, r, [body, lid], { key: `s|${JSON.stringify(o)}`, pose: view(all), extent: 13, centre: [0, 3, 0], ...opt });
  }
  const up = inOut((t - 0.05) / 0.75), rise = inOut((t - 0.45) / 1.1);
  sheets.visible = true;
  lid.position.set(lerp(0, 3.6, up), lerp(B.h + 0.55, 1.6, inOut((t - 0.35) / 0.6)) + Math.sin(Math.PI * up) * 6.5, lerp(0, -10.5, up));
  lid.rotation.set(lerp(0, -0.62, up), lerp(0, 0.2, up), 0);
  const round = corners(new THREE.Box3(new THREE.Vector3(-B.w / 2, 0, -B.d / 2), new THREE.Vector3(B.w / 2, B.h, B.d / 2)));
  if (!pc) return draw(g, r, [body, lid], { key: `o|${JSON.stringify(o)}`, pose: view([...round, new THREE.Vector3(0, B.h + 4, 0)]), extent: 15, centre: [0, 4, 0], ...opt });
  if (pc.flat) {
    // A real piece lies in front of its box.
    const at = { x: 0, z: B.d / 2 + 5.6, s: 1.05 };
    const m = matrix(at);
    return draw(g, r, [body, lid, ...(rise > 0 ? [set(pc.holder, { ...at, z: at.z + (1 - rise) * 16 })] : [])], { key: `bf${slug}|${flats.get(slug).src}|${JSON.stringify(o)}`, pose: view([...round, new THREE.Vector3(0, B.h + 2.2, -2), ...pc.all.map((c) => c.clone().applyMatrix4(m))]), extent: 17, centre: [0, 3, 3], ...opt });
  }
  const s = Math.min(2.3, Math.max(0.7, 8 / pc.size));
  const it = { y: lerp(0.5, B.h + pc.size * s * 0.5 + 1, rise), z: 0.4, rx: Math.PI / 2 - 0.16, rz: 0, ry: Math.sin(lerp(-1.1, 1.2, p)) * 0.34, s };
  draw(g, r, [body, lid, ...(rise > 0 ? [set(pc.holder, it)] : [])], { key: `b${slug}|${JSON.stringify(o)}`, pose: view([...round, new THREE.Vector3(0, B.h + pc.size * s + 1.4, 0)]), extent: 15, centre: [0, 4, 0], fadeTop: pc.chain, ...opt });
}

/* ------------------------------ note card ------------------------------ */

let card = null;
function noteCard() {
  if (card) return card;
  const cv = document.createElement('canvas');
  cv.width = 1300;
  cv.height = 900;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const rim = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, envMapIntensity: 0.6 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(13, 0.07, 9), [rim, rim, face, rim, rim, rim]);
  mesh.castShadow = mesh.receiveShadow = true;
  return (card = { cv, tex, mesh, rim, said: null });
}
/** A card being written on, with a piece beside it. lines: already broken; shown: how many letters so far; font: a CSS font at 1px. */
export function note(g, r, { slug = null, lines, size, shown, font, ink, paper, edge, pose = null, t, p, pieceAt = 0, alpha = 1, shadow = 0.24, roll = 0 }) {
  const c = noteCard();
  const said = `${lines.join('|')}|${size}|${shown}|${font('1')}|${ink}|${paper}|${edge}`;
  if (c.said !== said) {
    c.said = said;
    const q = c.cv.getContext('2d');
    q.fillStyle = paper;
    q.fillRect(0, 0, 1300, 900);
    q.strokeStyle = edge;
    q.lineWidth = 3;
    q.strokeRect(40, 40, 1220, 820);
    q.fillStyle = ink;
    q.font = font(size);
    const lead = size * 1.1;
    let left = shown;
    lines.forEach((l, i) => {
      q.fillText(l.slice(0, Math.max(0, left)), 120, 450 - (lines.length * lead) / 2 + size * 0.8 + i * lead);
      left -= l.length;
    });
    c.rim.color.set(paper);
    c.tex.needsUpdate = true;
  }
  const pc = slug ? model(slug) : null;
  const o = cardPose(pose);
  const s = pc ? Math.min(1.7, Math.max(0.6, 7.4 / pc.size)) : 1;
  const k = clamp((t - pieceAt + 0.36) / 0.36), q = 1 - (1 - k) ** 2;
  const home = { x: 1.4, z: 9.4, s };
  // The card lies over a pendant's chain, so it sits a little higher.
  c.mesh.position.set(0, pc?.chain ? 0.5 : 0.06, -1.6);
  c.mesh.rotation.set(pc?.chain ? 0.03 : 0, 0.045, 0);
  const pts = [[-6.6, -6.3], [6.6, -6.3], [-6.6, 3.1], [6.6, 3.1]].map(([x, z]) => new THREE.Vector3(x, 0.4, z));
  if (pc) { const m = matrix(home); pts.push(...pc.all.map((v) => v.clone().applyMatrix4(m))); }
  const pose3 = (x) => ({ points: pts, el: rad(lerp(...o.el, x)), az: rad(lerp(...o.az, x)), k: lerp(...o.k, x) });
  // A falling chain would cross the words, so a pendant slides in.
  draw(g, r, [c.mesh, ...(pc && k > 0 ? [set(pc.holder, pc.chain || pc.flat ? { ...home, z: home.z + (1 - q) * 16 } : { ...home, y: (1 - q) * 9, rx: (1 - q) * -0.2 })] : [])], { key: `n${slug}|${flats.get(slug)?.src ?? ''}|${JSON.stringify(o)}`, pose: pose3, p, light: lerp(...o.light, p), extent: 15, centre: [0, 0, 3], alpha, shadow, roll, whole: true });
}

/** Builds what will be needed before the first frame. */
export function warm(slugs) {
  world();
  for (const s of slugs) if (has(s)) model(s);
}
export const isWarm = (slug) => flats.has(slug) || pieces.has(slug);
export const chain = (slug) => has(slug) && model(slug).chain;
export const flat = (slug) => flats.has(slug);
/** The set's name for a piece's own best moves. */
export const moves = (slug) => (model(slug).flat ? ['lay', 'drift', 'near'] : model(slug).chain ? ['sweep', 'sway', 'macro'] : /bangle|cuff/.test(slug) ? ['low', 'spin', 'sweep'] : /earrings|drops|hoops|studs/.test(slug) ? ['sway', 'sweep', 'macro'] : ['spin', 'sweep', 'low']);
export { ease };
