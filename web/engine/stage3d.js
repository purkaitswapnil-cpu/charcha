// Live 3D for reels: pieces, a gift box and a note card on one set that stays built between frames.
// It stands in for a piece until there is a real photo or clip of it.
import * as THREE from 'three';
import { getStudio, initRenderer } from '/t/scripts/render/lib/studio.js';
import { makeNoise, toTexture } from '/t/scripts/render/lib/textures.js';
import { PRODUCTS } from '/t/scripts/render/products.js';
import { C, SERIF, clamp, ease, inOut, lerp } from './draw.js';

const rad = THREE.MathUtils.degToRad;
/** A smooth curve through three values, at 0, half and 1. */
const through = ([a, b, c], x) => a * 2 * (x - 0.5) * (x - 1) - b * 4 * x * (x - 1) + c * 2 * x * (x - 0.5);
// Linear base colours, measured so that under these lights the ground comes out in the brand's own colours.
const GROUND = { parchment: [0.7865, 0.7925, 0.7621], sage: [0.5548, 0.5803, 0.5249], champagne: [0.6166, 0.5783, 0.4704], blush: [0.6486, 0.5764, 0.5672] };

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
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial());
  floor.receiveShadow = true;
  const key = new THREE.DirectionalLight('#fff8f0', 2.1);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 9;
  key.shadow.blurSamples = 16;
  key.shadow.bias = -0.0004;
  key.shadow.intensity = 0.62;
  const fill = new THREE.DirectionalLight('#eef2ff', 0.45);
  const props = new THREE.Group();
  scene.add(floor, key, key.target, fill, new THREE.HemisphereLight('#fffaf2', '#d8cbbb', 0.55), props);
  return (W = { renderer, scene, floor, key, fill, props, cam: new THREE.PerspectiveCamera(24, 1, 0.05, 2000), grounds: new Map(), w: 0, h: 0 });
}
function ground(name) {
  const w = world();
  if (!w.grounds.has(name)) w.grounds.set(name, new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...GROUND[name]), roughness: 0.92, metalness: 0, envMapIntensity: 0.45 }));
  return w.grounds.get(name);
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
/** A real piece lifted off its sheet, lying on the set: its own pixels and shadow, on our ground. */
export function photo(slug, { src, el, box }) {
  if (flats.get(slug)?.src === src) return;
  const W = el.naturalWidth, H = el.naturalHeight, top = box[1] < 0.045;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const q = cv.getContext('2d');
  q.drawImage(el, 0, 0);
  if (top) {
    const gr = q.createLinearGradient(0, 0, 0, H * 0.16);
    gr.addColorStop(0, '#fff');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    q.fillStyle = gr;
    q.fillRect(0, 0, W, H * 0.16);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const bw = (box[2] - box[0]) * W, bh = (box[3] - box[1]) * H, k = 8 / Math.max(bw, bh);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W * k, H * k).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, toneMapped: false }));
  mesh.position.set((0.5 - (box[0] + box[2]) / 2) * W * k, 0.02, (0.5 - (box[1] + box[3]) / 2) * H * k);
  const holder = new THREE.Group();
  holder.add(mesh);
  const b = corners(new THREE.Box3(new THREE.Vector3((-bw * k) / 2, 0, (-bh * k) / 2), new THREE.Vector3((bw * k) / 2, 0.05, (bh * k) / 2)));
  flats.set(slug, { src, pc: { holder, all: b, detail: b, size: 8, chain: top, flat: true } });
}
/** Takes lifted photos off again (a piece that lost its photos goes back to its model). */
export const clear = () => flats.clear();
/** A piece, centred on its own middle, with the corners of the whole and of its best part. */
function piece(slug) {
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
/** The move's framing, worked out at its start, middle and end so nothing leaves the picture. */
function path(key, pose) {
  if (!framed.has(key)) framed.set(key, [0, 0.5, 1].map((p) => { const o = pose(p); return frameUp(o.points, o); }));
  return framed.get(key);
}

/** Draws the set once. things: Object3Ds with transforms already set. */
function draw(things, { key, pose, p, light, groundName, w, h, centre = [0, 0, 0], extent, push = 1 }) {
  const s = world();
  if (s.w !== w || s.h !== h) {
    s.renderer.setSize(w, h, false);
    s.w = w;
    s.h = h;
  }
  const o = pose(p);
  const f = path(key, pose);
  const t = [0, 1, 2].map((i) => through(f.map((x) => x.t[i]), p)), d = through(f.map((x) => x.d), p) * push;
  s.props.clear();
  s.props.add(...things);
  s.floor.material = ground(groundName);
  s.renderer.toneMappingExposure = 1;
  const kd = extent * 4 + 20, ka = rad(light), ke = rad(52);
  s.key.position.set(centre[0] + Math.sin(ka) * Math.cos(ke) * kd, Math.sin(ke) * kd, centre[2] - Math.cos(ka) * Math.cos(ke) * kd);
  s.key.target.position.set(...centre);
  const sc = extent * 0.95 + 3;
  Object.assign(s.key.shadow.camera, { left: -sc, right: sc, top: sc, bottom: -sc, near: 1, far: kd * 2.5 });
  s.key.shadow.camera.updateProjectionMatrix();
  s.fill.position.set(centre[0] + kd * 0.6, kd * 0.5, centre[2] + kd * 0.5);
  const dir = new THREE.Vector3(Math.sin(o.az) * Math.cos(o.el), Math.sin(o.el), Math.cos(o.az) * Math.cos(o.el));
  const target = new THREE.Vector3(...t);
  s.cam.fov = o.fov;
  s.cam.aspect = w / h;
  s.cam.near = d * 0.05;
  s.cam.far = d * 90;
  s.cam.position.copy(target).addScaledVector(dir, d);
  s.cam.up.set(0, 1, 0);
  s.cam.lookAt(target);
  s.cam.updateProjectionMatrix();
  s.renderer.render(s.scene, s.cam);
  return s.renderer.domElement;
}
const set = (holder, it) => {
  holder.position.set(it.x ?? 0, it.y ?? 0, it.z ?? 0);
  holder.rotation.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0, 'YXZ');
  holder.scale.setScalar(it.s ?? 1);
  return holder;
};
const ndc = (r, w, h) => [(r.x / w) * 2 - 1, ((r.x + r.w) / w) * 2 - 1, 1 - ((r.y + r.h) / h) * 2, 1 - (r.y / h) * 2];
const grow = ([x0, x1, y0, y1], k) => { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; return [cx + (x0 - cx) * k, cx + (x1 - cx) * k, cy + (y0 - cy) * k, cy + (y1 - cy) * k]; };

