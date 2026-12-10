// Grounds: everything that can be behind a product, drawn by the graphics chip from a few numbers, so a camera can
// pan or zoom across them forever without running out. Each kind takes four colours (from a palette) and eight
// numbers (p0, p1); `make(kind, palette, r)` picks the numbers. Kinds × palettes × numbers: thousands of grounds.

const HEAD = `#version 300 es
precision highp float;
uniform vec2 u_res;
uniform vec4 u_cam;
uniform float u_A;
uniform float u_t;
uniform float u_seed;
uniform vec3 u_c0;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform vec4 u_p0;
uniform vec4 u_p1;
out vec4 o;
vec2 world() {
  vec2 f = gl_FragCoord.xy / u_res;
  f.y = 1.0 - f.y;
  vec2 q = (f - 0.5) * vec2(1.0, u_A) / u_cam.z;
  float c = cos(u_cam.w), s = sin(u_cam.w);
  q = mat2(c, s, -s, c) * q;
  return u_cam.xy + q;
}
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21) + u_seed * 0.0137); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p) { float n = h21(p); return vec2(n, h21(p + n + 17.0)); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
float band(float x, float duty) { float w = fwidth(x) + 1e-4; float f = fract(x); return smoothstep(duty - w, duty + w, f) * (1.0 - smoothstep(1.0 - w, 1.0, f)) + (1.0 - smoothstep(0.0, w, f)) * 0.0; }
float checker(vec2 x) { vec2 w = fwidth(x) + 1e-4; vec2 i = 2.0 * (abs(fract((x - 0.5 * w) * 0.5) - 0.5) - abs(fract((x + 0.5 * w) * 0.5) - 0.5)) / w; return 0.5 - 0.5 * i.x * i.y; }
vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c) * p; }
`;
const MAIN = `
void main() {
  vec3 c = ground(world());
  c += (h21(gl_FragCoord.xy + 0.5) - 0.5) / 160.0;
  o = vec4(c, 1.0);
}`;

/** n numbers between the pairs given; a plain number is kept as it is. */
const pick = (r, spec) => spec.map((x) => (Array.isArray(x) ? +(x[0] + (x[1] - x[0]) * r()).toFixed(3) : x));

/**
 * Each kind: glsl (a ground(p) function; p is the world point, the frame is 1 wide and u_A tall), p0/p1 (ranges),
 * cols (palette → c0…c3), moods (what it suits), still (true: it doesn't move by itself).
 */
