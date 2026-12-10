// A phone photo as a 3D set (made by lib/reels/scene3d.mjs): its depth becomes a mesh, the subject is its own layer
// over a filled-in background, and a virtual camera can dolly, orbit, crane, push in and pull focus inside it.
// Products are put on real spots of the scene (on the cat's back, beside her paw): they lie on that surface, throw a
// soft shadow on it, take the scene's light, and stay put whatever the camera does.

const GRID = 200;

const MESH_VS = `#version 300 es
in vec2 a;
uniform sampler2D u_depth;
uniform vec2 u_t;      // the photo's tan(half field of view), across and down
uniform vec2 u_z;      // nearest and furthest distance
uniform mat3 u_rot;    // world → camera
uniform vec3 u_pos;    // camera position
uniform vec2 u_out;    // the frame's tan(half field of view)
uniform float u_ext;   // the mesh runs a little past the photo's edges
out vec2 v_uv;
out float v_z;
vec3 world(vec2 uv) {
  float n = texture(u_depth, clamp(uv, 0.0, 1.0)).r;
  float Z = 1.0 / (n * (1.0 / u_z.x - 1.0 / u_z.y) + 1.0 / u_z.y);
  return vec3((uv.x * 2.0 - 1.0) * u_t.x * Z, (uv.y * 2.0 - 1.0) * u_t.y * Z, Z);
}
void main() {
  vec2 uv = mix(vec2(-u_ext), vec2(1.0 + u_ext), a);
  vec3 p = u_rot * (world(uv) - u_pos);
  v_uv = clamp(uv, 0.0, 1.0);
  v_z = p.z;
  float n = 0.02, f = 60.0;
  gl_Position = vec4(p.x / u_out.x, -p.y / u_out.y, (f + n) / (f - n) * p.z - 2.0 * f * n / (f - n), p.z);
}`;

const MESH_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
in float v_z;
uniform sampler2D u_img;
uniform int u_fg;
uniform vec3 u_dof;    // focus distance, aperture, -
out vec4 o;
void main() {
  vec4 c = texture(u_img, v_uv);
  if (u_fg == 1) {
    if (c.a < 0.5) discard;
    if (fwidth(v_z) / v_z > 0.035) discard;
    c.rgb /= max(c.a, 1e-3);
  }
  float coc = clamp(u_dof.y * abs(v_z - u_dof.x) / v_z, 0.0, 1.0);
  o = vec4(c.rgb, coc);
}`;

/** A product (or its shadow) as a card in the scene: four corners in the world. */
const ITEM_VS = `#version 300 es
in vec2 a;
uniform vec3 u_c0;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform mat3 u_rot;
uniform vec3 u_pos;
uniform vec2 u_out;
out vec2 v_uv;
out float v_z;
void main() {
  vec3 w = mix(mix(u_c0, u_c1, a.x), mix(u_c3, u_c2, a.x), a.y);
  vec3 p = u_rot * (w - u_pos);
  v_uv = a;
  v_z = p.z;
  float n = 0.02, f = 60.0;
  gl_Position = vec4(p.x / u_out.x, -p.y / u_out.y, (f + n) / (f - n) * p.z - 2.0 * f * n / (f - n), p.z);
}`;

const ITEM_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
in float v_z;
uniform sampler2D u_tex;
uniform int u_mode;     // 0 colour, 1 shadow, 2 focus only
uniform float u_o;
uniform float u_bias;
uniform vec3 u_light;   // multiply by this (the scene's light)
uniform vec4 u_sweep;
uniform vec3 u_dof;
out vec4 o;
void main() {
  vec4 c = texture(u_tex, v_uv, u_bias);
  if (u_mode == 1) { o = vec4(0.0, 0.0, 0.0, c.a * u_o); return; }
  float coc = clamp(u_dof.y * abs(v_z - u_dof.x) / v_z, 0.0, 1.0);
  if (u_mode == 2) { if (c.a < 0.5) discard; o = vec4(0.0, 0.0, 0.0, coc); return; }
  c.rgb *= u_light;
  if (u_sweep.z > 0.0) {
    float d = dot(v_uv - 0.5, vec2(cos(u_sweep.w), sin(u_sweep.w))) + 0.5;
    float band = smoothstep(u_sweep.y, 0.0, abs(d - u_sweep.x));
    float lum = dot(c.rgb, vec3(0.3, 0.55, 0.15)) / max(c.a, 1e-3);
    c.rgb += vec3(band * u_sweep.z * (0.25 + lum * lum)) * c.a;
  }
  o = c * u_o;
}`;