/* ------------------------------ shots ------------------------------ */

/** Moves. el/az: the camera's height and turn; k: how much of its space the piece fills; it: what the piece itself does. */
const CAMS = {
  macro: { part: 'detail', el: [46, 33], az: [26, -12], k: [0.9, 0.97], light: [-62, 24] },
  sweep: { part: 'all', el: [70, 54], az: [-18, 18], k: [0.86, 0.94], light: [-70, 40] },
  spin: { part: 'all', el: [52, 46], az: [0, 0], k: [0.84, 0.9], light: [-50, 10], it: (p) => ({ ry: lerp(-0.75, 0.6, p) }) },
  low: { part: 'all', el: [30, 24], az: [-34, 20], k: [0.88, 0.94], light: [-40, 50] },
  lay: { part: 'all', el: [84, 70], az: [-13, 12], k: [0.88, 0.98], light: [-70, 40] },
  drift: { part: 'all', el: [76, 84], az: [6, -6], k: [0.84, 0.95], light: [-40, 20], it: (p) => ({ ry: lerp(-0.2, 0.16, p) }) },
  near: { part: 'all', el: [78, 66], az: [10, -8], k: [0.96, 1.08], light: [-60, 20] },
  sway: { part: 'all', el: [80, 76], az: [0, 0], k: [0.9, 0.97], light: [-30, 10], it: (p) => ({ y: 1.1, rz: Math.sin(lerp(-1.5, 1.7, p)) * 0.5, rx: 0.12 }) },
};
/** Moves that suit a piece, in order: a chain can't spin on the floor. */
export const moves = (slug) => (piece(slug).flat ? ['lay', 'drift', 'lay'] : piece(slug).chain ? ['sweep', 'sway', 'macro'] : /bangle|cuff/.test(slug) ? ['low', 'spin', 'sweep'] : /earrings|drops|hoops|studs/.test(slug) ? ['sway', 'sweep', 'macro'] : ['spin', 'sweep', 'low']);

