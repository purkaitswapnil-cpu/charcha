// The product-reel engine. A recipe (see director.js) becomes frames on the laptop's graphics chip, and the frames
// become H.264 video in the browser itself (WebCodecs), many times faster than drawing and copying each picture out.
// Layers: scene3d (a phone photo as a 3D set with products in it), ground, photo, product (a cut-out), text, shape,
// fx (particles). On top: camera moves, motion blur, beat effects (flash, punch, shake…), 34 changes between shots.
import { QUAD_VS, SPRITE_VS, SPRITE_FS, POST_FS, TRANS_FS, COPY_FS } from './shaders.js';
import { source as groundSource } from './grounds.js';
import { Stage3D } from './scene3d.js';
import { FONTS, LOOKS, rgb } from './library.js';
import { pose, camAt, parallax, timeline, at as whenAt, wobble, clamp, ease } from './motion.js';

export const TRANS = {
  fade: 1, flash: 2, whip: 3, zoom: 4, spin: 5, iris: 6, wipe: 7, dissolve: 8, heart: 9, glitch: 10, push: 11, blinds: 12, doors: 13, ripple: 14, pixel: 15, blur: 16,
  zoomout: 17, squeeze: 18, flip: 19, cube: 20, shutter: 21, burn: 22, leak: 23, slices: 24, kaleido: 25, stretch: 26, swirl: 27, mosaic: 28, split: 29, bounce: 30, luma: 31, pull: 32, dip: 33, rgbwhip: 34,
};
const DIRS = { l: [1, 0], r: [-1, 0], u: [0, -1], d: [0, 1] };
const col3 = (h) => rgb(h ?? '#000000').map((v) => v / 255);
const lerp = (a, b, t) => a + (b - a) * t;

/* ------------------------------ the graphics chip ------------------------------ */

function program(gl, vs, fs) {
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Shader: ${gl.getShaderInfoLog(s)}`);
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Program: ${gl.getProgramInfoLog(p)}`);
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}

function upload(gl, src, mip = true) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return { t, w: src.width, h: src.height };
}

function target(gl, w, h) {
  const t = gl.createTexture(), levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  return { t, f, w, h };
}

/* ------------------------------ pictures drawn once ------------------------------ */

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(2, Math.ceil(w)); c.height = Math.max(2, Math.ceil(h)); return c; };

/** A white (or any colour) edge round a cut-out, like a sticker. */
export function edge(src, px, colour = '#ffffff', shadow = true) {
  const blank = () => canvasOf(src.width, src.height);
  const tint = (from, col) => { const c = blank(), s = c.getContext('2d'); s.drawImage(from, 0, 0); s.globalCompositeOperation = 'source-in'; s.fillStyle = col; s.fillRect(0, 0, c.width, c.height); return c; };
  const solid = tint(src, colour), ring = blank(), r = ring.getContext('2d');
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; r.drawImage(solid, Math.cos(a) * px, Math.sin(a) * px); }
  r.drawImage(solid, 0, 0);
  const out = blank(), g = out.getContext('2d');
  if (shadow) { g.save(); g.filter = `blur(${Math.round(px * 0.8)}px)`; g.globalAlpha = 0.28; g.drawImage(tint(ring, '#000000'), px * 0.35, px * 0.7); g.restore(); }
  g.drawImage(ring, 0, 0);
  g.drawImage(src, 0, 0);
  return out;
}

