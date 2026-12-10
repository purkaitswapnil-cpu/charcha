// The graphics-chip programs every reel uses: pictures (products, props, words), the finishing look, and the changes
// between shots. Grounds have their own file (grounds.js).

export const QUAD_VS = `#version 300 es
in vec2 a;
out vec2 v;
void main() { v = a; gl_Position = vec4(a * 2.0 - 1.0, 0.0, 1.0); }`;

/** A picture placed in the world: moved, turned, squashed, tilted in depth, seen by the camera. */
export const SPRITE_VS = `#version 300 es
in vec2 a;
uniform vec2 u_size;   // world width, height
uniform vec2 u_pos;    // where its pivot is, in the world
uniform vec2 u_pivot;  // the point it turns about, 0-1 of itself
uniform float u_rot;
uniform vec2 u_scale;
uniform vec2 u_tilt;   // turned in depth about x and y
uniform vec4 u_cam;    // camera x, y, zoom, turn
uniform float u_A;     // frame height / width
uniform vec4 u_uv;     // the part of the picture used
uniform vec2 u_off;    // extra offset in the world (a shadow)
out vec2 v_uv;
out vec2 v_l;
void main() {
  vec2 l = (a - u_pivot) * u_size * u_scale;
  float cy = cos(u_tilt.y), sy = sin(u_tilt.y), cx = cos(u_tilt.x), sx = sin(u_tilt.x);
  vec3 p = vec3(l.x * cy, l.y, -l.x * sy);
  p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
  float w = 1.0 + p.z * 1.4;
  vec2 q = p.xy;
  float c = cos(u_rot), s = sin(u_rot);
  q = mat2(c, s, -s, c) * q;
  vec2 d = u_pos + q / w + u_off - u_cam.xy;
  float cc = cos(-u_cam.w), ss = sin(-u_cam.w);
  d = mat2(cc, ss, -ss, cc) * d * u_cam.z;
  vec2 clip = vec2(d.x * 2.0, -d.y * 2.0 / u_A);
  gl_Position = vec4(clip * w, 0.0, w);
  v_uv = mix(u_uv.xy, u_uv.zw, a);
  v_l = a;
}`;