/** One piece in a w × h picture, kept inside `rect` (px). p: 0–1 through the shot. */
export function shot({ slug, cam = 'sweep', ground: g = 'champagne', p, w, h, rect, punch = 0 }) {
  const pc = piece(slug);
  if (pc.flat && !['lay', 'drift', 'near'].includes(cam)) cam = cam === 'macro' ? 'near' : 'lay';
  const o = CAMS[cam];
  const R = ndc(rect, w, h);
  const pose = (x) => {
    const it = o.it?.(x) ?? {};
    const m = matrix(it);
    return { points: pc[o.part].map((c) => c.clone().applyMatrix4(m)), el: rad(lerp(...o.el, x)), az: rad(lerp(...o.az, x)), fov: 24, aspect: w / h, rect: grow(R, lerp(...o.k, x)) };
  };
  return draw([set(pc.holder, o.it?.(p) ?? {})], {
    key: `${slug}|${flats.get(slug)?.src ?? ''}|${cam}|${w}x${h}|${R.map((x) => x.toFixed(2))}`, pose, p, light: lerp(...o.light, p), groundName: g, w, h, extent: Math.max(4, pc.size), push: 1 + 0.09 * punch,
  });
}

const SPOTS = {
  1: [[0, 0]], 2: [[-5, -3.4], [5, 3.4]], 3: [[-5.2, -5.4], [5.2, -4.6], [0, 5.4]], 4: [[-5.2, -6.2], [5.2, -5.6], [-5.2, 5.6], [5.2, 6.4]],
};
/** Several pieces dropping onto one ground. at: when each lands, in seconds. */
export function group({ slugs, ground: g = 'champagne', p, t, at, w, h, rect }) {
  const list = slugs.map((s) => ({ s, pc: piece(s) }));
  // A pendant's chain runs up out of the picture, so those go in the back row.
  const order = [...list].sort((a, b) => b.pc.chain - a.pc.chain);
  // On the right, so a chain doesn't cross the name at the top left.
  const spots = list.length > 1 && order[0].pc.chain ? SPOTS[list.length].map(([x, z]) => [-x, z]) : SPOTS[list.length];
  const home = new Map(order.map((o, i) => [o.s, { x: spots[i][0], z: spots[i][1], s: Math.min(2, Math.max(0.75, 8.6 / o.pc.size)) }]));
  const R = ndc(rect, w, h);
  const pts = list.flatMap(({ s, pc }) => { const m = matrix(home.get(s)); return pc.all.map((c) => c.clone().applyMatrix4(m)); });
  const pose = (x) => ({ points: pts, el: rad(lerp(74, 60, x)), az: rad(lerp(-9, 9, x)), fov: 24, aspect: w / h, rect: grow(R, lerp(0.96, 1.02, x)) });
  const things = list.flatMap(({ s, pc }, i) => {
    const k = clamp((t - at[i] + 0.34) / 0.34);
    if (k <= 0) return [];
    const b = home.get(s), q = 1 - (1 - k) ** 2;
    if (pc.flat) return [set(pc.holder, { ...b, z: b.z + (1 - q) * 18, ry: (1 - q) * 0.4 })];
    return [set(pc.holder, { ...b, y: (1 - q) * 11, ry: (1 - q) * 0.7, rx: (1 - q) * -0.25 })];
  });
  return draw(things, { key: `g${slugs}|${slugs.map((x) => flats.get(x)?.src ?? '')}|${w}x${h}|${R.map((x) => x.toFixed(2))}`, pose, p, light: lerp(-60, 30, p), groundName: g, w, h, extent: 17 });
}

/* ------------------------------ gift box ------------------------------ */