/** Depth of field: each pixel is blurred by how far it is from the focus (its blur is in the alpha). */
const DOF_FS = `#version 300 es
precision highp float;
in vec2 v;
out vec4 o;
uniform sampler2D u_src;
uniform vec2 u_res;
uniform float u_max;
const vec2 K[16] = vec2[](vec2(-0.94,-0.40), vec2(0.95,-0.77), vec2(-0.09,-0.93), vec2(0.34,0.29), vec2(-0.92,0.46), vec2(-0.82,-0.15), vec2(0.97,0.76), vec2(0.44,-0.67),
  vec2(-0.24,0.97), vec2(-0.81,0.91), vec2(0.20,0.79), vec2(-0.30,0.24), vec2(0.73,0.18), vec2(0.53,-0.27), vec2(-0.40,-0.37), vec2(0.13,-0.39));
void main() {
  vec4 c0 = texture(u_src, v);
  float coc = c0.a * u_max;
  if (coc < 0.75) { o = vec4(c0.rgb, 1.0); return; }
  float lod = log2(max(1.0, coc / 3.0));
  vec3 acc = c0.rgb;
  float ws = 1.0;
  for (int i = 0; i < 16; i++) {
    vec4 s = textureLod(u_src, v + K[i] * coc / u_res, lod);
    float w = clamp(s.a * u_max / max(coc, 1e-3) + 0.15, 0.0, 1.0);
    acc += s.rgb * w; ws += w;
  }
  o = vec4(acc / ws, 1.0);
}`;

const QUAD_VS = `#version 300 es
in vec2 a;
out vec2 v;
void main() { v = a; gl_Position = vec4(a * 2.0 - 1.0, 0.0, 1.0); }`;

/* ------------------------------ a little vector maths ------------------------------ */

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

function compile(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`3D shader: ${gl.getShaderInfoLog(s)}`); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const x = gl.getActiveUniform(p, i); u[x.name] = gl.getUniformLocation(p, x.name); }
  return { p, u };
}

/* ------------------------------ the set ------------------------------ */

export class Stage3D {
  constructor(gl) {
    this.gl = gl;
    this.mesh = compile(gl, MESH_VS, MESH_FS);
    this.item = compile(gl, ITEM_VS, ITEM_FS);
    this.dof = compile(gl, QUAD_VS, DOF_FS);
    // The grid the photo is laid on.
    const v = new Float32Array((GRID + 1) * (GRID + 1) * 2), idx = new Uint16Array(GRID * GRID * 6);
    for (let y = 0, k = 0; y <= GRID; y++) for (let x = 0; x <= GRID; x++) { v[k++] = x / GRID; v[k++] = y / GRID; }
    for (let y = 0, k = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) { const i = y * (GRID + 1) + x; idx.set([i, i + 1, i + GRID + 1, i + 1, i + GRID + 2, i + GRID + 1], k); k += 6; }
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.count = idx.length;
    this.scenes = new Map();
    this.target = null;
  }

  /** A target with depth, for drawing the set before its focus is applied. */
  ensureTarget(w, h) {
    const gl = this.gl;
    if (this.target?.w === w && this.target?.h === h) return this.target;
    const t = gl.createTexture(), levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    return (this.target = { t, f, rb, w, h });
  }