export const GROUNDS = {
  solid: {
    moods: ['minimal', 'classic', 'bold'],
    p0: [[0.2, 0.7], [0.3, 0.5], 0, 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.bg, q.bg2, q.light, q.accent],
    glsl: `vec3 ground(vec2 p) {
  vec2 c = vec2(0.5, u_A * u_p0.y);
  float d = length((p - c) * vec2(1.0, 0.75));
  return mix(u_c0 * (1.0 + u_p0.x * 0.18), u_c0 * (1.0 - u_p0.x * 0.32), smoothstep(0.0, 1.25, d));
}`,
  },
  sweep: {
    moods: ['classic', 'minimal', 'luxe'],
    p0: [[0.56, 0.72], [0.04, 0.12], 0, 0], p1: [[0.32, 0.68], [0.28, 0.52], [0.35, 0.6], [0.25, 0.6]],
    cols: (q) => [q.bg, q.bg2, q.light, q.accent],
    glsl: `vec3 ground(vec2 p) {
  float hz = u_A * u_p0.x, soft = u_p0.y * u_A + 0.001;
  vec3 col = mix(u_c0, u_c1, smoothstep(hz - soft, hz + soft, p.y));
  vec2 lc = vec2(u_p1.x, u_A * u_p1.y);
  vec2 d = (p - lc) * vec2(1.0, 1.25);
  col = mix(col, u_c2, exp(-dot(d, d) / (u_p1.z * u_p1.z)) * u_p1.w);
  col *= 1.0 - 0.2 * smoothstep(0.35, 1.0, length((p - vec2(0.5, u_A * 0.5)) / vec2(0.85, u_A * 0.85)));
  return col;
}`,
  },
  spot: {
    moods: ['luxe', 'dark', 'classic'],
    p0: [[0.4, 0.6], [0.28, 0.45], [0.62, 0.74], 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.dark, q.light, q.light, q.accent],
    glsl: `vec3 ground(vec2 p) {
  float x0 = u_p0.x, w = u_p0.y, fl = u_A * u_p0.z, top = -0.3;
  float t = clamp((p.y - top) / (fl - top), 0.0, 1.0);
  float hw = mix(w * 0.12, w, t);
  float beam = smoothstep(hw, hw * 0.55, abs(p.x - x0)) * smoothstep(top, fl, p.y + 0.25) * step(p.y, fl + 0.02);
  float haze = 0.75 + 0.25 * fbm(p * 4.0 + vec2(0.0, u_t * 0.06));
  vec3 col = u_c0;
  col = mix(col, u_c1, beam * 0.38 * haze);
  vec2 d = (p - vec2(x0, fl)) / vec2(w * 1.25, w * 0.32);
  col = mix(col, u_c2 * 0.85, exp(-dot(d, d)) * 0.8);
  col *= mix(1.0, 0.8, smoothstep(fl, fl + 0.4, p.y));
  return col;
}`,
  },
  duo: {
    moods: ['bold', 'playful', 'minimal'],
    p0: [[-1.2, 1.2], [-0.15, 0.15], [0.001, 0.004], [0, 1]], p1: [[0.22, 0.36], [0.35, 0.5], 0, 0],
    cols: (q) => [q.bg, q.accent, q.bg2, q.light],
    glsl: `vec3 ground(vec2 p) {
  vec2 n = vec2(cos(u_p0.x), sin(u_p0.x));
  float s = dot(p - vec2(0.5, u_A * 0.5), n) - u_p0.y;
  vec3 col = mix(u_c0, u_c1, smoothstep(-u_p0.z, u_p0.z, s));
  if (u_p0.w > 0.5) {
    vec2 c = vec2(0.5, u_A * u_p1.y);
    vec2 d = p - c;
    float arch = d.y < 0.0 ? length(d) - u_p1.x : abs(d.x) - u_p1.x;
    col = mix(col, u_c2, smoothstep(0.002, -0.002, arch));
  }
  return col;
}`,
  },
  silk: {
    moods: ['luxe', 'romantic', 'classic'],
    p0: [[1.6, 3.2], [-0.9, 0.9], [0.35, 0.8], [0.35, 0.75]], p1: [0, 0, 0, 0],
    cols: (q) => [q.bg, q.deep, q.light, q.accent],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = p * u_p0.x;
  vec2 dir = vec2(cos(u_p0.y), sin(u_p0.y));
  float warp = fbm(q * 0.7 + vec2(u_t * 0.03, 0.0)) * u_p0.z * 5.0 + fbm(q * 1.9 + 4.0) * u_p0.z * 1.5;
  float f = dot(q, dir) * 2.6 + warp;
  float hgt = sin(f) * 0.5 + 0.5;
  float slope = cos(f);
  vec3 col = mix(u_c1, u_c0, smoothstep(0.05, 0.95, hgt));
  col += u_c2 * pow(max(0.0, slope * 0.85 + 0.15), 10.0) * u_p0.w;
  col = mix(col, col * 0.85, pow(1.0 - hgt, 3.0) * 0.6);
  return col;
}`,
  },
  marble: {
    moods: ['luxe', 'minimal', 'classic'],
    p0: [[1.2, 2.6], [0.6, 1.4], [0.6, 1.4], 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.light, q.vein, q.bg, q.accent],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = p * u_p0.x;
  float n = fbm(q + fbm(q * 1.7 + 3.0) * 1.6);
  float v = abs(sin((q.x * 0.8 + q.y * 0.6 + n * u_p0.y * 5.0) * 2.2));
  float vein = pow(1.0 - v, 22.0 / u_p0.z) + 0.35 * pow(1.0 - abs(sin((q.y * 1.4 - q.x * 0.3 + n * 7.0) * 3.0)), 40.0);
  vec3 col = mix(u_c0, mix(u_c0, u_c2, 0.35), smoothstep(0.3, 0.8, fbm(q * 2.5 + 9.0)));
  return mix(col, u_c1, clamp(vein, 0.0, 1.0) * 0.8);
}`,
  },
  terrazzo: {
    moods: ['playful', 'bold', 'minimal'],
    p0: [[9, 16], [0.7, 1.2], [0.35, 0.7], 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.light, q.accent, q.accent2, q.deep],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = p * u_p0.x;
  vec2 i = floor(q), f = fract(q);
  vec3 col = u_c0 * (0.96 + 0.06 * vn(q * 3.0));
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 d = g + h22(i + g) - f;
    float ang = h21(i + g + 7.7) * 6.28;
    d = rot(d, ang); d.x *= 1.5;
    float sz = mix(0.1, 0.28, h21(i + g + 3.1)) * u_p0.y;
    float shp = length(d) + 0.04 * sin(atan(d.y, d.x) * 5.0 + ang * 3.0);
    float k = h21(i + g + 9.9);
    vec3 cc = k < 0.4 ? u_c1 : (k < 0.75 ? u_c2 : u_c3);
    if (h21(i + g + 1.3) < u_p0.z) col = mix(col, cc, smoothstep(sz, sz - 0.015, shp));
  }
  return col;
}`,
  },
  linen: {
    moods: ['minimal', 'classic', 'soft'],
    p0: [[0.8, 1.3], 0, 0, 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.bg, q.bg2, q.light, q.accent],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = p * u_p0.x * 330.0;
  float a = sin(q.x) * 0.5 + 0.5, b = sin(q.y) * 0.5 + 0.5;
  float weave = mix(a, b, step(0.5, fract((floor(q.x / 3.1416) + floor(q.y / 3.1416)) * 0.5)));
  float slub = fbm(vec2(p.x * 60.0, p.y * 4.0)) * 0.5 + fbm(vec2(p.x * 4.0, p.y * 60.0)) * 0.5;
  vec3 col = mix(u_c0, u_c1, smoothstep(0.0, 1.2, p.y / u_A) * 0.35);
  return col * (0.93 + 0.07 * weave) * (0.94 + 0.12 * slub);
}`,
  },
  paper: {
    moods: ['minimal', 'soft', 'playful'],
    p0: [[0.3, 1.0], 0, 0, 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.light, q.bg, q.bg2, q.accent],
    glsl: `vec3 ground(vec2 p) {
  vec3 col = u_c0 * (0.97 + 0.04 * fbm(p * 26.0));
  float fib = vn(vec2(p.x * 700.0, p.y * 70.0)) * vn(vec2(p.x * 70.0, p.y * 700.0));
  col *= 0.975 + 0.035 * fib;
  col = mix(col, col * u_c1 * 1.15, smoothstep(0.2, 1.0, p.y / u_A) * 0.15 * u_p0.x);
  return col;
}`,
  },
  gobo: {
    moods: ['classic', 'soft', 'luxe'],
    p0: [[-0.75, -0.35], [0.01, 0.035], [0.2, 0.8], [0, 1]], p1: [[2.0, 3.0], [1.6, 2.6], [0.04, 0.09], 0],
    cols: (q) => [q.bg, q.shade, q.warm, q.accent],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = rot(p - vec2(0.5, u_A * 0.5), u_p0.x);
  q.x += u_t * u_p0.z * 0.012;
  vec2 cell = q * u_p1.xy;
  vec2 f = fract(cell) - 0.5;
  float bar = u_p1.z * 2.5, soft = u_p0.y * 3.0;
  float pane = smoothstep(0.5 - bar - soft, 0.5 - bar + soft, max(abs(f.x), abs(f.y)));
  float win = smoothstep(1.0, 0.55, length(q / vec2(0.85, 1.25)));
  float light = (1.0 - pane) * win;
  if (u_p0.w > 0.5) light *= smoothstep(0.3, 0.55, fbm(q * 4.5 + vec2(u_t * 0.04, 2.0)));
  vec3 dim = u_c0 * mix(vec3(1.0), u_c1, 0.55) * 0.88;
  vec3 lit = u_c0 * 1.04 + u_c2 * 0.12;
  return mix(dim, lit, light);
}`,
  },
  bokeh: {
    moods: ['festive', 'romantic', 'dark', 'dreamy'],
    p0: [[0.7, 1.3], [0.35, 0.7], 0, 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.dark, q.deep, q.light, q.accent],
    glsl: `vec3 ground(vec2 p) {
  vec3 col = mix(u_c0, u_c1, smoothstep(0.0, u_A, p.y));
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec2 q = p * (3.5 + fk * 2.5) + vec2(fk * 3.7, -u_t * 0.12 * (1.0 + fk * 0.6));
    vec2 i = floor(q), f = fract(q);
    vec2 c = 0.2 + 0.6 * h22(i + fk * 13.0);
    float r = mix(0.14, 0.34, h21(i + 5.0 + fk)) * u_p0.x;
    float d = length(f - c);
    float on = step(1.0 - u_p0.y, h21(i + 9.0 + fk));
    float disc = smoothstep(r, r * 0.85, d) * (0.55 + 0.45 * smoothstep(r * 0.3, r, d));
    vec3 bc = mix(u_c2, u_c3, h21(i + 2.0 + fk));
    col += bc * disc * on * (0.42 - fk * 0.1) * (0.75 + 0.25 * sin(u_t * 1.7 + h21(i) * 6.28));
  }
  return col;
}`,
  },
  caustics: {
    moods: ['summer', 'dreamy', 'playful'],
    p0: [[0.7, 1.2], [0.6, 1.2], [0.5, 0.9], 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.water, q.deep, q.light, q.accent],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = mod(p * u_p0.x * 5.0, 6.28318) - 250.0;
  vec2 i = q;
  float c = 1.0, k = 0.005, t = u_t * 0.35 * u_p0.y + 23.0;
  for (int n = 0; n < 5; n++) {
    float tt = t * (1.0 - 3.5 / float(n + 1));
    i = q + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(q.x / (sin(i.x + tt) / k), q.y / (cos(i.y + tt) / k)));
  }
  c /= 5.0;
  c = 1.17 - pow(c, 1.4);
  float v = clamp(pow(abs(c), 8.0), 0.0, 1.0);
  vec3 col = mix(u_c0, u_c1, smoothstep(-0.2, u_A * 1.2, p.y));
  return col + u_c2 * v * u_p0.z;
}`,
  },
  sky: {
    moods: ['dreamy', 'soft', 'summer'],
    p0: [[0.8, 1.6], [0.3, 0.8], 0, 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.sky, q.light, q.white, q.accent],
    glsl: `vec3 ground(vec2 p) {
  vec3 col = mix(u_c0, u_c1, smoothstep(-0.3, u_A * 1.15, p.y));
  vec2 q = p * vec2(1.4, 2.8) * u_p0.x + vec2(u_t * 0.025, 0.0);
  float cl = fbm(q) * 0.7 + fbm(q * 2.2 + 4.0) * 0.3;
  float m = smoothstep(0.62 - u_p0.y * 0.25, 0.9, cl);
  col = mix(col, u_c2, m * 0.92);
  col = mix(col, u_c2 * 0.9 + u_c0 * 0.1, smoothstep(0.85, 1.0, cl) * 0.3);
  return col;
}`,
  },
  holo: {
    moods: ['bold', 'playful', 'dreamy'],
    p0: [[0.6, 1.4], [0.15, 0.5], 0, 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.bg, q.accent, q.light, q.accent2],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = p * u_p0.x * 1.8;
  float n = fbm(q + vec2(u_t * 0.05, -u_t * 0.035));
  float t = n * 1.6 + dot(p, vec2(0.35, 0.45)) + u_t * 0.025;
  vec3 col = mix(u_c0, u_c1, 0.5 + 0.5 * sin(t * 6.28));
  col = mix(col, u_c2, 0.5 + 0.5 * sin(t * 6.28 + 2.1));
  col = mix(col, u_c3, 0.25 + 0.25 * sin(t * 4.0 + 4.2));
  vec3 rb = 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
  return mix(col, col * 0.7 + rb * 0.4, u_p0.y);
}`,
  },
  check: {
    moods: ['playful', 'bold', 'retro'],
    p0: [[5, 11], [0, 1], [0, 1], 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.light, q.accent, q.bg, q.deep],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = p - vec2(0.5, u_A * 0.5);
  if (u_p0.y > 0.5) {
    float hz = -u_A * 0.15;
    float d = max(q.y - hz, 0.03);
    q = vec2(q.x / d, 1.0 / d) * 0.22 + vec2(0.0, u_t * 0.25);
  }
  q += vec2(sin(q.y * 5.0 + u_t), sin(q.x * 5.0 + u_t * 0.8)) * 0.015 * u_p0.z;
  return mix(u_c0, u_c1, checker(q * u_p0.x));
}`,
  },
  stripes: {
    moods: ['playful', 'bold', 'retro'],
    p0: [[-1.2, 1.2], [5, 14], [0, 0.5], [0.4, 0.6]], p1: [0, 0, 0, 0],
    cols: (q) => [q.light, q.accent, q.bg, q.deep],
    glsl: `vec3 ground(vec2 p) {
  float x = dot(p, vec2(cos(u_p0.x), sin(u_p0.x))) * u_p0.y + u_t * u_p0.z;
  float w = fwidth(x) + 1e-4, f = fract(x);
  float k = smoothstep(u_p0.w - w, u_p0.w + w, f) * (1.0 - smoothstep(1.0 - w, 1.0, f));
  return mix(u_c0, u_c1, k);
}`,
  },
  gingham: {
    moods: ['playful', 'soft', 'retro'],
    p0: [[7, 14], 0, 0, 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.white, q.accent, q.bg, q.deep],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = p * u_p0.x;
  vec2 w = fwidth(q) + 1e-4;
  vec2 f = fract(q);
  vec2 s = smoothstep(0.5 - w, 0.5 + w, f) * (1.0 - smoothstep(1.0 - w, vec2(1.0), f));
  float k = (s.x + s.y) * 0.5;
  vec3 col = mix(u_c0, mix(u_c0, u_c1, 0.55), k * 2.0 * (1.0 - s.x * s.y));
  col = mix(col, u_c1, s.x * s.y);
  return col * (0.96 + 0.04 * vn(p * 500.0));
}`,
  },
  dots: {
    moods: ['playful', 'retro', 'soft'],
    p0: [[6, 12], [0.35, 0.6], [0, 0.4], 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.bg, q.light, q.accent, q.deep],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = p * u_p0.x + vec2(u_t * u_p0.z, u_t * u_p0.z * 0.5);
  q.x += 0.5 * mod(floor(q.y), 2.0);
  float d = length(fract(q) - 0.5), r = u_p0.y * 0.5, aa = fwidth(d) + 1e-4;
  return mix(u_c0, u_c1, smoothstep(r + aa, r - aa, d));
}`,
  },
  glitter: {
    moods: ['festive', 'bold', 'luxe'],
    p0: [[0.8, 1.2], [0.5, 1.0], 0, 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.deep, q.dark, q.light, q.accent],
    glsl: `vec3 ground(vec2 p) {
  vec3 col = mix(u_c0, u_c1, smoothstep(0.0, u_A, p.y) * 0.6 + fbm(p * 3.0) * 0.4);
  vec2 q = p * 240.0 * u_p0.x;
  vec2 i = floor(q);
  float h = h21(i);
  float tw = pow(max(0.0, sin(u_t * (2.0 + h * 5.0) + h * 40.0)), 14.0);
  float sp = step(1.0 - u_p0.y * 0.1, h21(i + 3.3));
  col += mix(u_c2, u_c3, h21(i + 7.0)) * sp * (0.2 + tw * 1.6);
  return col;
}`,
  },
  velvet: {
    moods: ['luxe', 'dark', 'romantic'],
    p0: [[1.0, 2.0], 0, 0, 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.velvet, q.dark, q.light, q.accent],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = p * u_p0.x * 2.0;
  float n = fbm(q + fbm(q * 2.0 + vec2(0.0, u_t * 0.02)));
  vec3 col = mix(u_c1, u_c0, smoothstep(0.2, 0.75, n));
  col += u_c2 * pow(smoothstep(0.55, 0.85, n), 3.0) * 0.22;
  return col * (0.92 + 0.08 * vn(p * 900.0));
}`,
  },
  sunset: {
    moods: ['retro', 'bold', 'summer'],
    p0: [[0.4, 0.55], [0.2, 0.3], [0.6, 1.0], 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.sky, q.warm, q.sun, q.accent],
    glsl: `vec3 ground(vec2 p) {
  vec3 col = mix(u_c0, u_c1, smoothstep(0.0, u_A * 0.7, p.y));
  vec2 sc = vec2(0.5, u_A * u_p0.x);
  float r = u_p0.y, d = length(p - sc);
  float sun = smoothstep(r, r - 0.003, d);
  float lines = step(0.55, fract((p.y - sc.y) * 26.0 - u_t * 0.3)) * step(sc.y, p.y);
  col = mix(col, u_c2, sun * (1.0 - lines * u_p0.z * smoothstep(sc.y, sc.y + r, p.y) * 1.4));
  col += u_c2 * exp(-d * d / (r * r * 5.0)) * 0.22;
  return col;
}`,
  },
  wood: {
    moods: ['classic', 'soft', 'minimal'],
    p0: [[0.7, 1.3], 0, 0, 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.wood, q.woodDark, q.light, q.accent],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = (p - vec2(-0.4, -0.6)) * u_p0.x * 3.0;
  float n = fbm(q * vec2(1.0, 5.0));
  float rings = fract(length(q * vec2(0.35, 1.0)) * 5.0 + n * 2.2);
  float g = vn(vec2(p.x * 260.0, p.y * 9.0));
  vec3 col = mix(u_c0, u_c1, smoothstep(0.25, 0.85, rings) * 0.55 + g * 0.22);
  return col * (0.96 + 0.06 * fbm(p * 8.0));
}`,
  },
  sand: {
    moods: ['summer', 'soft', 'minimal'],
    p0: [[0.7, 1.3], 0, 0, 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.sand, q.sandDark, q.light, q.accent],
    glsl: `vec3 ground(vec2 p) {
  float n = fbm(p * 3.0);
  float rip = sin((p.y + n * 0.25 + p.x * 0.2) * 55.0 * u_p0.x) * 0.5 + 0.5;
  vec3 col = mix(u_c0, u_c1, rip * 0.3 + n * 0.35);
  return col * (0.92 + 0.08 * h21(floor(p * 1100.0)));
}`,
  },
  grid: {
    moods: ['playful', 'minimal', 'retro'],
    p0: [[12, 22], 0, 0, 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.light, q.accent, q.bg, q.deep],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = p * u_p0.x;
  vec2 g = abs(fract(q - 0.5) - 0.5) / (fwidth(q) * 1.2);
  float line = 1.0 - min(min(g.x, g.y), 1.0);
  vec2 q2 = q / 5.0;
  vec2 g2 = abs(fract(q2 - 0.5) - 0.5) / (fwidth(q2) * 1.6);
  float major = 1.0 - min(min(g2.x, g2.y), 1.0);
  return mix(u_c0, u_c1, clamp(line * 0.35 + major * 0.6, 0.0, 1.0));
}`,
  },
  rays: {
    moods: ['bold', 'retro', 'festive'],
    p0: [[10, 22], [0.4, 0.55], [0.2, 1.0], 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.light, q.accent, q.bg, q.deep],
    glsl: `vec3 ground(vec2 p) {
  vec2 d = p - vec2(0.5, u_A * u_p0.y);
  float a = atan(d.y, d.x) + u_t * u_p0.z * 0.15;
  float s = sin(a * u_p0.x);
  float k = smoothstep(-fwidth(s) * 1.5, fwidth(s) * 1.5, s);
  vec3 col = mix(u_c0, u_c1, k);
  return col * (1.0 - 0.25 * smoothstep(0.25, 1.3, length(d)));
}`,
  },
  mesh: {
    moods: ['dreamy', 'soft', 'bold', 'minimal'],
    p0: [[0.15, 0.3], 0, 0, 0], p1: [0, 0, 0, 0],
    cols: (q) => [q.bg, q.accent, q.light, q.accent2],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = p / vec2(1.0, u_A);
  vec2 w = q + u_p0.x * vec2(fbm(q * 2.0 + u_t * 0.05), fbm(q * 2.0 + 5.0 - u_t * 0.04)) - u_p0.x * 0.5;
  vec2 a1 = vec2(0.15 + 0.1 * sin(u_t * 0.3), 0.18), a2 = vec2(0.85, 0.3 + 0.1 * cos(u_t * 0.25));
  vec2 a3 = vec2(0.25, 0.82 + 0.05 * sin(u_t * 0.2)), a4 = vec2(0.85 + 0.05 * sin(u_t * 0.22), 0.85);
  float w1 = 1.0 / (0.02 + dot(w - a1, w - a1)), w2 = 1.0 / (0.02 + dot(w - a2, w - a2));
  float w3 = 1.0 / (0.02 + dot(w - a3, w - a3)), w4 = 1.0 / (0.02 + dot(w - a4, w - a4));
  w1 *= w1; w2 *= w2; w3 *= w3; w4 *= w4;
  return (u_c0 * w1 + u_c1 * w2 + u_c2 * w3 + u_c3 * w4) / (w1 + w2 + w3 + w4);
}`,
  },
  grain: {
    moods: ['minimal', 'soft', 'bold'],
    p0: [[-1.2, 1.2], [0.6, 1.0], 0, 0], p1: [[0.2, 0.8], [0.2, 0.8], [0.25, 0.5], 0],
    cols: (q) => [q.bg, q.accent, q.light, q.deep],
    glsl: `vec3 ground(vec2 p) {
  vec2 q = p / vec2(1.0, u_A);
  float s = dot(q - 0.5, vec2(cos(u_p0.x), sin(u_p0.x))) + 0.5;
  vec3 col = mix(u_c0, u_c1, smoothstep(-0.1, 1.1, s));
  vec2 d = (q - u_p1.xy) / u_p1.z;
  col = mix(col, u_c2, exp(-dot(d, d)) * 0.8);
  return col + (h21(floor(gl_FragCoord.xy) + floor(u_t * 12.0)) - 0.5) * 0.09 * u_p0.y;
}`,
  },
};

export const KINDS = Object.keys(GROUNDS);

/** The program text for a kind. */
export const source = (kind) => HEAD + (GROUNDS[kind] ?? GROUNDS.solid).glsl + MAIN;

/** A ground of this kind in this palette: { kind, c: [4 hex], p0, p1, seed }. */
export function make(kind, palette, r) {
  const g = GROUNDS[kind] ?? GROUNDS.solid;
  return { kind, c: g.cols(palette), p0: pick(r, g.p0), p1: pick(r, g.p1), seed: Math.floor(r() * 1000) };
}

/** Kinds that suit a mood (any of them). */
export const forMood = (...moods) => KINDS.filter((k) => GROUNDS[k].moods.some((m) => moods.includes(m)));