let box = null;
function giftBox() {
  if (box) return box;
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0, envMapIntensity: 0.7, ...o });
  const green = std('#1c4a3f'), inside = std('#123029'), gold = std('#cbb684', { roughness: 0.42, envMapIntensity: 1 });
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
  const q = cv.getContext('2d');
  q.fillStyle = '#d6c69a';
  q.fillRect(0, 0, 1300, 170);
  q.fillStyle = '#173d35';
  q.font = `600 92px ${SERIF}`;
  q.textAlign = 'center';
  q.letterSpacing = '34px';
  q.fillText('WINNIEE', 667, 114);
  const front = new THREE.Mesh(new THREE.BoxGeometry(B.w + 0.12, 1.7, B.d + 0.12), [gold, gold, gold, gold, new THREE.MeshStandardMaterial({ map: toTexture(cv, { wrap: false }), roughness: 0.5 }), gold]);
  front.position.y = B.h * 0.5;
  // Only its sides may show: the middle is cut away by drawing the box's inside over it.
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
  const top = solid(B.w + 0.6, 2.2, B.d + 0.6, green);
  const ribbon = solid(1.7, 2.24, B.d + 0.66, gold);
  lid.add(top, ribbon);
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
  return (box = { B, body, lid, sheets });
}

/** The box, still shut, turning a little. */
export function shut({ ground: g = 'parchment', p, w, h, rect }) {
  const { B, body, lid, sheets } = giftBox();
  sheets.visible = false;
  lid.position.set(0, B.h + 0.55, 0);
  lid.rotation.set(0, 0, 0);
  const R = ndc(rect, w, h);
  const all = corners(new THREE.Box3(new THREE.Vector3(-B.w / 2 - 0.4, 0, -B.d / 2 - 0.4), new THREE.Vector3(B.w / 2 + 0.4, B.h + 4, B.d / 2 + 0.4)));
  const pose = (x) => ({ points: all, el: rad(26), az: rad(lerp(-30, 22, x)), fov: 24, aspect: w / h, rect: R });
  return draw([body, lid], { key: `s|${w}x${h}|${R.map((x) => x.toFixed(2))}`, pose, p, light: lerp(-48, -10, p), groundName: g, w, h, extent: 13, centre: [0, 3, 0] });
}