/** Particles and sparkles: one sheet of small white shapes, 8 × 8 cells. */
const SHAPES = ['bokeh', 'petal', 'heart', 'glint', 'confetti', 'snow', 'bubble', 'leaf', 'z', 'puff', 'dot', 'star', 'note', 'drop', 'ring', 'flower'];
function sheetOfShapes() {
  const N = 128, c = canvasOf(N * 8, N * 8), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.strokeStyle = '#fff';
  SHAPES.forEach((s, i) => {
    g.save(); g.translate((i % 8) * N + N / 2, Math.floor(i / 8) * N + N / 2);
    const r = N * 0.42;
    switch (s) {
      case 'bokeh': { const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.75, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.92, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); break; }
      case 'petal': g.beginPath(); g.moveTo(0, -r); g.bezierCurveTo(r * 0.8, -r * 0.5, r * 0.6, r * 0.7, 0, r); g.bezierCurveTo(-r * 0.6, r * 0.7, -r * 0.8, -r * 0.5, 0, -r); g.fill(); break;
      case 'heart': g.beginPath(); g.moveTo(0, r * 0.9); g.bezierCurveTo(-r * 1.2, 0, -r * 0.7, -r, 0, -r * 0.35); g.bezierCurveTo(r * 0.7, -r, r * 1.2, 0, 0, r * 0.9); g.fill(); break;
      case 'glint': { const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.15, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.fillStyle = '#fff'; for (const a of [0, Math.PI / 2]) { g.save(); g.rotate(a); g.beginPath(); g.moveTo(-r, 0); g.quadraticCurveTo(0, -r * 0.06, r, 0); g.quadraticCurveTo(0, r * 0.06, -r, 0); g.fill(); g.restore(); } break; }
      case 'confetti': g.fillRect(-r * 0.35, -r * 0.7, r * 0.7, r * 1.4); break;
      case 'snow': g.lineWidth = r * 0.12; g.lineCap = 'round'; for (let k = 0; k < 6; k++) { g.save(); g.rotate((k * Math.PI) / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r); g.stroke(); g.restore(); } break;
      case 'bubble': g.lineWidth = r * 0.1; g.beginPath(); g.arc(0, 0, r * 0.85, 0, 7); g.stroke(); break;
      case 'leaf': g.beginPath(); g.moveTo(0, -r); g.quadraticCurveTo(r, 0, 0, r); g.quadraticCurveTo(-r, 0, 0, -r); g.fill(); break;
      case 'z': g.font = `900 ${r * 1.8}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('z', 0, 0); break;
      case 'puff': { const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); break; }
      case 'dot': g.beginPath(); g.arc(0, 0, r * 0.5, 0, 7); g.fill(); break;
      case 'star': g.beginPath(); for (let k = 0; k < 10; k++) { const rr = k % 2 ? r * 0.42 : r, a = -Math.PI / 2 + (k * Math.PI) / 5; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.closePath(); g.fill(); break;
      case 'note': g.beginPath(); g.ellipse(-r * 0.25, r * 0.5, r * 0.32, r * 0.24, -0.4, 0, 7); g.fill(); g.fillRect(r * 0.02, -r * 0.8, r * 0.12, r * 1.35); break;
      case 'drop': g.beginPath(); g.moveTo(0, -r); g.quadraticCurveTo(r * 0.8, r * 0.2, 0, r * 0.8); g.quadraticCurveTo(-r * 0.8, r * 0.2, 0, -r); g.fill(); break;
      case 'ring': g.lineWidth = r * 0.22; g.beginPath(); g.arc(0, 0, r * 0.7, 0, 7); g.stroke(); break;
      case 'flower': for (let k = 0; k < 5; k++) { g.save(); g.rotate((k * 2 * Math.PI) / 5); g.beginPath(); g.ellipse(0, -r * 0.5, r * 0.3, r * 0.48, 0, 0, 7); g.fill(); g.restore(); } break;
      default: break;
    }
    g.restore();
  });
  return c;
}
const shapeUv = (name) => { const i = Math.max(0, SHAPES.indexOf(name)); return [(i % 8) / 8, Math.floor(i / 8) / 8, (i % 8 + 1) / 8, (Math.floor(i / 8) + 1) / 8]; };

/** Words laid out on a canvas. Returns { canvas, units: [{ x0, y0, x1, y1 }] } in canvas pixels. */
function wordsCanvas(L, W) {
  const f = FONTS[L.font] ?? FONTS.jost, px = (L.size ?? 0.07) * W, lh = px * (L.lh ?? 1.14), pad = px * (L.style === 'plain' || !L.style ? 0.3 : 0.55);
  const font = `${L.italic || f.style === 'italic' ? 'italic ' : ''}${L.weight ?? (f.weight?.split(' ').pop() ?? 400)} ${px}px "${f.family}"`;
  const m = canvasOf(8, 8).getContext('2d');
  m.font = font;
  const text = L.upper ? String(L.text).toUpperCase() : String(L.text);
  const maxw = (L.maxw ?? 0.84) * W - pad * 2, space = m.measureText(' ').width, lines = [];
  for (const para of text.split('\n')) {
    let cur = [], width = 0;
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const ww = m.measureText(w).width + (L.track ?? 0) * px * w.length;
      if (cur.length && width + space + ww > maxw) { lines.push({ words: cur, width }); cur = []; width = 0; }
      cur.push({ w, ww }); width += (cur.length > 1 ? space : 0) + ww;
    }
    lines.push({ words: cur, width });
  }
  const bw = Math.max(...lines.map((l) => l.width)), cw = bw + pad * 2 + px * 0.5, ch = lines.length * lh + pad * 2;
  const c = canvasOf(cw, ch), g = c.getContext('2d');
  g.font = font; g.textBaseline = 'middle'; g.letterSpacing = `${(L.track ?? 0) * px}px`;
  const units = [], align = L.align ?? 'center', style = L.style ?? 'plain';
  const colour = L.color ?? '#1d1a18', box = L.box ?? '#ffffff';
  if (style === 'pill' || style === 'sticker') {
    g.fillStyle = box;
    if (style === 'sticker') { g.save(); g.shadowColor = 'rgba(0,0,0,0.25)'; g.shadowBlur = px * 0.3; g.shadowOffsetY = px * 0.1; }
    g.beginPath(); g.roundRect(px * 0.25, px * 0.1, cw - px * 0.5, ch - px * 0.2, style === 'pill' ? Math.min(ch / 2, px) : px * 0.3); g.fill();
    if (style === 'sticker') g.restore();
  }
  lines.forEach((ln, i) => {
    const y = pad + lh * (i + 0.5);
    let x = align === 'left' ? pad + px * 0.25 : align === 'right' ? cw - pad - px * 0.25 - ln.width : (cw - ln.width) / 2;
    const x0 = x;
    if (style === 'box' || style === 'highlight') {
      g.fillStyle = box;
      const hp = px * 0.28;
      g.beginPath();
      if (style === 'box') g.roundRect(x0 - hp, y - lh / 2 + px * 0.04, ln.width + hp * 2, lh - px * 0.04, px * 0.18);
      else g.roundRect(x0 - hp * 0.5, y - px * 0.05, ln.width + hp, px * 0.5, px * 0.08);
      g.fill();
    }
    const lineUnit = { x0: Math.max(0, x0 - px * 0.32), y0: y - lh / 2, x1: Math.min(cw, x0 + ln.width + px * 0.32), y1: y + lh / 2 };
    for (const w of ln.words) {
      if (style === 'outline') { g.lineJoin = 'round'; g.lineWidth = px * 0.12; g.strokeStyle = L.stroke ?? box; g.strokeText(w.w, x, y); }
      if (style === 'shadow') { g.save(); g.fillStyle = L.stroke ?? 'rgba(0,0,0,0.45)'; g.fillText(w.w, x + px * 0.04, y + px * 0.06); g.restore(); }
      if (style === 'neon') { g.save(); g.shadowColor = colour; g.shadowBlur = px * 0.5; g.fillStyle = colour; g.fillText(w.w, x, y); g.fillText(w.w, x, y); g.restore(); g.fillStyle = '#ffffff'; } else g.fillStyle = colour;
      g.fillText(w.w, x, y);
      if ((L.unit ?? 'words') === 'words' && style !== 'box' && style !== 'pill' && style !== 'sticker') units.push({ x0: x - px * 0.12, y0: y - lh / 2, x1: x + w.ww + px * 0.12, y1: y + lh / 2 });
      x += w.ww + space;
    }
    if ((L.unit ?? 'words') === 'lines' || style === 'box') units.push(lineUnit);
  });
  if (!units.length || L.unit === 'all' || style === 'pill' || style === 'sticker') return { canvas: c, units: [{ x0: 0, y0: 0, x1: cw, y1: ch }] };
  return { canvas: c, units };
}

/** A plain shape: rect, circle, pill or ring, with an optional soft shadow. */
function shapeCanvas(L, W) {
  const w = (L.w ?? 0.5) * W, h = (L.h ?? L.w ?? 0.5) * W, m = Math.max(w, h) * 0.12;
  const c = canvasOf(w + m * 2, h + m * 2), g = c.getContext('2d');
  g.translate(m, m);
  const path = () => {
    g.beginPath();
    if (L.shape === 'circle' || L.shape === 'ring') g.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else g.roundRect(0, 0, w, h, L.shape === 'pill' ? Math.min(w, h) / 2 : (L.radius ?? 0) * W);
  };
  if (L.shadow) { g.save(); g.shadowColor = 'rgba(0,0,0,0.28)'; g.shadowBlur = m * 0.6; g.shadowOffsetY = m * 0.25; path(); g.fillStyle = L.fill ?? '#fff'; g.fill(); g.restore(); }
  path();
  if (L.shape === 'ring') { g.lineWidth = (L.sw ?? 0.02) * W; g.strokeStyle = L.stroke ?? L.fill ?? '#fff'; g.stroke(); }
  else { g.fillStyle = L.fill ?? '#fff'; g.fill(); if (L.stroke) { g.lineWidth = (L.sw ?? 0.008) * W; g.strokeStyle = L.stroke; g.stroke(); } }
  return { canvas: c, margin: m / W };
}

/* ------------------------------ beat effects ------------------------------ */

/**
 * How strong each beat effect is at time t: { flash, dip, rgb, blur, zoomblur, expo, glow, strobe, shake, punch }.
 * fx: [{ kind, every (beats), phase, at: [beats], cuts: true, from, to (beats), amt, decay }].
 */
export function beatFx(fx, t, b, cuts = []) {
  const out = { flash: 0, dip: 0, rgb: 0, blur: 0, zoomblur: 0, expo: 0, glow: 0, strobe: 0, shake: 0, punch: 0 };
  const beat = t / b;
  for (const e of fx ?? []) {
    if (e.from !== undefined && beat < e.from) continue;
    if (e.to !== undefined && beat > e.to) continue;
    if (e.kind === 'strobe') { out.strobe = Math.max(out.strobe, e.amt ?? 1); continue; }
    let since = Infinity;
    if (e.every) { const k = (beat - (e.phase ?? 0)) / e.every; if (k >= 0) since = (k - Math.floor(k)) * e.every * b; }
    for (const a of e.at ?? []) if (beat >= a) since = Math.min(since, (beat - a) * b);
    if (e.cuts) for (const c of cuts) if (t >= c) since = Math.min(since, t - c);
    if (since === Infinity) continue;
    const v = (e.amt ?? 1) * Math.exp(-since * (e.decay ?? 9));
    out[e.kind] = Math.max(out[e.kind] ?? 0, v);
  }
  return out;
}

/* ------------------------------ the engine ------------------------------ */

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, alpha: false });
    if (!gl) throw new Error('No WebGL2 here');
    this.gl = gl;
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.sprite = program(gl, SPRITE_VS, SPRITE_FS);
    this.post = program(gl, QUAD_VS, POST_FS);
    this.trans = program(gl, QUAD_VS, TRANS_FS);
    this.copy = program(gl, QUAD_VS, COPY_FS);
    this.stage = new Stage3D(gl);
    this.grounds = {};
    this.textures = new Map();
    this.shapes = upload(gl, sheetOfShapes());
  }

  ground(kind) { return (this.grounds[kind] ??= program(this.gl, QUAD_VS, groundSource(kind))); }

  /** Loads everything a recipe needs. assets: { products: { id: { png, meta, photo } }, scenes: { name: { … } }, base }. */
  async load(recipe, assets) {
    const gl = this.gl;
    this.r = recipe; this.assets = assets;
    const [W, H] = recipe.size ?? [1080, 1920];
    this.W = W; this.H = H; this.A = H / W;
    this.canvas.width = W; this.canvas.height = H;
    for (const k of ['fa', 'fb', 'fs']) { if (this[k]) { gl.deleteTexture(this[k].t); gl.deleteFramebuffer(this[k].f); } this[k] = target(gl, W, H); }
    this.tl = timeline(recipe);
    this.cuts = this.tl.shots.slice(1).map((s) => s.start);
    if (this.textures.size > 80) for (const [k, v] of this.textures) if (v?.t) { gl.deleteTexture(v.t); this.textures.delete(k); }
    const want = new Set();
    for (const s of recipe.shots) for (const L of s.layers ?? []) if (L.type === 'text') want.add(L.font ?? 'jost');
    await Promise.all([...want].map(async (k) => {
      const f = FONTS[k];
      if (!f || this.textures.has(`font:${k}`)) return;
      const face = new FontFace(f.family, `url(${assets.base ?? ''}/web/fonts/${f.file})`, { weight: f.weight ?? '400', style: f.style ?? 'normal' });
      document.fonts.add(await face.load());
      this.textures.set(`font:${k}`, true);
    }));
    const bitmap = async (url) => createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'premultiply' });
    const get = async (key, make) => { if (!this.textures.has(key)) this.textures.set(key, await make()); return this.textures.get(key); };
    const cut = async (id, look) => {
      const a = assets.products[id];
      if (!a) throw new Error(`No product ${id}`);
      return get(`cut:${id}:${look === 'sticker' ? 's' : ''}`, async () => {
        if (look === 'sticker') {
          const b = await bitmap(a.png), c = canvasOf(b.width * 1.1, b.height * 1.1);
          c.getContext('2d').drawImage(b, b.width * 0.05, b.height * 0.05);
          return { ...upload(gl, edge(c, Math.round(Math.max(b.width, b.height) * 0.02))), pad: 0.05 / 1.1 };
        }
        return { ...upload(gl, await bitmap(a.png)), pad: 0 };
      });
    };
    this.built = [];
    for (const shot of recipe.shots) {
      const items = [];
      for (const L of shot.layers ?? []) {
        if (L.type === 'scene3d') {
          const sc = await this.stage.load(L.scene, assets.scenes[L.scene], (src) => upload(gl, src));
          const things = [];
          for (const it of L.items ?? []) { const id = recipe.products[it.p ?? 0]; things.push({ it, tex: await cut(id, it.look), meta: assets.products[id].meta }); }
          items.push({ L, scene: sc, things });
        } else if (L.type === 'product') {
          const id = recipe.products[L.p ?? 0];
          items.push({ L, tex: await cut(id, L.look), meta: assets.products[id]?.meta });
        } else if (L.type === 'photo') {
          const url = L.src?.startsWith('product:') ? assets.products[L.src.slice(8)]?.photo : L.src?.startsWith('scene:') ? assets.scenes[L.src.slice(6)]?.image : assets.photos?.[L.src] ?? L.src;
          items.push({ L, tex: await get(`photo:${url}`, async () => upload(gl, await bitmap(url))) });
        } else if (L.type === 'text') {
          const k = `text:${JSON.stringify([L.text, L.font, L.size, L.style, L.color, L.box, L.stroke, L.maxw, L.align, L.unit, L.upper, L.track, L.weight, L.italic, W])}`;
          const made = await get(k, async () => { const w = wordsCanvas(L, W); return { ...upload(gl, w.canvas), units: w.units }; });
          items.push({ L, tex: made, units: made.units });
        } else if (L.type === 'shape') {
          const k = `shape:${JSON.stringify([L.shape, L.w, L.h, L.fill, L.stroke, L.sw, L.radius, L.shadow, W])}`;
          const made = await get(k, async () => { const s = shapeCanvas(L, W); return { ...upload(gl, s.canvas), margin: s.margin }; });
          items.push({ L, tex: made });
        } else if (L.type === 'fx') items.push({ L });
      }
      this.built.push(items);
    }
    return { total: this.tl.total, frames: Math.round(this.tl.total * (recipe.fps ?? 30)) };
  }

  /* ------------------------------ drawing ------------------------------ */

  /** One picture in the 2D world (the frame is 1 wide). */
  draw(cam, o) {
    const gl = this.gl, { u } = this.sprite;
    gl.useProgram(this.sprite.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, o.tex.t); gl.uniform1i(u.u_tex, 0);
    gl.uniform4f(u.u_cam, cam.x, cam.y, cam.z, cam.r); gl.uniform1f(u.u_A, this.A);
    gl.uniform2f(u.u_size, o.w, o.h);
    gl.uniform2f(u.u_pos, o.x, o.y);
    gl.uniform2f(u.u_pivot, o.pivot?.[0] ?? 0.5, o.pivot?.[1] ?? 0.5);
    gl.uniform1f(u.u_rot, o.r ?? 0);
    gl.uniform2f(u.u_scale, o.sx ?? 1, o.sy ?? 1);
    gl.uniform2f(u.u_tilt, o.tx ?? 0, o.ty ?? 0);
    const uv = o.uv ?? [0, 0, 1, 1];
    gl.uniform4f(u.u_uv, uv[0], uv[1], uv[2], uv[3]);
    gl.uniform2f(u.u_off, o.off?.[0] ?? 0, o.off?.[1] ?? 0);
    gl.uniform1f(u.u_o, clamp(o.o ?? 1, 0, 1));
    const tint = o.tint ? col3(o.tint) : [0, 0, 0];
    gl.uniform4f(u.u_tint, tint[0], tint[1], tint[2], o.tint ? (o.tintAmt ?? 1) : 0);
    gl.uniform1f(u.u_bias, o.bias ?? 0);
    gl.uniform1i(u.u_mode, o.mode ?? 0);
    const c = col3(o.col ?? '#000000');
    gl.uniform3f(u.u_col, c[0], c[1], c[2]);
    const s = o.sweep ?? [0, 0, 0, 0];
    gl.uniform4f(u.u_sweep, s[0], s[1], s[2], s[3]);
    gl.uniform1f(u.u_reveal, o.reveal ?? 1);
    gl.uniform1f(u.u_bright, o.bright ?? 1);
    gl.uniform4f(u.u_round, o.round ?? 0, o.w / Math.max(1e-6, o.h), 0, 0);
    gl.uniform1f(u.u_fade, o.fade ?? 0);
    if (o.add) gl.blendFunc(gl.ONE, gl.ONE); else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (o.add) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** A band of light that passes over a product now and then: [where, width, strength, angle] or undefined. */
  sweepAt(S, t, b) {
    if (!S) return undefined;
    const every = (S.every ?? 4) * b, len = (S.dur ?? 1.2) * b, since = t - (S.at ?? 0.5) * b;
    const k = since >= 0 ? (since % every) / len : -1;
    return k >= 0 && k <= 1 ? [-0.3 + k * 1.6, S.width ?? 0.14, S.amt ?? 0.55, ((S.angle ?? 35) * Math.PI) / 180] : undefined;
  }

  /** Where each product of a 3D set is at local time t (they drop in, pop up or fade in). */
  placeAll(item, t, b) {
    const { scene: sc, things } = item;
    return things.map(({ it, tex, meta }) => {
      const e = it.in, at = (e?.at ?? 0) * b, len = Math.max(1e-3, (e?.dur ?? 0.8) * b), k = e ? clamp((t - at) / len) : 1;
      let o = 1, drop = 0, scale = 1;
      if (e && t < at) o = 0;
      else if (e?.kind === 'drop') drop = 1 - ease('bounce', k);
      else if (e?.kind === 'pop') scale = Math.max(0.001, ease('back', k));
      else if (e?.kind === 'fade') o = ease('sine', k);
      return { it, tex, meta, o, place: this.stage.place(sc, it, tex, { drop, scale }), sweep: this.sweepAt(it.sweep, t, b), shadow: it.shadow ?? 0.55 };
    });
  }

  /**
   * Where the 3D camera is at local time t of a shot lasting dur. cam.from / cam.to: { pos, look, zoom, roll, pan, tilt };
   * look: a spot ('top'), [u, v], 'subject', or a product: 'p0' (its middle), 'p0d' (its brightest detail).
   */
  cam3d(sc, L, t, dur, b, fx, placed) {
    const c = L.cam ?? {}, f = c.from ?? {}, e = { ...f, ...(c.to ?? {}) };
    const u = ease(c.ease ?? 'inOut', dur > 0 ? clamp(t / dur) : 0);
    const point = (x) => {
      if (x === undefined || x === null) return null;
      const m = typeof x === 'string' && /^p(\d+)(d?)$/.exec(x);
      if (m && placed?.[+m[1]]) {
        const pl = placed[+m[1]];
        if (!m[2] || !pl.meta?.bright?.length) return pl.place.P;
        const [bx, by] = pl.meta.bright[0], [c0, c1, c2, c3] = pl.place.corners;
        const top = [lerp(c0[0], c1[0], bx), lerp(c0[1], c1[1], bx), lerp(c0[2], c1[2], bx)], bot = [lerp(c3[0], c2[0], bx), lerp(c3[1], c2[1], bx), lerp(c3[2], c2[2], bx)];
        return [lerp(top[0], bot[0], by), lerp(top[1], bot[1], by), lerp(top[2], bot[2], by)];
      }
      if (x === 'subject' && sc.info.subject) return this.stage.world(sc, ...sc.info.subject.centre);
      const s = this.stage.spot(sc, x);
      return this.stage.world(sc, s.x, s.y);
    };
    const la = point(f.look), lb = point(e.look);
    const target = la && lb ? [lerp(la[0], lb[0], u), lerp(la[1], lb[1], u), lerp(la[2], lb[2], u)] : la ?? lb;
    const p0 = f.pos ?? [0, 0, 0], p1 = e.pos ?? p0;
    const z0 = f.zoom ?? 1, z1 = e.zoom ?? z0;
    const shake = (c.shake ?? 0) + fx.shake;
    const pan = lerp(f.pan ?? 0, e.pan ?? 0, u) + (shake ? wobble(t * 9, 3) * 0.6 * shake : 0);
    const tilt = lerp(f.tilt ?? 0, e.tilt ?? 0, u) + (shake ? wobble(t * 8, 7) * 0.6 * shake : 0);
    return this.stage.camera(sc, {
      pos: [lerp(p0[0], p1[0], u), lerp(p0[1], p1[1], u), lerp(p0[2], p1[2], u)],
      target, zoom: Math.exp(lerp(Math.log(z0), Math.log(z1), u)) * (1 + fx.punch), roll: lerp(f.roll ?? 0, e.roll ?? 0, u) + (shake ? wobble(t * 7, 11) * 0.5 * shake : 0), pan, tilt,
    }, this.W / this.H);
  }

  /** The 3D set, with its products, its focus and their sparkles. */
  scene3d(item, t, dur, b, fb, fx) {
    const { L, scene: sc } = item, placed = this.placeAll(item, t, b), cam = this.cam3d(sc, L, t, dur, b, fx, placed);
    // Focus: on a product, the subject, or a distance; it can pull from one to another.
    const fz = (x) => {
      if (typeof x === 'number') return x;
      const m = /^p(\d+)$/.exec(x ?? 'p0');
      if (m && placed[+m[1]]) return this.stage.project(cam, placed[+m[1]].place.P).z;
      if (x === 'subject' && sc.info.subject) return this.stage.project(cam, this.stage.world(sc, ...sc.info.subject.centre)).z;
      if (x === 'far') return 8;
      return 1.5;
    };
    const F = L.focus ?? 'p0', u = ease('inOut', dur > 0 ? clamp(t / dur) : 0);
    const focus = typeof F === 'object' && !Array.isArray(F) ? lerp(fz(F.from), fz(F.to), u) : fz(F);
    this.stage.render(sc, cam, placed, fb, { W: this.W, H: this.H, focus, aperture: L.aperture ?? 0.6, maxBlur: L.maxBlur ?? 26 });
    // Sparkles on the products, drawn flat on top.
    const gl = this.gl;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const flat = { x: 0.5, y: this.A / 2, z: 1, r: 0 };
    for (const x of placed) {
      const n = x.it.sparkle ?? 0;
      if (!n || x.o < 0.5 || !x.meta?.bright?.length) continue;
      const [c0, c1, c2, c3] = x.place.corners;
      const ends = [this.stage.project(cam, c0), this.stage.project(cam, c2)];
      const size = Math.min(0.12, Math.hypot(ends[1].u - ends[0].u, (ends[1].v - ends[0].v) * this.A) * 0.16);
      x.meta.bright.slice(0, n).forEach(([bx, by], i) => {
        const ph = (i * 0.37 + (x.it.seed ?? 0) * 0.13) % 1, k = ((t / (2 * b) + ph) % 1), tw = Math.max(0, Math.sin(k * Math.PI)) ** 6;
        if (tw < 0.03) return;
        const top = [lerp(c0[0], c1[0], bx), lerp(c0[1], c1[1], bx), lerp(c0[2], c1[2], bx)], bot = [lerp(c3[0], c2[0], bx), lerp(c3[1], c2[1], bx), lerp(c3[2], c2[2], bx)];
        const pr = this.stage.project(cam, [lerp(top[0], bot[0], by), lerp(top[1], bot[1], by), lerp(top[2], bot[2], by)]);
        this.draw(flat, { tex: this.shapes, uv: shapeUv('glint'), x: pr.u, y: pr.v * this.A, w: size * tw, h: size * tw, r: k * 0.8, o: tw * x.o, tint: x.it.sparkleColour ?? '#fff6dc', add: true });
      });
    }
    return cam;
  }

  /** Where shot k's camera is at its time t, without drawing anything (for motion blur). */
  viewAt(k, t, global, fx) {
    const shot = this.r.shots[k], items = this.built[k], b = this.tl.beat, dur = this.tl.shots[k].dur, A = this.A;
    const stop = shot.stop ?? this.r.stop, tq = stop ? Math.floor(t * stop) / stop : t;
    const set = items.find((x) => x.L.type === 'scene3d');
    if (set) return { kind: '3d', cam: this.cam3d(set.scene, set.L, tq, dur, b, fx, this.placeAll(set, tq, b)), scene: set.scene };
    const cam = camAt(shot.cam, tq, dur, b, A, global);
    if (fx.punch) cam.z *= 1 + fx.punch;
    if (fx.shake) { cam.x += wobble(global * 9, 3) * 0.012 * fx.shake; cam.y += wobble(global * 8, 5) * 0.012 * fx.shake; cam.r += wobble(global * 7, 9) * 0.01 * fx.shake; }
    return { kind: '2d', cam };
  }

  /** Draws shot k at its own time t into target fb. Returns where its camera was (for motion blur). */
  shot(k, t, global, fb, fx) {
    const gl = this.gl, shot = this.r.shots[k], items = this.built[k], b = this.tl.beat, dur = this.tl.shots[k].dur, A = this.A;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb.f);
    gl.viewport(0, 0, this.W, this.H);
    gl.disable(gl.BLEND);
    const stop = shot.stop ?? this.r.stop;
    const tq = stop ? Math.floor(t * stop) / stop : t;
    let seen = this.viewAt(k, t, global, fx);
    const cam = seen.kind === '2d' ? seen.cam : camAt(shot.cam, tq, dur, b, A, global);
    const set = items.find((x) => x.L.type === 'scene3d');
    if (set) {
      const c3 = this.scene3d(set, tq, dur, b, fb, fx);
      seen = { kind: '3d', cam: c3, scene: set.scene };
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb.f);
      gl.viewport(0, 0, this.W, this.H);
    } else {
      const bg = shot.bg ?? { kind: 'solid', c: ['#f3e9dc', '#e6d5c1', '#ffffff', '#c9a27e'], p0: [0.4, 0.4, 0, 0], p1: [0, 0, 0, 0] };
      if (bg.kind !== 'none') {
        const g = this.ground(bg.kind), u = g.u;
        gl.useProgram(g.p);
        const gc = parallax(cam, bg.par ?? 0.6, A);
        gl.uniform2f(u.u_res, this.W, this.H);
        gl.uniform4f(u.u_cam, gc.x, gc.y, gc.z, gc.r);
        gl.uniform1f(u.u_A, A);
        gl.uniform1f(u.u_t, (bg.still ? 0 : global) * (bg.speed ?? 1));
        gl.uniform1f(u.u_seed, bg.seed ?? 0);
        (bg.c ?? []).slice(0, 4).forEach((h, i) => { const v = col3(h); gl.uniform3f(u[`u_c${i}`], v[0], v[1], v[2]); });
        const p0 = bg.p0 ?? [0, 0, 0, 0], p1 = bg.p1 ?? [0, 0, 0, 0];
        gl.uniform4f(u.u_p0, p0[0], p0[1], p0[2], p0[3]);
        gl.uniform4f(u.u_p1, p1[0], p1[1], p1[2], p1[3]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    const opt = { stop, dur };
    // Flat layers sit over a 3D set without moving with its camera; over a ground they follow the 2D camera.
    const flat = set ? { x: 0.5, y: A / 2, z: 1, r: 0 } : null;
    for (const item of items) {
      const { L } = item;
      if (L.type === 'scene3d' || L.hide) continue;
      const p = pose(L, t, b, opt);
      if (p.o <= 0.001) continue;
      const lc = flat ?? parallax(cam, L.par ?? 1, A);
      if (L.type === 'product') this.product(item, p, lc, t, b);
      else if (L.type === 'photo') this.photo(item, p, lc, t, dur);
      else if (L.type === 'text') this.text(item, p, L.fixed === false ? parallax(cam, 1, A) : flat ?? { x: 0.5, y: A / 2, z: 1, r: 0 }, t, b, opt);
      else if (L.type === 'shape') {
        const tex = item.tex, w = (L.w ?? 0.5) + tex.margin * 2, h = (w * tex.h) / tex.w;
        this.draw(lc, { tex, x: p.x + p.dx, y: p.y + p.dy, w, h, r: p.r, sx: p.sx, sy: p.sy, o: p.o, reveal: p.reveal });
      } else if (L.type === 'fx') this.fx(L, p, lc, t, b);
    }
    return seen;
  }

  product(item, p, cam, t, b) {
    const { L, tex, meta } = item;
    const x = p.x + p.dx, y = p.y + p.dy, r = p.r, w = p.w;
    let pivot = [0.5, 0.5];
    if (L.pivot === 'hang') pivot = meta?.hang ?? [0.5, 0.02];
    else if (Array.isArray(L.pivot)) pivot = L.pivot;
    const pad = tex.pad ?? 0, tw = w * (1 + 2 * pad), th = tw * (tex.h / tex.w);
    const pv = [pad + pivot[0] * (1 - 2 * pad), pad + pivot[1] * (1 - 2 * pad)];
    const base = { tex, x, y, w: tw, h: th, pivot: pv, r, sx: p.sx, sy: p.sy, tx: p.tx, ty: p.ty, reveal: p.reveal, bias: p.blur };
    const sh = L.shadow ?? { o: 0.32 };
    if (sh && sh.o > 0) {
      const lift = (sh.lift ?? 0) + p.lift * 0.6;
      const off = [(sh.dx ?? 0.012) * (1 + lift * 2.5), (sh.dy ?? 0.022) * (1 + lift * 3)];
      this.draw(cam, { ...base, mode: 1, col: sh.col ?? '#1b1210', o: p.o * sh.o * (1 - Math.min(0.6, lift * 0.4)), bias: (sh.blur ?? 3.2) + lift * 1.5 + p.blur, off });
    }
    if (L.reflect) this.draw(cam, { ...base, uv: [0, 1, 1, 0], pivot: [pv[0], 0], y: y + th * (1 - pv[1]) * p.sy, o: p.o * (L.reflect.o ?? 0.25), fade: L.reflect.fade ?? 2.5 });
    this.draw(cam, { ...base, o: p.o, sweep: this.sweepAt(L.sweep, t, b), bright: L.bright ?? 1, tint: L.tint, tintAmt: L.tintAmt });
    const n = L.sparkle ?? 0;
    if (n > 0 && meta?.bright?.length) {
      const c = Math.cos(r), s = Math.sin(r);
      meta.bright.slice(0, n).forEach(([bx, by], i) => {
        const ph = (i * 0.37 + (L.seed ?? 0) * 0.13) % 1, k = ((t / ((L.sparkleEvery ?? 2) * b) + ph) % 1), tw2 = Math.max(0, Math.sin(k * Math.PI)) ** 6;
        if (tw2 < 0.02) return;
        const lx = (pad + bx * (1 - 2 * pad) - pv[0]) * tw * p.sx, ly = (pad + by * (1 - 2 * pad) - pv[1]) * th * p.sy, sz = w * (L.sparkleSize ?? 0.16) * tw2;
        this.draw(cam, { tex: this.shapes, uv: shapeUv('glint'), x: x + lx * c - ly * s, y: y + lx * s + ly * c, w: sz, h: sz, r: k * 0.8, o: p.o * tw2, tint: L.sparkleColour ?? '#fff6dc', add: true });
      });
    }
  }

  photo(item, p, cam, t, dur) {
    const { L, tex } = item;
    const w = p.w, h = L.h ?? (w * tex.h) / tex.w;
    const boxA = h / w, imgA = tex.h / tex.w;
    let uw = 1, uh = 1;
    if (imgA > boxA) uh = boxA / imgA; else uw = imgA / boxA;
    const u = dur > 0 ? ease(L.crop?.ease ?? 'inOut', clamp(t / dur)) : 0;
    const f = L.crop?.from ?? [0.5, 0.5, 1], to = L.crop?.to ?? f;
    const z = f[2] + (to[2] - f[2]) * u, cx = f[0] + (to[0] - f[0]) * u, cy = f[1] + (to[1] - f[1]) * u;
    const hw = uw / z / 2, hh = uh / z / 2, ux = clamp(cx, hw, 1 - hw), uy = clamp(cy, hh, 1 - hh);
    const uv = [ux - hw, uy - hh, ux + hw, uy + hh];
    if (L.shadow) this.draw(cam, { tex, uv, x: p.x + p.dx, y: p.y + p.dy, w, h, r: p.r, sx: p.sx, sy: p.sy, mode: 1, o: p.o * 0.3, bias: 4, off: [0.01, 0.02], round: L.round });
    this.draw(cam, { tex, uv, x: p.x + p.dx, y: p.y + p.dy, w, h, r: p.r, sx: p.sx, sy: p.sy, tx: p.tx, ty: p.ty, o: p.o, bias: p.blur, reveal: p.reveal, round: L.round });
  }

  text(item, p, cam, t, b, opt) {
    const { L, tex, units } = item, W = this.W;
    const bw = tex.w / W, bh = tex.h / W, c = Math.cos(p.r), s = Math.sin(p.r);
    const each = L.in && ['words', 'lines', 'type'].includes(L.in.kind);
    units.forEach((un, i) => {
      let q = { dx: 0, dy: 0, sx: 1, sy: 1, r: 0, o: 1, reveal: 1, blur: 0 };
      if (each) {
        const kind = L.in.kind === 'type' ? 'wipe' : L.in.each ?? 'pop';
        q = pose({ x: 0, y: 0, w: 1, in: { kind, at: (L.in.at ?? 0) + i * (L.in.stagger ?? 0.25), dur: L.in.dur ?? 0.5, from: L.in.from, dist: L.in.dist ?? 0.08 } }, t, b, opt);
        q.dx += q.x; q.dy += q.y;
      }
      if (q.o <= 0.001) return;
      const ux = ((un.x0 + un.x1) / 2) / W - bw / 2, uy = ((un.y0 + un.y1) / 2) / W - bh / 2;
      const lx = ux * p.sx, ly = uy * p.sy;
      this.draw(cam, {
        tex, uv: [un.x0 / tex.w, un.y0 / tex.h, un.x1 / tex.w, un.y1 / tex.h],
        x: p.x + p.dx + lx * c - ly * s + q.dx, y: p.y + p.dy + lx * s + ly * c + q.dy,
        w: (un.x1 - un.x0) / W, h: (un.y1 - un.y0) / W, r: p.r + q.r, sx: p.sx * q.sx, sy: p.sy * q.sy, tx: p.tx, ty: p.ty,
        o: p.o * q.o, reveal: Math.min(p.reveal, q.reveal), bias: p.blur + q.blur,
      });
    });
  }

  /** Particles: petals, confetti, bokeh, glints, hearts, snow, bubbles, steam, stars, dust. */
  fx(L, p, cam, t, b) {
    const n = L.n ?? 24, cols = L.colours ?? ['#ffffff'], A = this.A, kind = L.kind ?? 'petals';
    const shape = L.shape ?? { petals: 'petal', confetti: 'confetti', bokeh: 'bokeh', glints: 'glint', hearts: 'heart', snow: 'snow', bubbles: 'bubble', steam: 'puff', zzz: 'z', notes: 'note', stars: 'star', leaves: 'leaf', dust: 'dot', flowers: 'flower', burst: 'confetti' }[kind] ?? 'dot';
    const add = ['glints', 'bokeh', 'dust'].includes(kind);
    const ox = L.x ?? 0.5, oy = L.y ?? A / 2, area = L.area ?? [0, -0.1, 1, A + 0.1];
    for (let i = 0; i < n; i++) {
      const h = (k) => { const v = Math.sin((i + 1) * 12.9898 + k * 78.233 + (L.seed ?? 0) * 3.7) * 43758.5453; return v - Math.floor(v); };
      const size = (L.size ?? 0.035) * (0.55 + h(1) * 0.9), colour = cols[i % cols.length];
      let x, y, r = 0, o = 1, sc = 1;
      const sp = (L.speed ?? 1) * (0.6 + h(2) * 0.8), at0 = (L.from ?? 0) * b;
      if (t < at0) continue;
      const tt = t - at0;
      if (L.burst || kind === 'burst') {
        const a = h(3) * Math.PI * 2, v = (0.25 + h(4) * 0.55) * (L.power ?? 1);
        x = ox + Math.cos(a) * v * tt; y = oy + Math.sin(a) * v * tt * 0.8 + 0.45 * tt * tt - 0.15 * tt;
        r = tt * (h(5) - 0.5) * 12; o = clamp(1.6 - tt * 0.9); sc = 0.5 + 0.5 * Math.abs(Math.cos(tt * 6 + h(9) * 6));
      } else if (['petals', 'confetti', 'snow', 'hearts', 'leaves', 'flowers', 'stars', 'notes'].includes(kind)) {
        const H = area[3] - area[1], fall = (h(3) * H + tt * 0.12 * sp) % H;
        y = L.up ? area[3] - fall : area[1] + fall; x = area[0] + h(4) * (area[2] - area[0]) + Math.sin(tt * (1 + h(5)) + h(6) * 6) * 0.04;
        r = h(7) * 6 + tt * (h(8) - 0.5) * 3; sc = kind === 'confetti' ? 0.5 + 0.5 * Math.abs(Math.cos(tt * 4 * sp + h(9) * 6)) : 1;
      } else if (kind === 'bokeh' || kind === 'dust' || kind === 'bubbles') {
        const H = area[3] - area[1];
        y = area[1] + ((h(3) * H - tt * 0.03 * sp * (kind === 'bubbles' ? 3 : 1)) % H + H) % H;
        x = area[0] + h(4) * (area[2] - area[0]) + Math.sin(tt * 0.5 * sp + h(5) * 6) * 0.03;
        o = (kind === 'bokeh' ? 0.25 : 0.6) * (0.6 + 0.4 * Math.sin(tt * 1.5 + h(6) * 6));
      } else if (kind === 'glints') {
        x = area[0] + h(3) * (area[2] - area[0]); y = area[1] + h(4) * (area[3] - area[1]);
        const k = ((tt / ((L.every ?? 2) * b) + h(5)) % 1);
        sc = Math.max(0, Math.sin(k * Math.PI)) ** 5; o = sc; r = k;
      } else if (kind === 'steam' || kind === 'zzz') {
        const life = L.life ?? 2.2, k = ((tt / life + i / n) % 1);
        x = ox + Math.sin(k * 5 + h(3) * 6) * 0.03 * (1 + k); y = oy - k * 0.25;
        sc = 0.6 + k * 1.6; o = Math.sin(k * Math.PI) * 0.45; r = k * 2;
      } else { x = h(3); y = h(4) * A; }
      const sz = size * sc;
      if (sz <= 0.0005 || o <= 0.01) continue;
      this.draw(cam, { tex: this.shapes, uv: shapeUv(shape), x: x + p.dx, y: y + p.dy, w: sz * (kind === 'confetti' ? 0.6 : 1), h: sz, r, o: o * p.o * (L.o ?? 1), tint: colour, add });
    }
  }

  /** How far the picture moved since the last frame, for motion blur: [across, down, zoom, turn] per frame. */
  motion(now, before) {
    if (!now || !before || now.kind !== before.kind) return [0, 0, 0, 0];
    if (now.kind === '2d') {
      const a = now.cam, p = before.cam;
      return [(a.x - p.x) * a.z, ((a.y - p.y) * a.z) / this.A, Math.log(a.z / p.z), a.r - p.r];
    }
    // 3D: where the middle of the frame was seen from the old camera, and how the view widened.
    const s = now.scene, a = now.cam, p = before.cam, mid = this.stage.world(s, 0.5, 0.5);
    const pa = this.stage.project(a, mid), pb = this.stage.project(p, mid);
    return [pa.u - pb.u, pa.v - pb.v, Math.log(p.tv / a.tv), 0];
  }

  /** The finished look, from the shot's picture onto the frame. */
  finish(src, t, grade, fx, mb) {
    const gl = this.gl, { u } = this.post;
    const g = { ...LOOKS.clean, ...(typeof grade === 'string' ? LOOKS[grade] : grade ?? {}) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.W, this.H);
    gl.disable(gl.BLEND);
    gl.useProgram(this.post.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t);
    if (g.bloom || fx.glow || fx.blur || fx.rgb) gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(u.u_src, 0);
    gl.uniform2f(u.u_res, this.W, this.H);
    gl.uniform1f(u.u_t, t);
    gl.uniform4f(u.u_a, g.exposure ?? 1, g.contrast ?? 1, g.saturation ?? 1, g.warmth ?? 0);
    gl.uniform4f(u.u_b, g.tint ?? 0, g.vignette ?? 0, g.grain ?? 0, g.chroma ?? 0);
    gl.uniform4f(u.u_c, g.fade ?? 0, g.halftone ?? 0, g.vhs ?? 0, g.bloom ?? 0);
    gl.uniform4f(u.u_d, g.leak ?? 0, g.leakSpeed ?? 0.5, g.sharpen ?? 0, 0);
    const lk = col3(g.leakColour ?? '#ffb07a'), sh = col3(g.shadows ?? '#808080'), hi = col3(g.highs ?? '#808080');
    gl.uniform3f(u.u_leak, lk[0], lk[1], lk[2]);
    gl.uniform3f(u.u_shadows, sh[0], sh[1], sh[2]);
    gl.uniform3f(u.u_highs, hi[0], hi[1], hi[2]);
    gl.uniform1f(u.u_split, g.split ?? 0);
    const k = this.r.blur ?? 0.6;
    gl.uniform4f(u.u_mb, clamp(mb[0] * k, -0.08, 0.08), clamp(mb[1] * k, -0.08, 0.08), clamp(mb[2] * k, -0.25, 0.25), clamp(mb[3] * k, -0.1, 0.1));
    gl.uniform4f(u.u_e, fx.flash, fx.dip, fx.rgb, fx.blur);
    gl.uniform4f(u.u_e2, fx.zoomblur, fx.expo, fx.glow, fx.strobe);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** The whole frame at time t (seconds from the start). */
  frame(t) {
    const gl = this.gl, w = whenAt(this.tl, t), b = this.tl.beat;
    const local = (k) => t - this.tl.shots[k].start;
    const fx = beatFx([...(this.r.beatfx ?? []), ...(this.r.shots[w.a].beatfx ?? [])], t, b, this.cuts);
    const dt = 1 / (this.r.fps ?? 30);
    let out, seen, before;
    if (w.b === undefined) {
      // Where the camera was a frame ago, for motion blur.
      if (t >= dt && local(w.a) >= dt) before = this.viewAt(w.a, local(w.a) - dt, t - dt, beatFx([...(this.r.beatfx ?? []), ...(this.r.shots[w.a].beatfx ?? [])], t - dt, b, this.cuts));
      seen = this.shot(w.a, local(w.a), t, this.fs, fx);
      out = this.fs;
    } else {
      this.shot(w.a, local(w.a), t, this.fa, fx);
      this.shot(w.b, local(w.b), t, this.fb, fx);
      const kind = TRANS[w.trans.kind] ?? 1;
      for (const f of [this.fa, this.fb]) { gl.bindTexture(gl.TEXTURE_2D, f.t); gl.generateMipmap(gl.TEXTURE_2D); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fs.f);
      gl.viewport(0, 0, this.W, this.H);
      gl.disable(gl.BLEND);
      const { u } = this.trans;
      gl.useProgram(this.trans.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.fa.t); gl.uniform1i(u.u_a, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.fb.t); gl.uniform1i(u.u_b, 1);
      gl.uniform1f(u.u_p, clamp(w.p));
      gl.uniform1i(u.u_k, kind);
      const d = DIRS[w.trans.dir] ?? DIRS.l;
      gl.uniform2f(u.u_dir, d[0], d[1]);
      gl.uniform2f(u.u_res, this.W, this.H);
      gl.uniform1f(u.u_seed, 1.7);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.activeTexture(gl.TEXTURE0);
      out = this.fs;
    }
    const k = w.b !== undefined && w.p > 0.5 ? w.b : w.a;
    const grade = { ...(typeof this.r.grade === 'string' ? LOOKS[this.r.grade] : this.r.grade ?? {}), ...(typeof this.r.shots[k].grade === 'string' ? LOOKS[this.r.shots[k].grade] : this.r.shots[k].grade ?? {}) };
    this.finish(out, t, grade, fx, this.motion(seen, before));
  }

  /* ------------------------------ out ------------------------------ */

  /** Draws and encodes every frame. send(name, bytes) delivers the results. */
  async encode(send, { bitrate = 12e6 } = {}) {
    const fps = this.r.fps ?? 30, n = Math.round(this.tl.total * fps), parts = [];
    let failed = null;
    const enc = new VideoEncoder({ output: (chunk) => { const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); parts.push(b); }, error: (e) => { failed = e; } });
    const base = { codec: 'avc1.640028', width: this.W, height: this.H, bitrate, framerate: fps, avc: { format: 'annexb' }, latencyMode: 'quality' };
    let cfg = { ...base, hardwareAcceleration: 'prefer-hardware' };
    if (!(await VideoEncoder.isConfigSupported(cfg)).supported) cfg = base;
    if (!(await VideoEncoder.isConfigSupported(cfg)).supported) cfg = { ...base, codec: 'avc1.42003e' };
    enc.configure(cfg);
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      if (failed) throw failed;
      this.frame(i / fps);
      const f = new VideoFrame(this.canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      enc.encode(f, { keyFrame: i % (fps * 2) === 0 });
      f.close();
      while (enc.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 0));
    }
    await enc.flush();
    enc.close();
    if (failed) throw failed;
    const total = parts.reduce((s, p) => s + p.length, 0), all = new Uint8Array(total);
    let o = 0;
    for (const p of parts) { all.set(p, o); o += p.length; }
    await send('video.h264', all);
    return { frames: n, seconds: n / fps, ms: Math.round(performance.now() - t0), codec: cfg.codec, hardware: cfg.hardwareAcceleration ?? 'any' };
  }

  /** A still at time t, as a JPEG. */
  async still(t, q = 0.9) {
    this.frame(t);
    return new Promise((ok) => this.canvas.toBlob(ok, 'image/jpeg', q));
  }
}