export const SPRITE_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec2 v_l;
uniform sampler2D u_tex;
uniform float u_o;      // how much it shows
uniform vec4 u_tint;    // colour, how much
uniform float u_bias;   // softness (a blurrier copy of the picture)
uniform int u_mode;     // 0 picture, 1 one colour (shadows, outlines)
uniform vec3 u_col;
uniform vec4 u_sweep;   // a band of light: where (0-1), width, strength, angle
uniform float u_reveal; // shown from the left up to here
uniform float u_bright;
uniform vec4 u_round;   // rounded corners for photos: radius (0-0.5), aspect
uniform float u_fade;   // fades out downwards (reflections)
out vec4 o;
void main() {
  vec4 c = texture(u_tex, v_uv, u_bias);
  if (u_round.x > 0.0) {
    vec2 q = abs(v_l - 0.5) * vec2(u_round.y, 1.0);
    vec2 h = vec2(0.5 * u_round.y, 0.5) - u_round.x;
    float d = length(max(q - h, 0.0)) - u_round.x;
    c *= 1.0 - smoothstep(-0.002, 0.002, d);
  }
  if (u_mode == 1) { o = vec4(u_col * c.a, c.a) * u_o; }
  else {
    c.rgb = mix(c.rgb, u_tint.rgb * c.a, u_tint.a);
    c.rgb *= u_bright;
    if (u_sweep.z > 0.0) {
      float d = dot(v_l - 0.5, vec2(cos(u_sweep.w), sin(u_sweep.w))) + 0.5;
      float band = smoothstep(u_sweep.y, 0.0, abs(d - u_sweep.x));
      float lum = dot(c.rgb, vec3(0.3, 0.55, 0.15)) / max(c.a, 1e-3);
      c.rgb += vec3(band * u_sweep.z * (0.25 + lum * lum)) * c.a;
    }
    o = c * u_o;
  }
  float r = u_reveal * 1.06;
  o *= 1.0 - smoothstep(r - 0.03, r, v_l.x);
  if (u_fade > 0.0) o *= pow(clamp(1.0 - v_l.y, 0.0, 1.0), u_fade);
}`;

/** The finished look: exposure, contrast, colour, warmth, fade, vignette, grain, bloom, leaks, halftone, VHS. */
export const POST_FS = `#version 300 es
precision highp float;
in vec2 v;
out vec4 o;
uniform sampler2D u_src;
uniform vec2 u_res;
uniform float u_t;
uniform vec4 u_a;   // exposure, contrast, saturation, warmth
uniform vec4 u_b;   // tint, vignette, grain, colour fringe
uniform vec4 u_c;   // fade, halftone, vhs, bloom
uniform vec4 u_d;   // leak, leak speed, sharpen, -
uniform vec3 u_leak;
uniform vec3 u_shadows;
uniform vec3 u_highs;
uniform float u_split;
uniform vec4 u_mb;  // motion blur: across, down (per frame, 0-1 of the frame), zoom, turn
uniform vec4 u_e;   // on the beat: flash, dip to black, colour split, blur
uniform vec4 u_e2;  // on the beat: zoom blur, exposure, glow, strobe
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 fetch(vec2 uv, float lod, float ca) {
  if (ca > 0.0) { vec2 d = (uv - 0.5) * ca * 0.012; return vec3(textureLod(u_src, uv - d, lod).r, textureLod(u_src, uv, lod).g, textureLod(u_src, uv + d, lod).b); }
  return textureLod(u_src, uv, lod).rgb;
}
void main() {
  vec2 uv = v;
  if (u_c.z > 0.0) {
    float line = floor(uv.y * u_res.y / 4.0);
    uv.x += (h(vec2(line, floor(u_t * 15.0))) - 0.5) * 0.006 * u_c.z * step(0.85, h(vec2(floor(u_t * 15.0), line * 0.1)));
  }
  float ca = u_b.w + u_e.z * 3.0, lod = u_e.w * 4.0;
  vec2 q0 = uv - 0.5;
  // Camera movement smears the picture along the way it moves, as a real shutter would.
  vec2 mv = u_mb.xy + q0 * (u_mb.z + u_e2.x * 0.12) + vec2(-q0.y, q0.x * u_res.x / u_res.y) * u_mb.w;
  vec3 col;
  if (length(mv * u_res) > 1.5) {
    col = vec3(0.0);
    for (int i = 0; i < 14; i++) col += fetch(uv + mv * (float(i) / 13.0 - 0.5), lod, ca);
    col /= 14.0;
  } else col = fetch(uv, lod, ca);
  if (u_d.z > 0.0) {
    vec2 px = 1.0 / u_res;
    vec3 blur = (texture(u_src, uv + vec2(px.x, 0)).rgb + texture(u_src, uv - vec2(px.x, 0)).rgb + texture(u_src, uv + vec2(0, px.y)).rgb + texture(u_src, uv - vec2(0, px.y)).rgb) * 0.25;
    col += (col - blur) * u_d.z;
  }
  float glow = u_c.w + u_e2.z;
  if (glow > 0.0) {
    vec3 bl = (textureLod(u_src, uv, 3.5).rgb + textureLod(u_src, uv, 5.0).rgb + textureLod(u_src, uv, 6.5).rgb) / 3.0;
    col += max(bl - 0.55, 0.0) * glow * 1.6;
  }
  col *= u_a.x * (1.0 + u_e2.y);
  col *= vec3(1.0 + u_a.w * 0.07, 1.0 + u_b.x * 0.04, 1.0 - u_a.w * 0.09);
  col = (col - 0.5) * u_a.y + 0.5;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, u_a.z);
  if (u_split > 0.0) col = mix(col, col * mix(u_shadows, u_highs, smoothstep(0.1, 0.9, l)) * 1.6, u_split);
  if (u_c.x > 0.0) col = col * (1.0 - u_c.x * 0.22) + u_c.x * 0.09;
  if (u_c.y > 0.0) {
    float sc = 70.0;
    vec2 g = uv * vec2(sc, sc * u_res.y / u_res.x);
    vec2 cell = fract(g) - 0.5;
    float lum = dot(texture(u_src, (floor(g) + 0.5) / vec2(sc, sc * u_res.y / u_res.x)).rgb, vec3(0.3, 0.55, 0.15));
    float r = sqrt(1.0 - lum) * 0.62;
    float dotm = smoothstep(r + 0.06, r - 0.06, length(cell));
    vec3 ht = mix(col * 1.12 + 0.05, col * 0.25, dotm);
    col = mix(col, ht, u_c.y);
  }
  if (u_d.x > 0.0) {
    float s = u_d.y;
    vec2 c1 = vec2(0.5 + 0.7 * sin(u_t * s + 1.3), 0.15 + 0.35 * cos(u_t * s * 0.8));
    vec2 c2 = vec2(0.5 + 0.7 * cos(u_t * s * 0.6 + 4.0), 0.85 + 0.25 * sin(u_t * s * 0.9));
    float k = exp(-dot(uv - c1, uv - c1) * 4.0) + 0.7 * exp(-dot(uv - c2, uv - c2) * 5.0);
    col = 1.0 - (1.0 - col) * (1.0 - clamp(u_leak * k * u_d.x, 0.0, 1.0));
  }
  vec2 q = uv - 0.5;
  col *= 1.0 - u_b.y * smoothstep(0.2, 0.75, dot(q * vec2(1.0, u_res.y / u_res.x * 0.56), q * vec2(1.0, u_res.y / u_res.x * 0.56)) * 2.4);
  if (u_c.z > 0.0) col *= 1.0 - u_c.z * 0.07 * (0.5 + 0.5 * sin(uv.y * u_res.y * 1.4));
  col += (h(uv * u_res + fract(u_t * 7.13) * 91.7) - 0.5) * u_b.z;
  if (u_e2.w > 0.0) col *= 1.0 - u_e2.w * 0.55 * step(0.5, fract(u_t * 7.5));
  col = mix(col, vec3(1.0), clamp(u_e.x, 0.0, 1.0));
  col *= 1.0 - clamp(u_e.y, 0.0, 1.0);
  col += (h(uv * u_res * 1.7 + 3.1) - 0.5) / 255.0;
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