/** The box opens and the piece rises out of it, facing us. */
export function open({ slug, ground: g = 'champagne', t, p, w, h, rect }) {
  const { B, body, lid, sheets } = giftBox();
  const pc = piece(slug);
  const up = inOut((t - 0.05) / 0.75), rise = inOut((t - 0.45) / 1.1);
  sheets.visible = true;
  lid.position.set(lerp(0, 3.6, up), lerp(B.h + 0.55, 1.6, inOut((t - 0.35) / 0.6)) + Math.sin(Math.PI * up) * 6.5, lerp(0, -10.5, up));
  lid.rotation.set(lerp(0, -0.62, up), lerp(0, 0.2, up), 0);
  const s = Math.min(2.3, Math.max(0.7, 8 / pc.size));
  const it = { y: lerp(0.5, B.h + pc.size * s * 0.5 + 1, rise), z: 0.4, rx: Math.PI / 2 - 0.16, rz: 0, ry: Math.sin(lerp(-1.1, 1.2, p)) * 0.34, s };
  const R = ndc(rect, w, h);
  const round = corners(new THREE.Box3(new THREE.Vector3(-B.w / 2, 0, -B.d / 2), new THREE.Vector3(B.w / 2, B.h, B.d / 2)));
  if (pc.flat) {
    // A real piece lies in front of its box.
    const at = { x: 0, z: B.d / 2 + 5.6, s: 1.05 };
    const m = matrix(at);
    const pts = [...round, new THREE.Vector3(0, B.h + 2.2, -2), ...pc.all.map((c) => c.clone().applyMatrix4(m))];
    const pose = (x) => ({ points: pts, el: rad(lerp(46, 40, x)), az: rad(lerp(-16, -4, x)), fov: 24, aspect: w / h, rect: grow(R, lerp(0.97, 1.02, x)) });
    return draw([body, lid, ...(rise > 0 ? [set(pc.holder, { ...at, z: at.z + (1 - rise) * 16 })] : [])], { key: `bf${slug}|${flats.get(slug).src}|${w}x${h}|${R.map((x) => x.toFixed(2))}`, pose, p, light: lerp(-48, -18, p), groundName: g, w, h, extent: 17, centre: [0, 3, 3] });
  }
  const all = [...round, new THREE.Vector3(0, B.h + pc.size * s + 1.4, 0)];
  const pose = (x) => ({ points: all, el: rad(lerp(27, 22, x)), az: rad(lerp(-20, -7, x)), fov: 24, aspect: w / h, rect: grow(R, lerp(0.97, 1.02, x)) });
  return draw([body, lid, ...(rise > 0 ? [set(pc.holder, it)] : [])], { key: `b${slug}|${w}x${h}|${R.map((x) => x.toFixed(2))}`, pose, p, light: lerp(-48, -18, p), groundName: g, w, h, extent: 15, centre: [0, 4, 0] });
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
  const edge = new THREE.MeshStandardMaterial({ color: '#f4eedf', roughness: 0.9 });
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, envMapIntensity: 0.6 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(13, 0.07, 9), [edge, edge, face, edge, edge, edge]);
  mesh.castShadow = mesh.receiveShadow = true;
  return (card = { cv, tex, mesh, said: null });
}
/** A card being written on, with the piece beside it. lines: already broken; shown: how many letters so far. */
export function note({ slug, lines, size, shown, ground: g = 'champagne', t, p, w, h, rect, pieceAt = 0 }) {
  const c = noteCard();
  const said = `${lines.join('|')}|${size}|${shown}`;
  if (c.said !== said) {
    c.said = said;
    const q = c.cv.getContext('2d');
    q.fillStyle = '#fffcf5';
    q.fillRect(0, 0, 1300, 900);
    q.strokeStyle = '#d6c69a';
    q.lineWidth = 3;
    q.strokeRect(40, 40, 1220, 820);
    q.fillStyle = C.forest;
    q.font = `italic 500 ${size}px ${SERIF}`;
    const lead = size * 1.1;
    let left = shown;
    lines.forEach((l, i) => {
      q.fillText(l.slice(0, Math.max(0, left)), 120, 450 - (lines.length * lead) / 2 + size * 0.8 + i * lead);
      left -= l.length;
    });
    c.tex.needsUpdate = true;
  }
  const pc = piece(slug);
  const s = Math.min(1.7, Math.max(0.6, 7.4 / pc.size));
  const k = clamp((t - pieceAt + 0.36) / 0.36), q = 1 - (1 - k) ** 2;
  const home = { x: 1.4, z: 9.4, s };
  // The card lies over a pendant's chain, so it sits a little higher.
  c.mesh.position.set(0, pc.chain ? 0.5 : 0.06, -1.6);
  c.mesh.rotation.set(pc.chain ? 0.03 : 0, 0.045, 0);
  const R = ndc(rect, w, h);
  const m = matrix(home);
  // A falling chain would cross the words, so a pendant slides in.
  const pts = [...[[-6.6, -6.3], [6.6, -6.3], [-6.6, 3.1], [6.6, 3.1]].map(([x, z]) => new THREE.Vector3(x, 0.4, z)), ...pc.all.map((v) => v.clone().applyMatrix4(m))];
  const pose = (x) => ({ points: pts, el: rad(lerp(74, 62, x)), az: rad(lerp(-7, 7, x)), fov: 24, aspect: w / h, rect: grow(R, lerp(0.97, 1.02, x)) });
  return draw([c.mesh, ...(k > 0 ? [set(pc.holder, pc.chain || pc.flat ? { ...home, z: home.z + (1 - q) * 16 } : { ...home, y: (1 - q) * 9, rx: (1 - q) * -0.2 })] : [])], { key: `n${slug}|${flats.get(slug)?.src ?? ''}|${w}x${h}|${R.map((x) => x.toFixed(2))}`, pose, p, light: lerp(-55, 5, p), groundName: g, w, h, extent: 15, centre: [0, 0, 3] });
}

/** Builds what a reel will need before its first frame. */
export function warm(slugs) {
  world();
  for (const s of slugs) if (has(s)) piece(s);
}
export const chain = (slug) => has(slug) && piece(slug).chain;
export { ease };