  /** Loads a scene: { image, fg, bg, depth, bgdepth (URLs), info }. upload(src) makes a texture. */
  async load(name, a, upload) {
    if (this.scenes.has(name)) return this.scenes.get(name);
    const gl = this.gl;
    const bitmap = async (url) => createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'premultiply' });
    const depthTex = async (url) => {
      const raw = new Uint16Array(await (await fetch(url)).arrayBuffer()), [w, h] = a.info.depth, f = new Float32Array(raw.length);
      for (let i = 0; i < raw.length; i++) f[i] = raw[i] / 65535;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, f);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return { t, data: f, w, h };
    };
    const [image, fg, bg, depth, bgdepth] = await Promise.all([bitmap(a.image), bitmap(a.fg), bitmap(a.bg), depthTex(a.depth), depthTex(a.bgdepth)]);
    const i = a.info, long = 0.7; // phone photos: about 70° across their long side
    const tx = i.w >= i.h ? long : (long * i.w) / i.h, ty = i.h >= i.w ? long : (long * i.h) / i.w;
    const s = { name, info: i, image: upload(image), fg: upload(fg), bg: upload(bg), depth, bgdepth, tx, ty, zn: 1, zf: a.range ?? 3.5 };
    this.scenes.set(name, s);
    return s;
  }

  /** How near (0 far … 1 near) the photo is at (u, v). */
  nearAt(s, u, v, layer = 'depth') {
    const d = s[layer], x = clamp(u) * (d.w - 1), y = clamp(v) * (d.h - 1), x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(d.w - 1, x0 + 1), y1 = Math.min(d.h - 1, y0 + 1), fx = x - x0, fy = y - y0;
    return lerp(lerp(d.data[y0 * d.w + x0], d.data[y0 * d.w + x1], fx), lerp(d.data[y1 * d.w + x0], d.data[y1 * d.w + x1], fx), fy);
  }
  /** The world point at (u, v). */
  world(s, u, v, layer) {
    const n = this.nearAt(s, u, v, layer), Z = 1 / (n * (1 / s.zn - 1 / s.zf) + 1 / s.zf);
    return [(u * 2 - 1) * s.tx * Z, (v * 2 - 1) * s.ty * Z, Z];
  }
  /** A spot by name ('top', 'middle', …) or [u, v]. */
  spot(s, sp) {
    if (Array.isArray(sp)) return { x: sp[0], y: sp[1], light: s.info.light };
    return s.info.spots.find((x) => x.name === sp) ?? s.info.spots[0];
  }

  /**
   * The camera at this moment. c: { pos: [x, y, z] (from where the photo was taken; 1 = the nearest thing's distance),
   * look: spot name, [u, v] or 'subject' (or none: straight ahead), zoom (1 = the photo's own framing), roll (degrees) }.
   */
  camera(s, c, aspect) {
    const C = c.pos ?? [0, 0, 0];
    let f = [0, 0, 1];
    if (c.target || (c.look !== undefined && c.look !== null)) {
      let T = c.target;
      if (!T) { const sp = c.look === 'subject' && s.info.subject ? { x: s.info.subject.centre[0], y: s.info.subject.centre[1] } : this.spot(s, c.look); T = this.world(s, sp.x, sp.y); }
      f = unit(sub(T, C));
      // Never so far round that the edge of the photo shows.
      const lim = 0.75;
      const ax = clamp(Math.atan2(f[0], f[2]), -lim * Math.atan(s.tx), lim * Math.atan(s.tx)), ay = clamp(Math.atan2(f[1], f[2]), -lim * Math.atan(s.ty), lim * Math.atan(s.ty));
      f = unit([Math.tan(ax), Math.tan(ay), 1]);
    }
    if (c.pan) f = unit([f[0] + Math.tan((c.pan * Math.PI) / 180), f[1], f[2]]);
    if (c.tilt) f = unit([f[0], f[1] + Math.tan((c.tilt * Math.PI) / 180), f[2]]);
    let r = unit(cross(f, [0, -1, 0])), d = cross(f, r);
    const roll = ((c.roll ?? 0) * Math.PI) / 180;
    if (roll) { const cs = Math.cos(roll), sn = Math.sin(roll); [r, d] = [add(mul(r, cs), mul(d, sn)), add(mul(d, cs), mul(r, -sn))]; }
    // The widest view that stays inside the photo, made narrower by zoom; a camera moved back or aside sees more of
    // the world, so it is narrowed again to keep the photo's edges out of the frame.
    const guard = 1 + Math.max(0, -C[2]) * 1.4 + (Math.abs(C[0]) + Math.abs(C[1])) * 1.6 + Math.abs(Math.atan2(f[0], f[2])) * 0.8 + Math.abs(Math.atan2(f[1], f[2])) * 0.8;
    const fit = Math.min(s.ty, s.tx / aspect) * 0.9, tv = fit / Math.max(0.2, (c.zoom ?? 1) * guard);
    return { C, r, d, f, tv, th: tv * aspect };
  }
  rot(cam) { const { r, d, f } = cam; return [r[0], d[0], f[0], r[1], d[1], f[1], r[2], d[2], f[2]]; }
  /** Where a world point lands on the frame (0–1, y down), and how far it is. */
  project(cam, p) {
    const q = sub(p, cam.C), x = dot(q, cam.r), y = dot(q, cam.d), z = dot(q, cam.f);
    return { u: 0.5 + x / (z * cam.th) / 2, v: 0.5 + y / (z * cam.tv) / 2, z };
  }

  /**
   * Where a product goes: { corners [c0..c3], P, n, shadow corners, light } for an item
   * { spot, size (share of the subject's width), rot, lift, face, drop (0–1 still to fall), scale }.
   */
  place(s, it, tex, t = {}) {
    const sp = this.spot(s, it.spot ?? 'top'), layer = 'depth';
    const P = this.world(s, sp.x, sp.y, layer), e = 0.012, facing = unit(mul(P, -1));
    // The surface's slope from the depth around the spot; across an edge (depth jumps) it can't be trusted.
    const c0 = this.nearAt(s, sp.x, sp.y), jump = Math.max(...[[e, 0], [-e, 0], [0, e], [0, -e]].map(([dx, dy]) => Math.abs(this.nearAt(s, sp.x + dx, sp.y + dy) - c0)));
    let n = facing;
    if (jump < 0.05) {
      n = unit(cross(sub(this.world(s, sp.x + e, sp.y, layer), this.world(s, sp.x - e, sp.y, layer)), sub(this.world(s, sp.x, sp.y + e, layer), this.world(s, sp.x, sp.y - e, layer))));
      if (dot(n, P) > 0) n = mul(n, -1);
    }
    n = unit(lerp3(n, facing, it.face ?? 0.55));
    let right = unit(sub([1, 0, 0], mul(n, n[0])));
    let down = cross(right, n);
    const a = ((it.rot ?? 0) * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
    [right, down] = [add(mul(right, cs), mul(down, sn)), add(mul(down, cs), mul(right, -sn))];
    // Size: a share of how wide the photo is at that distance (so it reads the same in every photo).
    const Z = P[2], span = 2 * s.tx * Z;
    const w = span * (it.size ?? 0.15) * (t.scale ?? 1), h = (w * tex.h) / tex.w;
    const fall = (t.drop ?? 0) * (it.dropHeight ?? 0.35) * Z, lift = (it.lift ?? 0.004) * Z;
    const centre = add(add(P, mul(n, lift)), [0, -fall, 0]);
    const corners = (c, k = 1) => [add(add(c, mul(right, (-w * k) / 2)), mul(down, (-h * k) / 2)), add(add(c, mul(right, (w * k) / 2)), mul(down, (-h * k) / 2)), add(add(c, mul(right, (w * k) / 2)), mul(down, (h * k) / 2)), add(add(c, mul(right, (-w * k) / 2)), mul(down, (h * k) / 2))];
    // Its shadow: on the surface, pushed away from the light, softer and lighter the higher it is.
    const away = add(mul(right, w * 0.06), mul(down, h * 0.09 + fall * 0.4));
    const sc = add(add(P, mul(n, lift * 0.4)), away);
    const L = sp.light ?? s.info.light, lum = (L[0] * 0.3 + L[1] * 0.55 + L[2] * 0.15) / 255, g = s.info.light;
    const avg = (g[0] + g[1] + g[2]) / 3 || 1;
    const match = it.light ?? 0.7, k = lerp(1, clamp(Math.sqrt(lum / 0.42), 0.5, 1.08), match);
    const tint = [L[0], L[1], L[2]].map((v) => lerp(1, clamp((v + 30) / ((L[0] + L[1] + L[2]) / 3 + 30), 0.85, 1.15), 0.5 * match));
    return { corners: corners(centre), shadow: corners(sc, 1 + fall * 0.8), P: centre, n, w, light: tint.map((x) => x * k), height: fall };
  }

  /** Draws the set into its own target, then into fb with its focus. items: [{ tex, place, o, sweep }] */
  render(s, cam, items, fb, { W, H, focus, aperture = 0, maxBlur = 26 }) {
    const gl = this.gl, T = this.ensureTarget(W, H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.f);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.disable(gl.BLEND);
    const rot = this.rot(cam), fz = focus ?? 1.2, dof = [fz, aperture, 0];
    // The photo: background first, then the subject in front of it.
    const m = this.mesh, u = m.u;
    gl.useProgram(m.p);
    gl.bindVertexArray(this.vao);
    gl.uniform2f(u.u_t, s.tx, s.ty); gl.uniform2f(u.u_z, s.zn, s.zf);
    gl.uniformMatrix3fv(u.u_rot, false, rot); gl.uniform3f(u.u_pos, ...cam.C); gl.uniform2f(u.u_out, cam.th, cam.tv);
    gl.uniform1f(u.u_ext, 0.08); gl.uniform3f(u.u_dof, ...dof);
    gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.u_img, 0);
    gl.activeTexture(gl.TEXTURE1); gl.uniform1i(u.u_depth, 1);
    for (const [img, dep, fgFlag] of [[s.bg, s.bgdepth, 0], [s.fg, s.depth, 1]]) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, img.t);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, dep.t);
      gl.uniform1i(u.u_fg, fgFlag);
      gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    // Products: shadows (no depth written), then the pieces, then their focus.
    const it = this.item, v = it.u;
    gl.useProgram(it.p);
    gl.uniformMatrix3fv(v.u_rot, false, rot); gl.uniform3f(v.u_pos, ...cam.C); gl.uniform2f(v.u_out, cam.th, cam.tv); gl.uniform3f(v.u_dof, ...dof);
    gl.uniform1i(v.u_tex, 0);
    const corners = (c) => { gl.uniform3f(v.u_c0, ...c[0]); gl.uniform3f(v.u_c1, ...c[1]); gl.uniform3f(v.u_c2, ...c[2]); gl.uniform3f(v.u_c3, ...c[3]); };
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.depthMask(false);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -4);
    for (const x of items) {
      if (x.o <= 0.001) continue;
      gl.bindTexture(gl.TEXTURE_2D, x.tex.t);
      corners(x.place.shadow);
      gl.uniform1i(v.u_mode, 1); gl.uniform1f(v.u_o, x.o * (x.shadow ?? 0.5) * (1 - Math.min(0.7, x.place.height * 2))); gl.uniform1f(v.u_bias, 2.6 + x.place.height * 8);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthMask(true);
    for (const x of items) {
      if (x.o <= 0.001) continue;
      gl.bindTexture(gl.TEXTURE_2D, x.tex.t);
      corners(x.place.corners);
      gl.uniform1i(v.u_mode, 0); gl.uniform1f(v.u_o, x.o); gl.uniform1f(v.u_bias, 0); gl.uniform3f(v.u_light, ...x.place.light);
      gl.uniform4f(v.u_sweep, ...(x.sweep ?? [0, 0, 0, 0]));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    // Their focus goes in the alpha, where the blur is read from.
    gl.disable(gl.BLEND);
    gl.colorMask(false, false, false, true);
    for (const x of items) {
      if (x.o <= 0.5) continue;
      gl.bindTexture(gl.TEXTURE_2D, x.tex.t);
      corners(x.place.corners);
      gl.uniform1i(v.u_mode, 2);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.colorMask(true, true, true, true);
    gl.disable(gl.DEPTH_TEST);
    // Focus.
    gl.bindTexture(gl.TEXTURE_2D, T.t); gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb.f);
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.dof.p);
    gl.uniform1i(this.dof.u.u_src, 0); gl.uniform2f(this.dof.u.u_res, W, H); gl.uniform1f(this.dof.u.u_max, maxBlur * (W / 1080));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