/** Changes between two shots. Kinds by number: see TRANS in engine.js. */
export const TRANS_FS = `#version 300 es
precision highp float;
in vec2 v;
out vec4 o;
uniform sampler2D u_a;
uniform sampler2D u_b;
uniform float u_p;
uniform int u_k;
uniform vec2 u_dir;
uniform vec2 u_res;
uniform float u_seed;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + u_seed) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), u.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), u.x), u.y); }
vec3 A(vec2 uv) { return texture(u_a, uv).rgb; }
vec3 B(vec2 uv) { return texture(u_b, uv).rgb; }
vec3 AL(vec2 uv, float l) { return textureLod(u_a, uv, l).rgb; }
vec3 BL(vec2 uv, float l) { return textureLod(u_b, uv, l).rgb; }
bool inside(vec2 s) { return s.x >= 0.0 && s.x <= 1.0 && s.y >= 0.0 && s.y <= 1.0; }
float io(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0; }
void main() {
  vec2 uv = v;
  float p = clamp(u_p, 0.0, 1.0);
  float asp = u_res.y / u_res.x;
  vec3 col;
  if (u_k == 1) col = mix(A(uv), B(uv), smoothstep(0.0, 1.0, p));
  else if (u_k == 2) {
    float w = 1.0 - abs(p - 0.5) * 2.0;
    col = mix(p < 0.5 ? A(uv) : B(uv), vec3(1.0), pow(w, 1.3));
  } else if (u_k == 3 || u_k == 11) {
    float e = io(p);
    vec2 off = u_dir * e;
    float blur = u_k == 3 ? sin(p * 3.14159) * 0.12 : 0.0;
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 14; i++) {
      float f = (float(i) / 13.0 - 0.5) * blur;
      vec2 s = uv + off + u_dir * f;
      acc += inside(s) ? A(s) : B(s - u_dir);
    }
    col = acc / 14.0;
  } else if (u_k == 4) {
    float half_ = p < 0.5 ? p * 2.0 : (1.0 - p) * 2.0;
    float z = 1.0 + io(half_) * 2.5;
    float bl = sin(p * 3.14159) * 0.25;
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      float f = 1.0 - bl * float(i) / 11.0;
      vec2 s = 0.5 + (uv - 0.5) / (z / f);
      acc += p < 0.5 ? A(s) : B(s);
    }
    col = acc / 12.0;
  } else if (u_k == 5) {
    float half_ = p < 0.5 ? p * 2.0 : (1.0 - p) * 2.0;
    float ang = (p < 0.5 ? 1.0 : -1.0) * io(half_) * 3.14159 * 0.6;
    float z = 1.0 + io(half_) * 1.2;
    vec2 d = (uv - 0.5) * vec2(1.0, asp);
    float c = cos(ang), s = sin(ang);
    d = mat2(c, s, -s, c) * d / z;
    vec2 q = d / vec2(1.0, asp) + 0.5;
    float lod = half_ * 4.0;
    col = p < 0.5 ? AL(fract(q), lod) : BL(fract(q), lod);
  } else if (u_k == 6) {
    float r = io(p) * 1.25;
    float d = length((uv - 0.5) * vec2(1.0, asp)) / max(1.0, asp);
    col = mix(A(uv), B(uv), smoothstep(r + 0.01, r - 0.01, d));
  } else if (u_k == 7) {
    float s = dot(uv - 0.5, normalize(u_dir)) + 0.5;
    col = mix(A(uv), B(uv), smoothstep(p * 1.2 - 0.1, p * 1.2 - 0.2, s));
  } else if (u_k == 8) {
    float n = n2(uv * vec2(9.0, 9.0 * asp)) * 0.6 + n2(uv * 40.0) * 0.4;
    col = mix(A(uv), B(uv), smoothstep(n - 0.06, n + 0.06, p * 1.12 - 0.06));
  } else if (u_k == 9) {
    vec2 q = (uv - vec2(0.5, 0.45)) * vec2(1.0, asp) / max(0.001, io(p) * 2.2);
    q.y = -q.y + 0.12;
    float hrt = pow(q.x * q.x + q.y * q.y - 0.09, 3.0) - q.x * q.x * q.y * q.y * q.y;
    col = mix(A(uv), B(uv), hrt < 0.0 ? 1.0 : 0.0);
  } else if (u_k == 10) {
    float g = sin(p * 3.14159);
    float row = floor(uv.y * 24.0);
    float sh = (h(vec2(row, floor(p * 12.0))) - 0.5) * 0.18 * g * step(0.5, h(vec2(row * 2.0, floor(p * 9.0))));
    vec2 s = vec2(fract(uv.x + sh), uv.y);
    vec3 ca = vec3((p < 0.5 ? A(s + vec2(0.012 * g, 0)) : B(s + vec2(0.012 * g, 0))).r, (p < 0.5 ? A(s) : B(s)).g, (p < 0.5 ? A(s - vec2(0.012 * g, 0)) : B(s - vec2(0.012 * g, 0))).b);
    col = ca;
  } else if (u_k == 12) {
    float s = dot(uv, normalize(u_dir) * vec2(1.0, asp)) * 10.0;
    col = mix(A(uv), B(uv), step(fract(s), io(p)));
  } else if (u_k == 13) {
    float e = io(p) * 0.5;
    if (uv.x < 0.5 - e || uv.x > 0.5 + e) {
      vec2 s = uv.x < 0.5 ? uv + vec2(e, 0.0) : uv - vec2(e, 0.0);
      col = A(s) * (1.0 - e);
    } else col = B(uv);
  } else if (u_k == 14) {
    vec2 d = (uv - 0.5) * vec2(1.0, asp);
    float r = length(d);
    float w = sin(r * 40.0 - p * 30.0) * 0.015 * sin(p * 3.14159);
    vec2 s = uv + normalize(d + 1e-5) * w / vec2(1.0, asp);
    col = mix(A(s), B(s), smoothstep(0.35, 0.65, p));
  } else if (u_k == 15) {
    float half_ = p < 0.5 ? p * 2.0 : (1.0 - p) * 2.0;
    float cells = mix(400.0, 12.0, io(half_));
    vec2 g = (floor(uv * vec2(cells, cells * asp)) + 0.5) / vec2(cells, cells * asp);
    col = p < 0.5 ? A(g) : B(g);
  } else if (u_k == 16) {
    float half_ = p < 0.5 ? p * 2.0 : (1.0 - p) * 2.0;
    float lod = io(half_) * 6.0;
    col = mix(AL(uv, lod), BL(uv, lod), smoothstep(0.3, 0.7, p));
  } else if (u_k == 17) {
    // zoom out: A falls away small, B comes from big
    float half_ = p < 0.5 ? p * 2.0 : (1.0 - p) * 2.0;
    float z = p < 0.5 ? 1.0 / (1.0 + io(half_) * 1.5) : 1.0 + io(half_) * 1.5;
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 10; i++) { float f = 1.0 + sin(p * 3.14159) * 0.2 * float(i) / 9.0; vec2 s = 0.5 + (uv - 0.5) / (z * f); acc += p < 0.5 ? (inside(s) ? A(s) : B(uv) * 0.0) : B(s); }
    col = acc / 10.0;
  } else if (u_k == 18) {
    // squeeze to a line and out again
    float half_ = p < 0.5 ? p * 2.0 : (1.0 - p) * 2.0;
    float k = max(0.002, 1.0 - io(half_));
    vec2 s = vec2(0.5 + (uv.x - 0.5) / k, uv.y);
    col = inside(s) ? (p < 0.5 ? A(s) : B(s)) : vec3(0.0);
  } else if (u_k == 19 || u_k == 20) {
    // flip (a card turning over) or cube (two faces of a box)
    float ang = io(p) * 3.14159 * (u_k == 19 ? 1.0 : 0.5);
    bool first = u_k == 19 ? ang < 1.5708 : true;
    float a2 = u_k == 19 ? (first ? ang : ang - 3.14159) : ang;
    vec3 col2 = vec3(0.0);
    for (int face = 0; face < 2; face++) {
      if (u_k == 19 && face == 1) break;
      float th = u_k == 19 ? a2 : (face == 0 ? a2 : a2 - 1.5708);
      float c = cos(th), s = sin(th);
      // ray through the pixel meets the turned face
      vec2 q = (uv - 0.5) * vec2(1.0, asp);
      float x = q.x, depth = 1.6;
      float den = c + x * s / depth;
      float lx = x / den, z = lx * s;
      vec2 st = vec2(lx + 0.5, q.y * (1.0 + z / depth) / asp + 0.5);
      bool front = u_k == 19 ? true : (face == 0 ? c > 0.0 : s > 0.0);
      if (front && inside(st) && abs(lx) <= 0.5) { col2 = (u_k == 19 ? (first ? A(st) : B(st)) : (face == 0 ? A(st) : B(st))) * (0.75 + 0.25 * abs(c)); }
    }
    col = col2;
  } else if (u_k == 21) {
    // shutter: black bars close, then open on B
    float half_ = p < 0.5 ? p * 2.0 : (1.0 - p) * 2.0;
    float bar = io(half_) * 0.5;
    col = (uv.y < bar || uv.y > 1.0 - bar) ? vec3(0.0) : (p < 0.5 ? A(uv) : B(uv));
  } else if (u_k == 22 || u_k == 23) {
    // film burn / light leak: warm light floods in from a side, the shot changes under it
    float g = sin(p * 3.14159);
    vec2 c0 = u_k == 22 ? vec2(-0.1 + p * 1.2, 0.3) : vec2(1.1 - p * 1.2, 0.7);
    float k = exp(-dot((uv - c0) * vec2(1.0, asp * 0.6), (uv - c0) * vec2(1.0, asp * 0.6)) * (u_k == 22 ? 5.0 : 3.0)) * g * 2.2;
    vec3 base = mix(A(uv), B(uv), smoothstep(0.4, 0.6, p));
    vec3 warm = u_k == 22 ? vec3(1.0, 0.55, 0.2) : vec3(1.0, 0.82, 0.6);
    col = 1.0 - (1.0 - base) * (1.0 - clamp(warm * k, 0.0, 1.0));
  } else if (u_k == 24) {
    // slices: strips slide away in turns
    float n = 8.0, i = floor(uv.x * n), dir = mod(i, 2.0) * 2.0 - 1.0;
    float d = io(clamp(p * 1.4 - i / n * 0.4, 0.0, 1.0));
    vec2 s = vec2(uv.x, uv.y + dir * d);
    col = inside(s) ? A(s) : B(uv);
  } else if (u_k == 25) {
    // kaleidoscope in and out
    float g = sin(p * 3.14159);
    vec2 q = (uv - 0.5) * vec2(1.0, asp);
    float a = atan(q.y, q.x), r = length(q), seg = 6.2832 / 6.0;
    a = mod(a, seg); a = abs(a - seg / 2.0);
    vec2 k = vec2(cos(a), sin(a)) * r / vec2(1.0, asp) + 0.5;
    vec2 s = mix(uv, k, g);
    col = p < 0.5 ? A(fract(s)) : B(fract(s));
  } else if (u_k == 26) {
    // stretch along the way it leaves
    float half_ = p < 0.5 ? p * 2.0 : (1.0 - p) * 2.0;
    float k = 1.0 + io(half_) * 6.0;
    vec2 d = normalize(u_dir);
    vec2 q = uv - 0.5;
    float along = dot(q, d);
    vec2 s = 0.5 + q - d * along + d * along / k + d * (p < 0.5 ? io(half_) * 0.3 : -io(half_) * 0.3);
    col = p < 0.5 ? A(clamp(s, 0.0, 1.0)) : B(clamp(s, 0.0, 1.0));
  } else if (u_k == 27) {
    // swirl
    float g = sin(p * 3.14159);
    vec2 q = (uv - 0.5) * vec2(1.0, asp);
    float r = length(q), a = g * 6.0 * (1.0 - smoothstep(0.0, 0.9, r));
    float c = cos(a), s = sin(a);
    vec2 w = vec2(c * q.x - s * q.y, s * q.x + c * q.y) / vec2(1.0, asp) + 0.5;
    col = mix(A(w), B(w), smoothstep(0.4, 0.6, p));
  } else if (u_k == 28) {
    // mosaic: tiles turn over at random
    vec2 cell = floor(uv * vec2(8.0, 8.0 * asp));
    float tp = h(cell) * 0.6;
    float k = clamp((p - tp) / 0.4, 0.0, 1.0);
    vec2 f = fract(uv * vec2(8.0, 8.0 * asp)) - 0.5;
    float sx = abs(cos(k * 3.14159));
    bool show = abs(f.x) <= sx * 0.5;
    col = show ? (k < 0.5 ? A(uv) : B(uv)) : vec3(0.05);
  } else if (u_k == 29) {
    // split: the top goes up, the bottom goes down
    float e = io(p) * 0.5;
    if (uv.y < 0.5 - e) col = A(uv + vec2(0.0, e));
    else if (uv.y > 0.5 + e) col = A(uv - vec2(0.0, e));
    else col = B(uv);
  } else if (u_k == 30) {
    // B drops in from above and bounces
    float t2 = p, b;
    if (t2 < 0.5) b = 1.0 - 4.0 * t2 * t2; else if (t2 < 0.8) b = -0.12 * sin((t2 - 0.5) / 0.3 * 3.14159); else b = 0.0;
    vec2 s = uv + vec2(0.0, b);
    col = (s.y >= 0.0 && s.y <= 1.0 && b < 1.0) ? (t2 < 0.5 && s.y > 1.0 ? A(uv) : B(s)) : A(uv);
    if (s.y < 0.0) col = A(uv);
  } else if (u_k == 31) {
    // the brightest parts of A go first
    float l = dot(A(uv), vec3(0.3, 0.55, 0.15));
    col = mix(A(uv), B(uv), smoothstep(l - 0.1, l + 0.1, p * 1.2 - 0.1));
  } else if (u_k == 32) {
    // pull in: both zoom through each other with blur
    float g = sin(p * 3.14159);
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      float f = float(i) / 11.0;
      vec2 sa = 0.5 + (uv - 0.5) / (1.0 + p * 0.8 + g * f * 0.3);
      vec2 sb = 0.5 + (uv - 0.5) / (1.0 + (p - 1.0) * 0.5 + g * f * 0.3);
      acc += mix(A(sa), B(clamp(sb, 0.0, 1.0)), smoothstep(0.35, 0.65, p));
    }
    col = acc / 12.0;
  } else if (u_k == 33) {
    // dip to black
    col = mix(p < 0.5 ? A(uv) : B(uv), vec3(0.0), sin(p * 3.14159));
  } else if (u_k == 34) {
    // whip with the colours torn apart
    float e = io(p);
    vec2 off = u_dir * e;
    float g = sin(p * 3.14159) * 0.06;
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 10; i++) {
      float f = (float(i) / 9.0 - 0.5) * g * 2.0;
      vec2 s = uv + off + u_dir * f;
      vec2 sr = s + u_dir * g * 0.5, sb = s - u_dir * g * 0.5;
      acc += vec3((inside(sr) ? A(sr) : B(sr - u_dir)).r, (inside(s) ? A(s) : B(s - u_dir)).g, (inside(sb) ? A(sb) : B(sb - u_dir)).b);
    }
    col = acc / 10.0;
  } else col = p < 0.5 ? A(uv) : B(uv);
  o = vec4(col, 1.0);
}`;

/** Copies a picture onto the frame. */
export const COPY_FS = `#version 300 es
precision highp float;
in vec2 v;
out vec4 o;
uniform sampler2D u_src;
void main() { o = texture(u_src, v); }`;
