// What each design style draws behind, around and over a post. Everything follows the layout: the words' box (T) and the
// pieces' box (P) are kept clear, framed or lit, wherever they have been moved to. All in 1080-wide units.
import { hash } from '../shared/data.js';
import { shade } from './gl.js';
import { mixHex } from './type.js';

const TAU = Math.PI * 2;
const light = (c, t) => mixHex(c, '#ffffff', t), dark = (c, t) => mixHex(c, '#000000', t);
const alpha = (c, a) => `${c.slice(0, 7)}${Math.round(a * 255).toString(16).padStart(2, '0')}`;
const dice = (seed) => { let s = (hash(String(seed)) || 1) >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
const hits = (a, b, m = 0) => b && a[0] < b[0] + b[2] + m && a[0] + a[2] > b[0] - m && a[1] < b[1] + b[3] + m && a[1] + a[3] > b[1] - m;
const grow = (r, x, y = x) => [r[0] - x, r[1] - y, r[2] + x * 2, r[3] + y * 2];
const mid = (r) => [r[0] + r[2] / 2, r[1] + r[3] / 2];
/** The pieces' box with room round it, kept on the page and off the words. */
function room(k, pad, edge = 34, gap = 16) {
  if (!k.P) return null;
  let [x, y, w, h] = grow(k.P, pad), x1 = Math.min(1080 - edge, x + w), y1 = Math.min(k.H - edge, y + h);
  x = Math.max(edge, x);
  y = Math.max(edge, y);
  for (const t of k.texts) {
    if (!hits([x, y, x1 - x, y1 - y], t, 12)) continue;
    const [px, py, pw, ph] = k.P, cx = py + ph / 2;
    void px; void pw;
    if (t[1] + t[3] / 2 < cx && t[1] + t[3] < py + ph * 0.45) y = Math.max(y, t[1] + t[3] + gap); else if (t[1] > py + ph * 0.55) y1 = Math.min(y1, t[1] - gap);
  }
  return [x, y, Math.max(60, x1 - x), Math.max(60, y1 - y)];
}
/** How big a disc about a point may be before it runs into the words. */
const clearOf = (k, x, y, R, gap = 18) => k.texts.reduce((m, [a, b, w, h]) => { const dx = Math.max(a - x, 0, x - a - w), dy = Math.max(b - y, 0, y - b - h); return Math.min(m, Math.max(90, Math.hypot(dx, dy) - gap)); }, R);
/** Puts n things about the page, off the words and the pieces. f(x, y, size, i, rnd). */
function scatter(k, n, size, f, { off = 26, seed = '', tries = 40, edge = 0.4, piece = true } = {}) {
  const rnd = dice(`${k.seed}${seed}`), put = [];
  for (let i = 0; i < n; i++) for (let q = 0; q < tries; q++) {
    const s = size[0] + rnd() * (size[1] - size[0]), x = -s * edge + rnd() * (1080 + s * edge * 2), y = -s * edge + rnd() * (k.H + s * edge * 2), r = [x - s / 2, y - s / 2, s, s];
    if (k.texts.some((t) => hits(r, t, off)) || (piece && k.pieces.some((p) => hits(r, grow(p, -Math.min(p[2], p[3]) * 0.12), off * 0.4))) || put.some((p) => hits(r, p, 14))) continue;
    put.push(r);
    f(x, y, s, i, rnd);
    break;
  }
}
const at = (g, x, y, a, f) => { g.save(); g.translate(x, y); g.rotate(a); f(); g.restore(); };
const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); };
const poly = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
const star = (g, n, R, r, turn = 0) => poly(g, Array.from({ length: n * 2 }, (_, i) => { const a = (i / (n * 2)) * TAU + turn - Math.PI / 2, q = i % 2 ? r : R; return [Math.cos(a) * q, Math.sin(a) * q]; }));
/** A soft closed shape through points round a middle. */
function blob(g, x, y, rx, ry, seed, rough = 0.18, n = 8) {
  const rnd = dice(seed), pts = Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, q = 1 - rough + rnd() * rough * 2; return [x + Math.cos(a) * rx * q, y + Math.sin(a) * ry * q]; });
  g.beginPath();
  for (let i = 0; i < n; i++) { const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n]; if (!i) g.moveTo(...b); g.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]); }
  g.closePath();
}
const squiggle = (g, len, amp, n) => { g.beginPath(); g.moveTo(-len / 2, 0); for (let i = 0; i < n; i++) { const x = -len / 2 + (len / n) * i, s = i % 2 ? 1 : -1; g.bezierCurveTo(x + len / n / 3, s * amp, x + (len / n / 3) * 2, s * amp, x + len / n, 0); } };
const zigzag = (g, len, amp, n) => { g.beginPath(); for (let i = 0; i <= n; i++) g.lineTo(-len / 2 + (len / n) * i, i % 2 ? amp : -amp); };
const dots = (g, x, y, w, h, gap, r) => { for (let b = y; b <= y + h; b += gap) for (let a = x; a <= x + w; a += gap) { disc(g, a, b, r); g.fill(); } };
const stripes = (g, x, y, w, h, gap, thick) => { for (let a = x; a < x + w; a += gap) g.fillRect(a, y, thick, h); };
const inset = (g, path, draw) => { g.save(); path(); g.clip(); draw(); g.restore(); };
/** A material over the whole page, or inside what is clipped. */
function mat(g, k, mode, colors) {
  const c = shade('mat', k.w, k.h, { mode, seed: k.seed, colors });
  if (c) g.drawImage(c, 0, 0, 1080, k.H); else { g.fillStyle = colors[0]; g.fillRect(0, 0, 1080, k.H); }
}
let noise = null;
/** A little grain, as print has. */
function grain(g, k, a = 0.1, op = 'multiply') {
  if (!noise) { noise = document.createElement('canvas'); noise.width = noise.height = 256; const q = noise.getContext('2d'), im = q.createImageData(256, 256); const rnd = dice('grain'); for (let i = 0; i < im.data.length; i += 4) { const v = 120 + rnd() * 135; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } q.putImageData(im, 0, 0); }
  g.save();
  g.globalCompositeOperation = op;
  g.globalAlpha *= a;
  g.fillStyle = g.createPattern(noise, 'repeat');
  g.fillRect(0, 0, 1080, k.H);
  g.restore();
}
const fill = (g, k, c) => { g.fillStyle = c; g.fillRect(0, 0, 1080, k.H); };
const boxA = (k) => (k.P ? (k.id === 'psych' ? grow(k.P, -k.P[2] * 0.1, -k.P[3] * 0.1) : [...k.P]) : null);
/** The words, and the name above them when it's near. */
const boxB = (k) => { const t = k.T, l = k.L; if (!t || !l || t[1] - l[1] - l[3] > 170 || t[1] < l[1]) return t ? [...t] : l ? [...l] : null; const x = Math.min(t[0], l[0]); return [x, l[1], Math.max(t[0] + t[2], l[0] + l[2]) - x, t[1] + t[3] - l[1]]; };
const live = (name, k, colors) => { const c = shade(name, k.w * k.q, k.h * k.q, { t: k.t, seed: k.seed, colors, A: boxA(k), B: boxB(k) }); return c; };

/* ------------------------------ parts ------------------------------ */

function gear(g, r, teeth, hole, C, turn = 0) {
  const n = teeth, gr = g.createLinearGradient(-r, -r, r, r);
  gr.addColorStop(0, light(C, 0.35)); gr.addColorStop(0.45, C); gr.addColorStop(1, dark(C, 0.45));
  g.save();
  g.rotate(turn);
  g.beginPath();
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, s = TAU / n; for (const [f, q] of [[0, 0.86], [0.16, 0.88], [0.22, 1], [0.48, 1], [0.54, 0.88], [0.98, 0.86]]) g.lineTo(Math.cos(a + s * f) * r * q, Math.sin(a + s * f) * r * q); }
  g.closePath();
  g.moveTo(hole * r, 0);
  g.arc(0, 0, hole * r, 0, TAU, true);
  const spokes = n > 12 ? 5 : 0;
  for (let i = 0; i < spokes; i++) { const a = (i / spokes) * TAU, w = (TAU / spokes) * 0.34; g.moveTo(Math.cos(a - w) * r * 0.7, Math.sin(a - w) * r * 0.7); g.arc(0, 0, r * 0.7, a - w, a + w); g.arc(0, 0, r * 0.36, a + w * 0.8, a - w * 0.8, true); g.closePath(); }
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = r * 0.12; g.shadowOffsetY = r * 0.06 * 1;
  g.fillStyle = gr;
  g.fill('evenodd');
  g.shadowColor = 'transparent';
  g.lineWidth = Math.max(1.5, r * 0.015); g.strokeStyle = alpha(light(C, 0.5), 0.55); g.stroke();
  g.lineWidth = r * 0.05; g.strokeStyle = alpha(dark(C, 0.5), 0.5); disc(g, 0, 0, r * 0.79); g.stroke();
  g.lineWidth = r * 0.02; g.strokeStyle = alpha(light(C, 0.4), 0.5); disc(g, 0, 0, r * 0.76); g.stroke();
  g.restore();
}
function rivet(g, x, y, r, C) { const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); gr.addColorStop(0, light(C, 0.65)); gr.addColorStop(0.5, C); gr.addColorStop(1, dark(C, 0.6)); g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = r * 0.7; g.shadowOffsetY = r * 0.3; g.fillStyle = gr; disc(g, x, y, r); g.fill(); g.restore(); }
const metal = (g, x0, y0, x1, y1, C) => { const gr = g.createLinearGradient(x0, y0, x1, y1); for (const [s, t] of [[0, 0.55], [0.18, 0.05], [0.4, -0.35], [0.55, 0.4], [0.72, 0], [1, -0.45]]) gr.addColorStop(s, t > 0 ? light(C, t) : dark(C, -t)); return gr; };
/** A stem that curls, with leaves. */
function stem(g, pts, C, leaf, w) {
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = C;
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 6) g.bezierCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], pts[i + 4], pts[i + 5]);
  g.stroke();
  g.restore();
  for (const [x, y, a, s] of leaf) at(g, x, y, a, () => { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(s * 0.35, -s * 0.42, s * 0.8, -s * 0.3, s, 0); g.bezierCurveTo(s * 0.75, s * 0.18, s * 0.35, s * 0.22, 0, 0); g.fillStyle = C; g.fill(); g.lineWidth = 2; g.strokeStyle = alpha('#fff6df', 0.5); g.beginPath(); g.moveTo(s * 0.08, 0); g.quadraticCurveTo(s * 0.5, -s * 0.1, s * 0.9, 0); g.stroke(); });
}
function lily(g, s, C, D) {
  for (const [a, k] of [[-0.95, 0.8], [0.95, 0.8], [-0.5, 1], [0.5, 1], [0, 1.1]]) at(g, 0, 0, a, () => { g.beginPath(); g.moveTo(0, s * 0.1); g.bezierCurveTo(-s * 0.36 * k, -s * 0.35, -s * 0.2, -s * 0.85 * k, 0, -s * 1.02 * k); g.bezierCurveTo(s * 0.2, -s * 0.85 * k, s * 0.36 * k, -s * 0.35, 0, s * 0.1); const gr = g.createLinearGradient(0, -s, 0, s * 0.1); gr.addColorStop(0, light(C, 0.45)); gr.addColorStop(1, C); g.fillStyle = gr; g.fill(); g.lineWidth = 2.2; g.strokeStyle = D; g.stroke(); g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -s * 0.75 * k); g.stroke(); });
}
/** Fish-scale waves. */
function scales(g, x, y, w, h, r, A, B) {
  for (let row = 0, b = y + r * 0.2; b < y + h + r; b += r * 0.5, row++) for (let a = x - r; a < x + w + r; a += r * 2) { const cx = a + (row % 2 ? r : 0); for (let q = 0; q < 4; q++) { disc(g, cx, b + r * 0.6, r * (1 - q * 0.24)); g.fillStyle = q % 2 ? A : B; g.fill(); } }
}
/** A box standing on an isometric floor: its top's middle, half width and how tall. */
function cube(g, x, y, s, tall, top, leftC, rightC) {
  const d = s * 0.5;
  poly(g, [[x, y - d], [x + s, y], [x, y + d], [x - s, y]]); g.fillStyle = top; g.fill();
  poly(g, [[x - s, y], [x, y + d], [x, y + d + tall], [x - s, y + tall]]); g.fillStyle = leftC; g.fill();
  poly(g, [[x + s, y], [x, y + d], [x, y + d + tall], [x + s, y + tall]]); g.fillStyle = rightC; g.fill();
}

/* ------------------------------ the styles ------------------------------ */

const ART = {};

ART.skeuo = {
  paint(g, k) {
    const { C, H } = k;
    mat(g, k, 0, [k.ground]);
    const r = room(k, 30, 78, 46);
    for (const [o, c, w] of [[0, 'rgba(0,0,0,.45)', 5], [-2.5, alpha(C.ink, 0.92), 4]]) { g.save(); g.setLineDash([21, 13]); g.lineCap = 'round'; g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.roundRect(34 + o * 0.4, 34 + o, 1012, H - 68, 36); g.stroke(); g.restore(); }
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.roundRect(50, 50, 980, H - 100, 24); g.stroke();
    g.strokeStyle = 'rgba(255,235,200,.1)'; g.beginPath(); g.roundRect(50, 52, 980, H - 100, 24); g.stroke();
    if (r) {
      const path = (d = 0) => { g.beginPath(); g.roundRect(r[0] - d, r[1] - d, r[2] + d * 2, r[3] + d * 2, 44 + d); };
      g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 40; g.shadowOffsetY = 16; path(20); g.fillStyle = metal(g, r[0], r[1], r[0] + r[2], r[1] + r[3], C.b); g.fill(); g.restore();
      g.lineWidth = 2; g.strokeStyle = 'rgba(255,245,215,.65)'; path(18.5); g.stroke(); g.strokeStyle = 'rgba(40,20,0,.6)'; path(1); g.stroke();
      inset(g, () => path(0), () => { const c = shade('mat', k.w, k.h, { mode: 1, seed: k.seed + 1, colors: [C.panel] }); if (c) g.drawImage(c, 0, 0, 1080, H); else { g.fillStyle = C.panel; g.fillRect(...r); } g.shadowColor = 'rgba(40,18,0,.75)'; g.shadowBlur = 60; g.shadowOffsetY = 18; g.lineWidth = 40; g.strokeStyle = 'rgba(40,18,0,.5)'; path(20); g.stroke(); });
      for (const [x, y] of [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0], r[1] + r[3]], [r[0] + r[2], r[1] + r[3]]]) { const sx = x + (x < 540 ? 5 : -5), sy = y + (y < r[1] + 2 ? 5 : -5); rivet(g, sx, sy, 13, C.a); at(g, sx, sy, (x + y) % 3, () => { g.strokeStyle = 'rgba(50,25,0,.75)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-8, 0); g.lineTo(8, 0); g.stroke(); }); }
    }
  },
};
ART.neu = {
  paint(g, k) {
    fill(g, k, k.ground);
    const soft = (path, k1 = 1, inn = false) => {
      const li = light(k.ground, 0.9), da = alpha(dark(mixHex(k.ground, '#5a6aa0', 0.35), 0.18), 0.55);
      if (!inn) { for (const [c, o] of [[da, 26 * k1], [li, -24 * k1]]) { g.save(); g.shadowColor = c; g.shadowBlur = 54 * k1; g.shadowOffsetX = o; g.shadowOffsetY = o; g.fillStyle = k.ground; path(); g.fill(); g.restore(); } return; }
      inset(g, path, () => { for (const [c, o] of [[da, 16 * k1], [li, -16 * k1]]) { g.save(); g.shadowColor = c; g.shadowBlur = 34 * k1; g.shadowOffsetX = o; g.shadowOffsetY = o; g.lineWidth = 30 * k1; g.strokeStyle = k.ground; path(); g.stroke(); g.restore(); } });
    };
    const r = room(k, 14, 60);
    if (r) {
      const [x, y] = mid(r), q = Math.min(r[2], r[3]) / 2, round = Math.abs(r[2] - r[3]) < Math.min(r[2], r[3]) * 0.5;
      const big = () => { g.beginPath(); if (round) g.arc(x, y, q, 0, TAU); else g.roundRect(r[0], r[1], r[2], r[3], 90); };
      soft(big, 1.2);
      soft(() => { g.beginPath(); if (round) g.arc(x, y, q * 0.86, 0, TAU); else g.roundRect(r[0] + 36, r[1] + 36, r[2] - 72, r[3] - 72, 66); }, 0.9, true);
    }
    scatter(k, 7, [46, 120], (x, y, s, i) => { const p = () => { g.beginPath(); if (i % 3 === 1) g.roundRect(x - s * 0.8, y - s * 0.28, s * 1.6, s * 0.56, s * 0.28); else g.arc(x, y, s / 2, 0, TAU); }; soft(p, s / 130, i % 3 === 2); if (i % 3 === 0) { g.fillStyle = [k.C.a, k.C.c, k.C.d][i % 3 === 0 ? (i / 3) % 3 | 0 : 0]; g.globalAlpha = 0.9; disc(g, x, y, s * 0.13); g.fill(); g.globalAlpha = 1; } }, { off: 46, edge: 0 });
  },
};
ART.nouveau = {
  paint(g, k) {
    const { C, H } = k, I = C.ink;
    mat(g, k, 5, [k.ground]);
    const m = 40;
    // Behind the piece: a halo with a ring of tiles.
    if (k.P) {
      const [x, y] = mid(k.P), R = clearOf(k, x, y, Math.min(470, Math.max(k.P[2], k.P[3]) * 0.54));
      const gr = g.createRadialGradient(x, y, R * 0.1, x, y, R); gr.addColorStop(0, light(k.ground, 0.75)); gr.addColorStop(0.75, light(C.b, 0.62)); gr.addColorStop(1, light(C.b, 0.35));
      g.fillStyle = gr; disc(g, x, y, R); g.fill();
      g.lineWidth = 5; g.strokeStyle = I; g.stroke();
      disc(g, x, y, R * 0.865); g.lineWidth = 3; g.stroke();
      const n = 36;
      for (let i = 0; i < n; i++) at(g, x, y, (i / n) * TAU, () => { g.translate(0, -R * 0.932); g.beginPath(); g.moveTo(0, -R * 0.052); g.bezierCurveTo(R * 0.06, -R * 0.02, R * 0.045, R * 0.045, 0, R * 0.052); g.bezierCurveTo(-R * 0.045, R * 0.045, -R * 0.06, -R * 0.02, 0, -R * 0.052); g.fillStyle = [C.c, C.d, C.a][i % 3]; g.fill(); g.lineWidth = 2; g.strokeStyle = I; g.stroke(); });
    }
    // The frame, with whiplash corners.
    g.strokeStyle = I; g.lineWidth = 6; g.beginPath(); g.roundRect(m, m, 1080 - m * 2, H - m * 2, 46); g.stroke();
    g.lineWidth = 2.5; g.beginPath(); g.roundRect(m + 13, m + 13, 1054 - m * 2, H - m * 2 - 26, 36); g.stroke();
    const corner = (sx, sy) => { g.save(); g.translate(sx > 0 ? m : 1080 - m, sy > 0 ? m : H - m); g.scale(sx, sy); g.fillStyle = k.ground; g.beginPath(); g.moveTo(-10, -10); g.lineTo(170, -10); g.quadraticCurveTo(120, 60, 60, 60); g.quadraticCurveTo(60, 120, -10, 170); g.closePath(); g.fill();
      stem(g, [0, 190, 6, 90, 40, 20, 190, 2], C.a, [[16, 112, -0.9, 62], [92, 22, 0.25, 62]], 7); stem(g, [8, 160, 70, 130, 130, 70, 96, 40, 70, 18, 40, 48, 66, 66], C.a, [], 5);
      at(g, 58, 60, -0.78, () => lily(g, 62, C.c, I)); g.restore(); };
    if (sy4(k)) { corner(1, 1); corner(-1, 1); }
    if (!k.texts.some((t) => hits([40, H - 190, 170, 150], t))) corner(1, -1); if (!k.texts.some((t) => hits([870, H - 190, 170, 150], t))) corner(-1, -1);
    // Stems up the sides.
    for (const s of [1, -1]) { const y0 = H - 190, y1 = Math.max(H * 0.42, 420); if (k.texts.some((t) => hits(s > 0 ? [0, y1 - 50, 92, y0 - y1 + 60] : [988, y1 - 50, 92, y0 - y1 + 60], t))) continue; g.save(); if (s < 0) { g.translate(1080, 0); g.scale(-1, 1); } stem(g, [m, y0, m + 60, y0 - 120, m - 30, y0 - 240, m + 14, y1], C.a, [[m + 26, y0 - 70, -1.1, 56], [m + 16, y0 - 170, -0.7, 50], [m + 8, y1 + 40, -1.3, 44]], 5); at(g, m + 8, y1, 0.3, () => lily(g, 34, C.d, I)); g.restore(); }
  },
  over(g, k) { grain(g, k, 0.12); },
};
/** Are the top corners free? */
const sy4 = (k) => !k.texts.some((t) => hits([40, 40, 190, 150], t) || hits([850, 40, 190, 150], t));
ART.chrome = {
  gl: 'chrome', q: 0.75,
  live(g, k) { const c = live('chrome', k, [k.ground, k.C.b, k.C.c, k.C.a, k.C.d, k.C.ink]); if (c) g.drawImage(c, 0, 0, 1080, k.H); else fill(g, k, k.ground); },
  over(g, k) { const gr = g.createLinearGradient(0, 0, 0, k.H); gr.addColorStop(0, 'rgba(255,255,255,.04)'); gr.addColorStop(1, 'rgba(0,0,0,.18)'); g.fillStyle = gr; g.fillRect(0, 0, 1080, k.H); },
};
ART.destijl = {
  paint(g, k) {
    const { C, H } = k, rnd = dice(`${k.seed}ds`);
    fill(g, k, C.panel);
    const uniq = (a, lo, hi) => a.map(Math.round).filter((v) => v > lo && v < hi).sort((x, y) => x - y).filter((v, i, s) => !i || v - s[i - 1] > 74);
    const keep = [...k.texts.map((r) => grow(r, 6)), ...k.pieces.map((r) => grow(r, -r[2] * 0.13, -r[3] * 0.13))];
    const ys = uniq([...(k.T ? [k.T[1] - 46, k.T[1] + k.T[3] + 34] : []), ...(k.P ? [k.P[1] + k.P[3] * 0.1, k.P[1] + k.P[3] * 0.9] : []), H * (0.04 + rnd() * 0.04), H * (0.91 + rnd() * 0.04), H * (0.5 + rnd() * 0.1)], 40, H - 40);
    const xs = uniq([52 + rnd() * 20, ...(k.P ? [k.P[0] + k.P[2] * 0.1, k.P[0] + k.P[2] * 0.9] : [1080 * (0.62 + rnd() * 0.2)]), 1080 - 70 - rnd() * 50, 1080 * (0.3 + rnd() * 0.1), 1080 * (0.7 + rnd() * 0.08)], 34, 1050);
    const X = [0, ...xs, 1080], Y = [0, ...ys, H];
    const free = [];
    for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Y.length - 1; j++) { const r = [X[i], Y[j], X[i + 1] - X[i], Y[j + 1] - Y[j]]; if (!keep.some((q) => hits(r, q, -8))) free.push(r); }
    free.sort((a, b) => b[2] * b[3] - a[2] * a[3]);
    const set = [C.c, C.a, C.b, C.ink, C.b, C.c, C.a];
    free.forEach((r, i) => { if (i < set.length) { g.fillStyle = set[(i + k.n) % set.length]; g.fillRect(...r); } });
    g.fillStyle = C.ink;
    const T = 15;
    const crosses = (r) => keep.some((q) => hits(r, q, -10));
    for (const x of xs) for (let j = 0; j < Y.length - 1; j++) { const r = [x - T / 2, Y[j] - T / 2, T, Y[j + 1] - Y[j] + T]; if (!crosses(r)) g.fillRect(...r); }
    for (const y of ys) for (let i = 0; i < X.length - 1; i++) { const r = [X[i] - T / 2, y - T / 2, X[i + 1] - X[i] + T, T]; if (!crosses(r)) g.fillRect(...r); }
  },
};
ART.memphis = {
  paint(g, k) {
    const { C, H } = k, I = C.ink, rnd = dice(`${k.seed}mm`);
    fill(g, k, k.ground);
    if (k.P) {
      const [x, y] = mid(k.P), R = clearOf(k, x, y, Math.min(400, Math.max(k.P[2], k.P[3]) * 0.48), 34);
      g.fillStyle = C.b; disc(g, x + 18, y + 14, R); g.fill();
      inset(g, () => disc(g, x + 18, y + 14, R), () => { g.fillStyle = alpha(I, 0.9); dots(g, x - R, y + R * 0.1, R * 2.2, R, 34, 4.5); });
      g.lineWidth = 8; g.strokeStyle = I; disc(g, x - 12, y - 10, R); g.stroke();
    }
    const cols = [C.a, C.c, C.d, C.b];
    scatter(k, 24, [60, 170], (x, y, s, i, r) => at(g, x, y, r() * TAU, () => {
      const col = cols[i % 4];
      g.lineCap = g.lineJoin = 'round';
      switch (i % 8) {
        case 0: squiggle(g, s * 1.2, s * 0.26, 5); g.lineWidth = 17; g.strokeStyle = I; g.stroke(); g.lineWidth = 9; g.strokeStyle = col; g.stroke(); break;
        case 1: poly(g, [[0, -s * 0.45], [s * 0.42, s * 0.35], [-s * 0.42, s * 0.35]]); g.save(); g.translate(8, 8); g.fillStyle = I; g.fill(); g.restore(); g.fillStyle = col; g.fill(); g.lineWidth = 6; g.strokeStyle = I; g.stroke(); break;
        case 2: zigzag(g, s * 1.2, s * 0.16, 6); g.lineWidth = 10; g.strokeStyle = i % 16 > 8 ? I : col; g.stroke(); break;
        case 3: g.fillStyle = col; dots(g, -s * 0.4, -s * 0.4, s * 0.8, s * 0.8, s * 0.2, s * 0.055); break;
        case 4: g.beginPath(); g.arc(0, 0, s * 0.42, 0, Math.PI); g.closePath(); g.fillStyle = col; g.fill(); inset(g, () => { g.beginPath(); g.arc(0, 0, s * 0.42, 0, Math.PI); g.closePath(); }, () => { g.fillStyle = I; stripes(g, -s * 0.5, 0, s, s, 18, 6); }); g.lineWidth = 6; g.strokeStyle = I; g.stroke(); break;
        case 5: g.lineWidth = 15; g.strokeStyle = I; disc(g, 0, 0, s * 0.3); g.stroke(); g.lineWidth = 7; g.strokeStyle = col; g.stroke(); break;
        case 6: for (const a of [0, Math.PI / 2]) { g.save(); g.rotate(a); g.fillStyle = I; g.fillRect(-s * 0.3, -9, s * 0.6, 18); g.restore(); } break;
        default: g.beginPath(); g.roundRect(-s * 0.5, -s * 0.13, s, s * 0.26, s * 0.13); g.save(); g.translate(7, 8); g.fillStyle = I; g.fill(); g.restore(); g.fillStyle = col; g.fill(); g.lineWidth = 6; g.strokeStyle = I; g.stroke();
      }
    }));
    g.fillStyle = I;
    for (let i = 0; i < 40; i++) { const x = rnd() * 1080, y = rnd() * H; if (!k.texts.some((t) => hits([x, y, 14, 14], t, 18))) at(g, x, y, rnd() * 3, () => g.fillRect(-9, -2.5, 18, 5)); }
  },
};
ART.psych = {
  gl: 'psych', q: 0.75,
  live(g, k) { const C = k.C, c = live('psych', k, [k.calm, ...[C.a, C.b, C.c, C.d, '#ff6a13'].map((v) => v)]); if (c) g.drawImage(c, 0, 0, 1080, k.H); else fill(g, k, k.ground); },
  over(g, k) { grain(g, k, 0.1); },
};
ART.vapor = {
  gl: 'vapor', q: 1,
  live(g, k) { const C = k.C, c = live('vapor', k, [k.ground, C.a, mixHex(C.a, C.b, 0.75), C.b, C.c, C.d]); if (c) g.drawImage(c, 0, 0, 1080, k.H); else fill(g, k, k.ground); },
  over(g, k) { g.fillStyle = 'rgba(8,0,24,.10)'; for (let y = 0; y < k.H; y += 6) g.fillRect(0, y, 1080, 2.4); },
};
ART.steam = {
  paint(g, k) {
    const { C, H } = k;
    mat(g, k, 4, [k.ground, dark(C.b, 0.25), dark(C.d, 0.1)]);
    g.lineWidth = 44; g.strokeStyle = metal(g, 0, 0, 1080, H, dark(C.b, 0.1)); g.strokeRect(22, 22, 1036, H - 44);
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeRect(45, 45, 990, H - 90); g.strokeStyle = 'rgba(255,230,170,.35)'; g.strokeRect(3, 3, 1074, H - 6);
    const nx = 12, ny = Math.round((H / 1080) * 12);
    for (let i = 0; i < nx; i++) for (const y of [22, H - 22]) rivet(g, 22 + (1036 / (nx - 1)) * i, y, 9, C.a);
    for (let i = 1; i < ny; i++) for (const x of [22, 1058]) rivet(g, x, 22 + ((H - 44) / ny) * i, 9, C.a);
    const r = room(k, 26, 92, 44);
    if (r) {
      const [x, y] = mid(r), q = Math.min(r[2], r[3]) / 2 - 20, round = r[2] < r[3] * 1.5 && r[3] < r[2] * 1.5;
      const path = (d) => { g.beginPath(); if (round) g.arc(x, y, q + d, 0, TAU); else g.roundRect(r[0] - d + 24, r[1] - d + 24, r[2] + d * 2 - 48, r[3] + d * 2 - 48, 80 + d); };
      g.save(); g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = 46; g.shadowOffsetY = 18; path(30); g.fillStyle = metal(g, x - q, y - q, x + q, y + q, C.a); g.fill(); g.restore();
      g.lineWidth = 3; g.strokeStyle = 'rgba(40,20,0,.7)'; path(28); g.stroke(); path(1); g.stroke(); g.strokeStyle = 'rgba(255,240,190,.6)'; path(31); g.stroke();
      inset(g, () => path(0), () => { const gr = g.createRadialGradient(x, y - q * 0.3, 20, x, y, q * 1.35); gr.addColorStop(0, light(C.panel, 0.5)); gr.addColorStop(0.7, C.panel); gr.addColorStop(1, dark(C.panel, 0.38)); g.fillStyle = gr; g.fillRect(r[0] - 40, r[1] - 40, r[2] + 80, r[3] + 80); g.shadowColor = 'rgba(30,12,0,.8)'; g.shadowBlur = 50; g.shadowOffsetY = 12; g.lineWidth = 40; g.strokeStyle = 'rgba(30,12,0,.4)'; path(20); g.stroke(); });
      const n = round ? 16 : 0;
      for (let i = 0; i < n; i++) rivet(g, x + Math.cos((i / n) * TAU) * (q + 15), y + Math.sin((i / n) * TAU) * (q + 15), 8, C.b);
      if (!n) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]]) rivet(g, r[0] + 9 + a * (r[2] - 18), r[1] + 9 + b * (r[3] - 18), 8, C.b);
    }
  },
  live(g, k) {
    const { C, H } = k, list = [[60, H - 70, 170, 20, C.a, 1], [290, H + 10, 120, 14, C.b, -1.42], [1040, 70, 150, 18, C.b, 1], [880, -10, 95, 12, C.a, -1.58], [1050, H - 90, 120, 15, C.c, -1], [40, H * 0.5, 80, 12, C.b, 1.4]];
    for (const [x, y, r, n, c, v] of list) if (!k.texts.some((t) => hits([x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5], t, 4))) at(g, x, y, 0, () => { gear(g, r, n, 0.16, c, (k.t * 0.35 * v * 150) / r); rivet(g, 0, 0, r * 0.11, C.a); });
  },
};
ART.grunge = {
  paint(g, k) {
    const { C, H } = k, rnd = dice(`${k.seed}gr`);
    mat(g, k, 7, [k.ground, C.c]);
    // A rubbed patch under the words.
    for (const [x, y, w, h] of k.texts) { g.save(); g.filter = 'blur(26px)'; g.globalAlpha = 0.62; g.fillStyle = light(k.ground, 0.22); g.fillRect(x - 30, y - 16, w + 60, h + 32); g.restore(); }
    const splat = (x, y, s, c) => { g.fillStyle = c; blob(g, x, y, s, s * 0.85, `${k.seed}${x}`, 0.3, 11); g.fill(); for (let i = 0; i < 26; i++) { const a = rnd() * TAU, d = s * (1 + rnd() ** 2 * 1.6), r = s * (0.02 + rnd() ** 3 * 0.16); disc(g, x + Math.cos(a) * d, y + Math.sin(a) * d, r); g.fill(); } };
    g.save();
    g.globalCompositeOperation = 'multiply';
    scatter(k, 3, [120, 190], (x, y, s, i) => { g.globalAlpha = 0.9; splat(x, y, s * 0.36, [C.a, C.c, C.b][i % 3]); }, { off: 60 });
    g.restore();
    const r = room(k, 24, 30);
    if (r) {
      // Halftone behind, then a torn sheet.
      const [x, y] = mid(r), R = clearOf(k, x, y, Math.max(r[2], r[3]) * 0.52);
      g.fillStyle = alpha(C.ink, 0.85);
      for (let b = -R; b < R; b += 21) for (let a = -R; a < R; a += 21) { const d = Math.hypot(a, b) / R; if (d < 1) { disc(g, x + a + ((b / 21) % 2 ? 10 : 0), y + b, Math.max(0, 9.5 * (1 - d) ** 0.6)); g.fill(); } }
      const torn = [], step = 24;
      const edge = (x0, y0, x1, y1) => { const n = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / step)); for (let i = 0; i < n; i++) torn.push([x0 + ((x1 - x0) * i) / n + (rnd() - 0.5) * 13, y0 + ((y1 - y0) * i) / n + (rnd() - 0.5) * 13]); };
      const q = grow(r, -14);
      edge(q[0], q[1], q[0] + q[2], q[1]); edge(q[0] + q[2], q[1], q[0] + q[2], q[1] + q[3]); edge(q[0] + q[2], q[1] + q[3], q[0], q[1] + q[3]); edge(q[0], q[1] + q[3], q[0], q[1]);
      at(g, x, y, -0.022, () => { g.translate(-x, -y); g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 26; g.shadowOffsetY = 12; poly(g, torn); g.fillStyle = '#fffdf6'; g.fill(); g.restore(); g.save(); g.translate(x, y); g.scale(0.985, 0.985); g.translate(-x, -y); poly(g, torn.map(([a, b]) => [a + (rnd() - 0.5) * 7, b + (rnd() - 0.5) * 7])); g.fillStyle = C.panel; g.fill(); g.restore();
        for (const [a, b, t] of [[q[0] + 30, q[1] + 8, -0.7], [q[0] + q[2] - 30, q[1] + 8, 0.7]]) at(g, a, b, t, () => { g.fillStyle = 'rgba(222,203,140,.78)'; g.beginPath(); g.moveTo(-84, -25); for (let i = 0; i <= 8; i++) g.lineTo(84 + (i % 2 ? 6 : -2), -25 + i * 6.2); for (let i = 0; i <= 8; i++) g.lineTo(-84 + (i % 2 ? -6 : 2), 25 - i * 6.2); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(-84, -8, 168, 9); }); });
    }
    if (k.title) { const [x, y, w, h] = k.title; g.strokeStyle = C.a; g.lineCap = 'round'; for (let j = 0; j < 2; j++) { g.lineWidth = 8 - j * 3; g.beginPath(); for (let i = 0; i <= 14; i++) g.lineTo(x - 8 + ((Math.min(w, k.titleW) + 16) * i) / 14, y + h - 6 + j * 9 + (rnd() - 0.5) * 7); g.stroke(); } }
  },
  over(g, k) { grain(g, k, 0.22); },
};
ART.paper = {
  paint(g, k) {
    const { C, H } = k;
    mat(g, k, 9, [k.ground]);
    const hold = [k.T, k.P].filter(Boolean), box = hold.length ? hold.reduce((a, b) => { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]; }) : [140, H * 0.2, 800, H * 0.6];
    const set = [C.d, C.c, C.b, C.a].map((c, i) => mixHex(c, k.ground, 0.1 + i * 0.02));
    // Sheets with a hole, each nearer than the last.
    set.forEach((col, i) => {
      const s = 4 - i, pad = 34 + (3 - s) * 0 + i * 30, x0 = Math.max(-60, Math.min(box[0] - pad, 60 + i * -22)), y0 = Math.max(-60, Math.min(box[1] - pad, 70 - i * 26)), x1 = Math.min(1140, Math.max(box[0] + box[2] + pad, 1020 + i * 22)), y1 = Math.min(H + 60, Math.max(box[1] + box[3] + pad, H - 70 + i * 26));
      const rnd = dice(`${k.seed}p${i}`), pts = [], n = 34, W = x1 - x0, D = y1 - y0;
      for (let q = 0; q < n; q++) { const a = (q / n) * TAU, e = 0.16, cx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** e, cy = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** e, w = 9 + rnd() * 17; pts.push([x0 + W / 2 + cx * (W / 2 + w), y0 + D / 2 + cy * (D / 2 + w)]); }
      g.save();
      g.shadowColor = 'rgba(50,20,40,.42)'; g.shadowBlur = 30; g.shadowOffsetX = 5; g.shadowOffsetY = 12;
      g.beginPath(); g.rect(-90, -90, 1260, H + 180);
      for (let q = 0; q < n; q++) { const a = pts[q], b = pts[(q + 1) % n]; const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; if (!q) g.moveTo(mx, my); else g.quadraticCurveTo(a[0], a[1], mx, my); }
      g.closePath();
      g.fillStyle = col; g.fill('evenodd');
      g.restore();
    });
    // Leaves and flowers cut from the same paper.
    const cutOut = (f, c) => { g.save(); g.shadowColor = 'rgba(50,20,40,.4)'; g.shadowBlur = 16; g.shadowOffsetX = 4; g.shadowOffsetY = 8; g.fillStyle = c; f(); g.fill(); g.restore(); };
    const flower = (x, y, s, c, d) => at(g, x, y, s, () => { for (let i = 0; i < 6; i++) at(g, 0, 0, (i / 6) * TAU, () => cutOut(() => { g.beginPath(); g.ellipse(0, -s * 0.5, s * 0.25, s * 0.42, 0, 0, TAU); }, i % 2 ? c : light(c, 0.12))); cutOut(() => disc(g, 0, 0, s * 0.23), d); });
    const leaf = (x, y, s, a, c) => at(g, x, y, a, () => { cutOut(() => { g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.5, -s * 0.42, s, 0); g.quadraticCurveTo(s * 0.5, s * 0.42, 0, 0); }, c); g.strokeStyle = 'rgba(0,0,0,.14)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(8, 0); g.lineTo(s * 0.85, 0); g.stroke(); });
    const spots = [[70, H - 80], [1010, H - 90], [1015, 80], [66, 86], [540, H - 20], [1050, H * 0.5]];
    spots.forEach(([x, y], i) => { if (k.texts.some((t) => hits([x - 90, y - 90, 180, 180], t)) || k.pieces.some((t) => hits([x - 80, y - 80, 160, 160], grow(t, -60)))) return; for (let q = 0; q < 4; q++) leaf(x, y, 120 + (q % 2) * 34, q * 1.6 + i, [C.c, dark(C.c, 0.14), mixHex(C.c, C.b, 0.35)][q % 3]); flower(x, y, 88, [C.a, C.b, C.d, '#ffffff'][i % 4], [C.b, C.a, C.b, C.a][i % 4]); });
  },
  over(g, k) { grain(g, k, 0.08); },
};
ART.glitch = {
  gl: 'glitch', q: 1,
  live(g, k) {
    const C = k.C, c = live('glitch', k, [k.ground, C.a, C.b, C.c, C.d, C.ink]);
    if (c) g.drawImage(c, 0, 0, 1080, k.H); else fill(g, k, k.ground);
    const r = room(k, 16, 40);
    if (r) { const j = k.still ? 0 : (Math.floor(k.t * 8) % 5 === 0 ? 8 : 0); for (const [col, o] of [[C.c, -5 - j], [C.a, 5 + j], [C.ink, 0]]) { g.strokeStyle = alpha(col, 0.85); g.lineWidth = 4; const s = 62; for (const [x, y, a, b] of [[r[0], r[1], 1, 1], [r[0] + r[2], r[1], -1, 1], [r[0], r[1] + r[3], 1, -1], [r[0] + r[2], r[1] + r[3], -1, -1]]) { g.beginPath(); g.moveTo(x + o + a * s, y); g.lineTo(x + o, y); g.lineTo(x + o, y + b * s); g.stroke(); } } }
  },
  over(g, k) {
    g.fillStyle = 'rgba(0,0,0,.16)';
    for (let y = 0; y < k.H; y += 5) g.fillRect(0, y, 1080, 2);
    const beat = k.still ? 2 : Math.floor(k.t * 7);
    if (k.still || hash(`${beat}${k.seed}`) % 4 === 0) for (let i = 0; i < 3; i++) { const y = hash(`${beat}a${i}`) % k.H, h = 5 + (hash(`${beat}h${i}`) % 22); if (k.texts.some((t) => hits([0, y, 1080, h], t, 2)) && k.still) continue; g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.5; g.drawImage(g.canvas, 0, y * k.u, k.w, h * k.u, (hash(`${beat}d${i}`) % 60) - 30, y, 1080, h); g.restore(); }
  },
};
ART.anti = {
  paint(g, k) {
    const { C, H } = k, rnd = dice(`${k.seed}an`);
    fill(g, k, k.ground);
    g.strokeStyle = alpha('#000000', 0.12); g.lineWidth = 2; for (let x = 0; x < 1080; x += 60) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 0; y < H; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(1080, y); g.stroke(); }
    const bevel = (x, y, w, h, up = true) => { g.fillStyle = '#c6c6c6'; g.fillRect(x, y, w, h); for (const [c, a] of [[up ? '#ffffff' : '#6a6a6a', 0], [up ? '#5a5a5a' : '#ffffff', 1]]) { g.strokeStyle = c; g.lineWidth = 6; g.beginPath(); if (!a) { g.moveTo(x + 3, y + h - 3); g.lineTo(x + 3, y + 3); g.lineTo(x + w - 3, y + 3); } else { g.moveTo(x + w - 3, y + 3); g.lineTo(x + w - 3, y + h - 3); g.lineTo(x + 3, y + h - 3); } g.stroke(); } };
    const win = (x, y, w, h, body) => { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x + 16, y + 16, w, h); bevel(x, y, w, h); const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, '#00007f'); gr.addColorStop(1, '#1084d0'); g.fillStyle = gr; g.fillRect(x + 10, y + 10, w - 20, 40); for (let i = 0; i < 3; i++) { bevel(x + w - 52 - i * 42, y + 14, 36, 32); g.strokeStyle = '#000'; g.lineWidth = 4; g.beginPath(); const a = x + w - 52 - i * 42; if (!i) { g.moveTo(a + 11, y + 22); g.lineTo(a + 25, y + 38); g.moveTo(a + 25, y + 22); g.lineTo(a + 11, y + 38); } else if (i === 1) g.rect(a + 10, y + 22, 16, 14); else { g.moveTo(a + 9, y + 38); g.lineTo(a + 24, y + 38); } g.stroke(); } inset(g, () => { g.beginPath(); g.rect(x + 12, y + 56, w - 24, h - 68); }, () => body(x + 12, y + 56, w - 24, h - 68)); };
    const check = (x, y, w, h, s = 26) => { g.fillStyle = '#fff'; g.fillRect(x, y, w, h); g.fillStyle = '#cfcfcf'; for (let b = 0; b * s < h; b++) for (let a = 0; a * s < w; a++) if ((a + b) % 2) g.fillRect(x + a * s, y + b * s, s, s); };
    // Too much of everything, off the words.
    scatter(k, 5, [150, 300], (x, y, s, i, r) => { const gr = g.createLinearGradient(x - s / 2, 0, x + s / 2, 0); ['#ff0000', '#ffee00', '#00ff66', '#00d0ff', '#5a00ff', '#ff00c8'].forEach((c, q) => gr.addColorStop(q / 5, c)); at(g, x, y, r() * 2, () => { g.translate(-x, -y); if (i % 3 === 0) { g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, s * 0.5, s * 0.22, 0, 0, TAU); g.fill(); } else if (i % 3 === 1) { g.translate(x, y); star(g, 14, s * 0.5, s * 0.36); g.fillStyle = [C.a, C.b, C.d][i % 3]; g.fill(); g.lineWidth = 5; g.strokeStyle = '#000'; g.stroke(); } else { g.fillStyle = '#000'; g.fillRect(x - s / 2, y - 8, s, 16); } }); }, { off: 24, piece: false });
    const r = room(k, 34, 14);
    if (r) win(r[0], Math.max(6, r[1] - 46), r[2], r[3] + 46, (x, y, w, h) => check(x, y, w, h));
    scatter(k, 3, [160, 230], (x, y, s, i) => win(x - s * 0.55, y - s * 0.4, s * 1.1, s * 0.8, (a, b, w, h) => { g.fillStyle = [C.a, C.b, C.c][i % 3]; g.fillRect(a, b, w, h); g.fillStyle = '#fff'; at(g, a + w / 2, b + h / 2, i, () => { star(g, 5, h * 0.36, h * 0.16); g.fill(); }); }), { off: 18, seed: 'w' });
    g.lineCap = 'round'; g.strokeStyle = C.d; g.lineWidth = 11;
    scatter(k, 2, [150, 240], (x, y, s) => { g.beginPath(); g.moveTo(x - s / 2, y); for (let i = 1; i < 7; i++) g.quadraticCurveTo(x - s / 2 + ((i - 0.5) * s) / 6, y + (rnd() - 0.5) * s, x - s / 2 + (i * s) / 6, y + (rnd() - 0.5) * s * 0.5); g.stroke(); }, { off: 14, seed: 's' });
    if (k.title) { const q = grow([k.title[0], k.title[1], k.titleW, k.title[3]], 14, 10); g.setLineDash([10, 8]); g.strokeStyle = '#000'; g.lineWidth = 3; g.strokeRect(...q); g.setLineDash([]); g.fillStyle = '#fff'; for (const [x, y] of [[0, 0], [0.5, 0], [1, 0], [0, 1], [0.5, 1], [1, 1], [0, 0.5], [1, 0.5]]) { g.fillRect(q[0] + x * q[2] - 8, q[1] + y * q[3] - 8, 16, 16); g.strokeRect(q[0] + x * q[2] - 8, q[1] + y * q[3] - 8, 16, 16); } }
  },
};
ART.inflate = {
  gl: 'inflate', q: 0.8,
  live(g, k) { const C = k.C, c = live('inflate', k, [k.ground, C.a, C.b, C.c, C.d, C.ink]); if (c) g.drawImage(c, 0, 0, 1080, k.H); else fill(g, k, k.ground); if (k.P) { const [x, y] = mid(k.P), R = Math.max(k.P[2], k.P[3]) * 0.56, gr = g.createRadialGradient(x, y, 10, x, y, R); gr.addColorStop(0, alpha(light(k.ground, 0.8), 0.95)); gr.addColorStop(0.55, alpha(light(k.ground, 0.6), 0.55)); gr.addColorStop(1, alpha(light(k.ground, 0.5), 0)); g.fillStyle = gr; g.fillRect(x - R, y - R, R * 2, R * 2); } },
};
ART.iso = {
  paint(g, k) {
    const { C, H } = k;
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, light(k.ground, 0.45)); bg.addColorStop(1, k.ground); g.fillStyle = bg; g.fillRect(0, 0, 1080, H);
    g.strokeStyle = alpha(C.a, 0.13); g.lineWidth = 2;
    for (let i = -20; i < 60; i++) { g.beginPath(); g.moveTo(0, i * 66); g.lineTo(1080, i * 66 + 540); g.stroke(); g.beginPath(); g.moveTo(0, i * 66); g.lineTo(1080, i * 66 - 540); g.stroke(); }
    const tone = (c) => [light(c, 0.3), dark(c, 0.06), dark(c, 0.28)];
    const prop = (x, y, s, c, tall) => { g.save(); g.fillStyle = 'rgba(30,20,80,.16)'; poly(g, [[x, y + s * 0.5 + tall], [x + s, y + tall], [x + s * 1.9, y + tall + s * 0.45], [x + s * 0.9, y + s * 0.95 + tall]]); g.fill(); g.restore(); cube(g, x, y, s, tall, ...tone(c)); };
    if (k.P) {
      const [x, y] = mid(k.P), s = Math.min(500, Math.max(k.P[2], k.P[3] * 1.15) * 0.62), y0 = y + Math.min(30, s * 0.06);
      const steps = [[1.0, 70, C.a], [0.84, 34, light(C.a, 0.4)]];
      g.fillStyle = 'rgba(30,20,80,.2)'; poly(g, [[x, y0 + s * 0.5 + 90], [x + s, y0 + 90], [x + s * 1.25, y0 + 130], [x + s * 0.2, y0 + s * 0.62 + 150]]); g.fill();
      let up = 0;
      for (const [q, tall, c] of steps) { cube(g, x, y0 - up, s * q, tall, ...tone(c)); up += tall * 0.55; }
      const q = s * 0.84; poly(g, [[x, y0 - up + 34 * 0.55 - q * 0.5 + 14], [x + q - 28, y0 - up + 34 * 0.55], [x, y0 - up + 34 * 0.55 + q * 0.5 - 14], [x - q + 28, y0 - up + 34 * 0.55]]); g.lineWidth = 3; g.strokeStyle = alpha('#ffffff', 0.55); g.stroke();
    }
    scatter(k, 10, [90, 170], (x, y, s, i, r) => prop(x, y - s * 0.2, s * 0.42, [C.b, C.c, C.d, C.a][i % 4], s * (0.25 + r() * 0.6)), { off: 40, seed: 'c', edge: 0.2 });
  },
};
ART.ukiyo = {
  paint(g, k) {
    const { C, H } = k, I = C.ink;
    mat(g, k, 6, [k.ground]);
    const sky = g.createLinearGradient(0, 0, 0, H * 0.5); sky.addColorStop(0, alpha(C.a, 0.78)); sky.addColorStop(0.22, alpha(C.a, 0.26)); sky.addColorStop(0.5, alpha(C.a, 0)); g.globalCompositeOperation = 'multiply'; g.fillStyle = sky; g.fillRect(0, 0, 1080, H * 0.5); g.globalCompositeOperation = 'source-over';
    const [cx, cy] = k.P ? mid(k.P) : [770, k.T && k.T[1] < H * 0.3 ? H * 0.62 : H * 0.19], R = clearOf(k, cx, cy, k.P ? Math.min(380, Math.max(k.P[2], k.P[3]) * 0.46) : 230);
    const sun = g.createLinearGradient(0, cy - R, 0, cy + R); sun.addColorStop(0, C.b); sun.addColorStop(1, light(C.b, 0.32)); g.fillStyle = sun; disc(g, cx, cy, R); g.fill();
    // Bands of mist.
    const mist = (x, y, w, h) => { g.fillStyle = alpha(k.ground, 0.94); g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.roundRect(x + w * 0.18, y - h * 0.82, w * 0.5, h, h / 2); g.roundRect(x - w * 0.12, y + h * 0.82, w * 0.6, h, h / 2); g.fill(); };
    for (const r of [[-120, cy + R * 0.62, 420, 34], [820, cy - R * 0.7, 420, 30], [760, cy + R * 0.78, 360, 28]]) if (!k.texts.some((t) => hits([r[0], r[1] - 34, r[2], 100], t, 4)) && R > 130) mist(...r);
    // The sea, in scales, with breakers.
    const low = k.texts.length ? Math.max(...k.texts.map((t) => t[1] + t[3])) : H * 0.8, sea = Math.max(H - 250, Math.min(H - 52, low + 40));
    inset(g, () => { g.beginPath(); g.moveTo(0, sea + 40); for (let x = 0; x <= 1080; x += 180) g.quadraticCurveTo(x + 45, sea - 6, x + 90, sea + 26), g.quadraticCurveTo(x + 135, sea + 58, x + 180, sea + 30); g.lineTo(1080, H); g.lineTo(0, H); g.closePath(); }, () => scales(g, 0, sea - 40, 1080, H - sea + 80, 46, C.a, light(C.a, 0.72)));
    const wave = (x, s, flip) => { g.save(); g.translate(x, H + 10); g.scale(flip ? -s : s, s); g.beginPath(); g.moveTo(-260, 0); g.bezierCurveTo(-200, -120, -120, -260, 20, -268); g.bezierCurveTo(110, -270, 150, -200, 120, -160); g.bezierCurveTo(90, -196, 40, -190, 30, -150); g.bezierCurveTo(16, -96, 90, -40, 200, 0); g.closePath(); g.fillStyle = C.a; g.fill(); g.lineWidth = 5; g.strokeStyle = I; g.stroke(); g.strokeStyle = light(C.a, 0.75); g.lineWidth = 6; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-200 + i * 46, -10); g.bezierCurveTo(-150 + i * 40, -120, -80 + i * 34, -220 + i * 12, 10 + i * 10, -236 + i * 16); g.stroke(); } g.fillStyle = '#fbf6e8'; g.strokeStyle = I; g.lineWidth = 3; for (const [a, b, r] of [[18, -270, 24], [58, -272, 22], [96, -254, 22], [122, -222, 20], [126, -186, 17], [104, -166, 14], [-16, -256, 18]]) { disc(g, a, b, r); g.fill(); g.stroke(); } g.restore(); };
    const free = (x, w) => !k.texts.some((t) => hits([x - w, H - 250, w * 2, 250], t, 8));
    if (free(120, 220)) wave(130, 0.86, false);
    if (free(960, 220)) wave(960, 0.98, true);
    g.strokeStyle = I; g.lineWidth = 5; g.strokeRect(26, 26, 1028, H - 52); g.lineWidth = 1.8; g.strokeRect(37, 37, 1006, H - 74);
    // A red seal.
    const seal = [[958, 62], [62, 62], [958, H - 148]].find(([x, y]) => !k.texts.some((t) => hits([x, y, 62, 62], t, 8)));
    if (seal) { const [x, y] = seal; g.fillStyle = C.b; g.beginPath(); g.roundRect(x, y, 62, 62, 8); g.fill(); g.strokeStyle = '#fbf1dc'; g.lineWidth = 4; g.strokeRect(x + 7, y + 7, 48, 48); g.lineWidth = 5; g.beginPath(); g.moveTo(x + 17, y + 20); g.lineTo(x + 24, y + 44); g.lineTo(x + 31, y + 26); g.lineTo(x + 38, y + 44); g.lineTo(x + 45, y + 20); g.stroke(); }
  },
  over(g, k) { grain(g, k, 0.16); },
};
ART.brutal = {
  paint(g, k) {
    const { C, H } = k, I = C.ink;
    if (k.n % 4 === 2) mat(g, k, 8, [k.ground]); else fill(g, k, k.ground);
    const r = room(k, 10, 46, 46);
    if (r) { g.fillStyle = I; g.fillRect(r[0] + 22, r[1] + 22, r[2], r[3]); g.fillStyle = k.ground === C.b || k.ground === '#ffe600' ? '#ffffff' : C.b; g.fillRect(...r); g.lineWidth = 9; g.strokeStyle = I; g.strokeRect(...r); inset(g, () => { g.beginPath(); g.rect(r[0], r[1], r[2], 34); }, () => { g.fillStyle = I; g.fillRect(r[0], r[1], r[2], 34); }); g.fillStyle = k.ground; for (let i = 0; i < 3; i++) { g.fillRect(r[0] + 14 + i * 28, r[1] + 11, 14, 14); } }
    g.lineWidth = 10; g.strokeStyle = I; g.strokeRect(5, 5, 1070, H - 10);
    scatter(k, 4, [90, 190], (x, y, s, i, d) => { g.fillStyle = I; if (i % 4 === 0) at(g, x, y, d(), () => { for (let q = 0; q < 4; q++) { g.rotate(Math.PI / 4); g.fillRect(-s / 2, -s * 0.07, s, s * 0.14); } }); else if (i % 4 === 1) inset(g, () => { g.beginPath(); g.rect(x - s * 0.7, y - s * 0.18, s * 1.4, s * 0.36); }, () => { for (let a = -s; a < s * 2; a += 34) poly(g, [[x - s + a, y - s], [x - s + a + 16, y - s], [x - s + a - s * 1.2 + 16, y + s], [x - s + a - s * 1.2, y + s]]), g.fill(); }); else if (i % 4 === 2) { g.fillStyle = C.c; g.fillRect(x - s * 0.3, y - s * 0.3, s * 0.6, s * 0.6); g.lineWidth = 8; g.strokeStyle = I; g.strokeRect(x - s * 0.3, y - s * 0.3, s * 0.6, s * 0.6); } else { g.lineWidth = 13; g.strokeStyle = I; g.beginPath(); g.moveTo(x - s * 0.4, y + s * 0.4); g.lineTo(x + s * 0.38, y - s * 0.38); g.moveTo(x - s * 0.1, y - s * 0.38); g.lineTo(x + s * 0.38, y - s * 0.38); g.lineTo(x + s * 0.38, y + s * 0.1); g.stroke(); } }, { off: 30, edge: 0 });
  },
  live(g, k) {
    // The name, running past along an edge that is free.
    const { C, H } = k, y = [H - 62, 10].find((q) => !k.texts.some((t) => hits([0, q, 1080, 52], t, 6)) && !k.pieces.some((t) => hits([0, q, 1080, 52], t, -30)));
    if (y === undefined) return;
    g.fillStyle = C.ink; g.fillRect(0, y, 1080, 52);
    g.fillStyle = k.ground === C.ink ? '#fff' : C.b; g.font = `400 34px "${k.head}", Anton, sans-serif`; g.textBaseline = 'middle'; g.letterSpacing = '3px';
    const word = 'WINNIEE  ✳  ', w = g.measureText(word).width, off = -((k.t * 70) % w);
    for (let x = off; x < 1080; x += w) g.fillText(word, x, y + 28);
    g.textBaseline = 'alphabetic'; g.letterSpacing = '0px';
  },
};
ART.bauhaus = {
  paint(g, k) {
    const { C, H } = k, I = C.ink, rnd = dice(`${k.seed}bh`);
    mat(g, k, 5, [k.ground]);
    const [cx, cy] = k.P ? mid(k.P) : [820, H * 0.3], R = clearOf(k, cx, cy, k.P ? Math.min(430, Math.max(k.P[2], k.P[3]) * 0.5) : 220, 46), v = (k.n + (k.seed % 3)) % 3;
    if (v === 0) { g.fillStyle = C.c; disc(g, cx + 30, cy, R); g.fill(); g.fillStyle = C.b; g.beginPath(); g.moveTo(cx + 30, cy); g.arc(cx + 30, cy, R, Math.PI * 0.5, Math.PI); g.closePath(); g.fill(); } else if (v === 1) { g.fillStyle = C.b; g.beginPath(); g.arc(cx, cy, R, -Math.PI / 4, Math.PI * 0.75); g.closePath(); g.fill(); g.fillStyle = C.a; g.beginPath(); g.arc(cx, cy, R, Math.PI * 0.75, Math.PI * 1.75); g.closePath(); g.fill(); } else { for (let i = 0; i < 5; i++) { g.fillStyle = [C.a, k.ground, C.c, k.ground, C.b][i]; disc(g, cx, cy, R * (1 - i * 0.17)); g.fill(); } }
    const busy = (r) => k.texts.some((t) => hits(r, t, 12));
    const try1 = (r, f) => { if (!busy(r)) f(...r); };
    try1([0, H - 250, 250, 250], (x, y, s) => { g.fillStyle = C.a; g.beginPath(); g.moveTo(x, y + s); g.arc(x, y + s, s, -Math.PI / 2, 0); g.closePath(); g.fill(); g.fillStyle = k.ground; g.beginPath(); g.moveTo(x, y + s); g.arc(x, y + s, s * 0.5, -Math.PI / 2, 0); g.closePath(); g.fill(); });
    try1([830, 0, 250, 250], (x, y, s) => { g.fillStyle = C.b; g.beginPath(); g.moveTo(x + s, y); g.arc(x + s, y, s, Math.PI / 2, Math.PI); g.closePath(); g.fill(); g.fillStyle = I; for (let i = 0; i < 6; i++) { g.fillRect(x + s - 26 - i * 36, y + s + 18, 18, 110); } });
    try1([900, H - 260, 180, 260], (x, y, s) => { g.fillStyle = C.c; poly(g, [[x + s, y + 60], [x + s, y + 260], [x - 20, y + 260]]); g.fill(); });
    try1([0, H * 0.4, 60, 260], (x, y, s, h) => { g.fillStyle = I; g.fillRect(0, y, 26, h); g.fillStyle = C.c; g.fillRect(0, y + h * 0.4, 26, h * 0.24); });
    g.strokeStyle = I; g.lineWidth = 9;
    scatter(k, 3, [80, 140], (x, y, s, i) => { if (i === 0) { for (let q = 1; q < 5; q++) { g.lineWidth = 8; g.beginPath(); g.arc(x - s / 2, y + s / 2, (s * q) / 4, -Math.PI / 2, 0); g.stroke(); } } else if (i === 1) { g.fillStyle = I; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if ((a + b) % 2) g.fillRect(x - s / 2 + (a * s) / 4, y - s / 2 + (b * s) / 4, s / 4, s / 4); } else { g.fillStyle = [C.a, C.c, C.b][i % 3]; disc(g, x, y, s * 0.4); g.fill(); } }, { off: 22, seed: 'x', edge: 0 });
    at(g, 0, 0, 0, () => { const y = k.T ? k.T[1] + k.T[3] / 2 < H / 2 ? H - 26 : 26 : H - 26; if (!busy([0, y - 8, 1080, 16])) { g.fillStyle = I; g.fillRect(80 + rnd() * 100, y - 5, 560, 10); } });
  },
  over(g, k) { grain(g, k, 0.12); },
};
ART.midcentury = {
  paint(g, k) {
    const { C, H } = k, I = C.ink;
    mat(g, k, 5, [k.ground]);
    const low = Math.max(0, ...k.texts.map((t) => t[1] + t[3]), ...k.pieces.map((t) => t[1] + t[3]));
    if (H - low > 66) inset(g, () => { g.beginPath(); g.rect(0, Math.max(low + 24, H - 170), 1080, 400); }, () => { const c = shade('mat', k.w, k.h, { mode: 2, seed: k.seed, colors: [C.d] }); if (c) g.drawImage(c, 0, 0, 1080, H); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, Math.max(low + 24, H - 170), 1080, 5); });
    if (k.P) { const [x, y] = mid(k.P), a = Math.max(k.P[2], 320) * 0.56, b = Math.max(k.P[3], 320) * 0.54; g.fillStyle = C.b; blob(g, x - 26, y + 16, a * 1.04, b * 1.02, `${k.seed}b1`, 0.13, 7); g.fill(); g.fillStyle = light(k.ground, 0.55); blob(g, x + 8, y - 4, a * 0.94, b * 0.92, `${k.seed}b2`, 0.1, 7); g.fill(); g.lineWidth = 4; g.strokeStyle = I; blob(g, x + 2, y + 4, a, b, `${k.seed}b3`, 0.11, 7); g.stroke(); }
    const burst = (x, y, s) => { const n = 12; for (let i = 0; i < n; i++) at(g, x, y, (i / n) * TAU, () => { const q = i % 2 ? 0.62 : 1; g.fillStyle = I; poly(g, [[-3.5, -s * 0.1], [3.5, -s * 0.1], [0, -s * 0.5 * q]]); g.fill(); if (i % 2 === 0) { g.fillStyle = [C.c, C.a, C.b][i % 3]; disc(g, 0, -s * 0.5 * q - s * 0.03, s * 0.055); g.fill(); } }); g.fillStyle = C.b; disc(g, x, y, s * 0.14); g.fill(); g.lineWidth = 4; g.strokeStyle = I; g.stroke(); };
    const boomerang = (x, y, s, a, c) => at(g, x, y, a, () => { g.beginPath(); g.moveTo(-s * 0.5, s * 0.16); g.quadraticCurveTo(-s * 0.5, -s * 0.12, -s * 0.2, -s * 0.16); g.quadraticCurveTo(0, -s * 0.42, s * 0.2, -s * 0.16); g.quadraticCurveTo(s * 0.5, -s * 0.12, s * 0.5, s * 0.16); g.quadraticCurveTo(s * 0.3, s * 0.02, 0, s * 0.06); g.quadraticCurveTo(-s * 0.3, s * 0.02, -s * 0.5, s * 0.16); g.fillStyle = c; g.fill(); });
    const atom = (x, y, s) => { g.lineWidth = 3.5; g.strokeStyle = I; for (let i = 0; i < 3; i++) at(g, x, y, (i * Math.PI) / 3, () => { g.beginPath(); g.ellipse(0, 0, s * 0.5, s * 0.17, 0, 0, TAU); g.stroke(); g.fillStyle = [C.c, C.a, C.b][i]; disc(g, s * 0.5, 0, s * 0.06); g.fill(); }); g.fillStyle = C.c; disc(g, x, y, s * 0.08); g.fill(); };
    const diamonds = (x, y, s) => { for (let i = 0; i < 4; i++) { poly(g, [[x + i * s * 0.34, y - s * 0.34], [x + i * s * 0.34 + s * 0.15, y], [x + i * s * 0.34, y + s * 0.34], [x + i * s * 0.34 - s * 0.15, y]]); g.fillStyle = [C.a, C.c, C.b, C.d][i]; g.fill(); } };
    scatter(k, 9, [120, 210], (x, y, s, i, r) => [() => burst(x, y, s), () => boomerang(x, y, s, r() * TAU, C.a), () => atom(x, y, s * 0.86), () => boomerang(x, y, s * 0.8, r() * TAU, C.c), () => diamonds(x - s * 0.5, y, s * 0.6)][i % 5](), { off: 34, edge: 0.1 });
  },
  over(g, k) { grain(g, k, 0.1); },
};

/* ------------------------------ drawing them ------------------------------ */

const held = new Map();
/** What doesn't move is drawn once. */
function once(key, k, f) {
  const had = held.get(key);
  if (had) { held.delete(key); held.set(key, had); return had; }
  while (held.size > 5) held.delete(held.keys().next().value);
  const c = document.createElement('canvas');
  c.width = k.w;
  c.height = k.h;
  const g = c.getContext('2d');
  g.scale(k.u, k.u);
  f(g);
  held.set(key, c);
  return c;
}
export const forgetArt = () => held.clear();
const sig = (k) => `${k.id}|${k.w}x${k.h}|${k.ground}|${k.seed}|${k.n}|${Object.values(k.C).join()}|${[...k.texts, ...k.pieces].map((r) => r.map(Math.round).join(' ')).join(',')}`;
/** Everything behind the layers. k: { id, w, h, u, H, C, ground, seed, n, t, still, T, P, texts, pieces, title, titleW, head, calm }. */
export function back(g, k) {
  const a = ART[k.id];
  if (!a) return;
  k.q = k.still ? Math.max(a.q ?? 1, k.w < 500 ? 1 : 0) : a.q ?? 1;
  g.save();
  g.globalAlpha = 1;
  if (a.paint) g.drawImage(once(`p${sig(k)}`, k, (q) => a.paint(q, k)), 0, 0, k.w, k.h);
  g.scale(k.u, k.u);
  if (a.live) a.live(g, k);
  g.restore();
}
/** Everything over them. */
export function over(g, k) {
  const a = ART[k.id];
  if (!a?.over) return;
  g.save();
  g.globalAlpha = 1;
  g.scale(k.u, k.u);
  a.over(g, k);
  g.restore();
}

/** A tile or a plate, as the style makes them. r in canvas pixels. */
export function plate(g, r, kind, { u, C, fill: c, radius = 24, op = 1 }) {
  const { x, y, w, h } = r, R = (v) => Math.min(v * u, w / 2, h / 2), box = (d = 0, q = radius) => { g.beginPath(); g.roundRect(x - d, y - d, w + d * 2, h + d * 2, R(q) + d); };
  const shadow = (col, blur, dx, dy) => { g.shadowColor = col; g.shadowBlur = blur * u; g.shadowOffsetX = dx * u; g.shadowOffsetY = dy * u; };
  g.save();
  switch (kind) {
    case 'tray': shadow('rgba(0,0,0,.55)', 26, 0, 10); box(10 * u, 30); g.fillStyle = metal(g, x, y, x + w, y + h, C.b); g.fill(); g.shadowColor = 'transparent'; box(0, 24); g.fillStyle = C.panel; g.fill(); g.clip(); shadow('rgba(40,18,0,.7)', 26, 0, 8); g.lineWidth = 20 * u; g.strokeStyle = 'rgba(40,18,0,.4)'; box(10 * u, 30); g.stroke(); break;
    case 'neu': for (const [col, o] of [['rgba(120,130,170,.5)', 14], ['rgba(255,255,255,.95)', -13]]) { g.save(); shadow(col, 30, o, o); box(0, 44); g.fillStyle = c; g.fill(); g.restore(); } break;
    case 'frame': box(0, 18); g.fillStyle = C.panel; g.fill(); g.lineWidth = 4 * u; g.strokeStyle = C.ink; g.stroke(); box(-9 * u, 14); g.lineWidth = 1.6 * u; g.stroke(); break;
    case 'glass': box(0, 34); g.fillStyle = 'rgba(255,255,255,.09)'; g.fill(); { const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, 'rgba(255,255,255,.8)'); gr.addColorStop(0.4, 'rgba(255,255,255,.08)'); gr.addColorStop(1, 'rgba(255,255,255,.5)'); g.strokeStyle = gr; } g.lineWidth = 2.5 * u; g.stroke(); break;
    case 'block': g.fillStyle = C.panel; g.fillRect(x, y, w, h); g.lineWidth = 11 * u; g.strokeStyle = C.ink; g.strokeRect(x, y, w, h); break;
    case 'pop': box(0, 22); g.save(); g.translate(13 * u, 13 * u); g.fillStyle = C.ink; g.fill(); g.restore(); g.fillStyle = c; g.fill(); g.lineWidth = 6 * u; g.strokeStyle = C.ink; g.stroke(); break;
    case 'blob': box(0, 70); g.fillStyle = C.panel; g.fill(); g.lineWidth = 12 * u; g.strokeStyle = C.d; g.stroke(); box(13 * u, 70); g.lineWidth = 9 * u; g.strokeStyle = C.b; g.stroke(); break;
    case 'window': g.globalAlpha *= 0.94; box(0, 10); g.fillStyle = C.panel; g.fill(); g.save(); g.clip(); { const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, C.a); gr.addColorStop(1, C.c); g.fillStyle = gr; g.fillRect(x, y, w, 30 * u); } g.fillStyle = C.paper; for (let i = 0; i < 3; i++) g.fillRect(x + w - (26 + i * 26) * u, y + 8 * u, 15 * u, 15 * u); g.restore(); g.lineWidth = 3 * u; g.strokeStyle = C.c; box(0, 10); g.stroke(); break;
    case 'plate': shadow('rgba(0,0,0,.6)', 20, 0, 8); box(8 * u, 22); g.fillStyle = metal(g, x, y, x + w, y + h, C.a); g.fill(); g.shadowColor = 'transparent'; box(0, 16); g.fillStyle = C.panel; g.fill(); g.lineWidth = 2 * u; g.strokeStyle = 'rgba(60,30,0,.6)'; g.stroke(); break;
    case 'taped': shadow('rgba(0,0,0,.4)', 18, 2, 7); g.fillStyle = C.panel; g.fillRect(x, y, w, h); g.shadowColor = 'transparent'; g.fillStyle = 'rgba(222,203,140,.8)'; g.fillRect(x + w / 2 - 60 * u, y - 16 * u, 120 * u, 34 * u); break;
    case 'sheet': shadow('rgba(50,20,40,.4)', 20, 4, 9); box(0, 26); g.fillStyle = c; g.fill(); break;
    case 'hud': g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(x, y, w, h); g.strokeStyle = C.a; g.lineWidth = 3 * u; for (const [a, b, p, q] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { g.beginPath(); g.moveTo(a + p * 40 * u, b); g.lineTo(a, b); g.lineTo(a, b + q * 40 * u); g.stroke(); } break;
    case 'os': g.fillStyle = '#c6c6c6'; g.fillRect(x, y, w, h); g.lineWidth = 6 * u; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(x + 3 * u, y + h); g.lineTo(x + 3 * u, y + 3 * u); g.lineTo(x + w, y + 3 * u); g.stroke(); g.strokeStyle = '#555'; g.beginPath(); g.moveTo(x + w - 3 * u, y); g.lineTo(x + w - 3 * u, y + h - 3 * u); g.lineTo(x, y + h - 3 * u); g.stroke(); break;
    case 'puff': { box(0, 70); shadow(alpha(dark(c, 0.4), 0.45), 30, 4, 16); const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, light(c, 0.75)); gr.addColorStop(0.5, light(c, 0.25)); gr.addColorStop(1, dark(c, 0.08)); g.fillStyle = gr; g.fill(); g.shadowColor = 'transparent'; g.lineWidth = 5 * u; g.strokeStyle = alpha('#ffffff', 0.7); box(-7 * u, 64); g.stroke(); break; }
    case 'block3': { const d = 26 * u; poly(g, [[x + w, y], [x + w + d, y + d * 0.6], [x + w + d, y + h + d * 0.6], [x + w, y + h]]); g.fillStyle = dark(c, 0.32); g.fill(); poly(g, [[x, y + h], [x + d, y + h + d * 0.6], [x + w + d, y + h + d * 0.6], [x + w, y + h]]); g.fillStyle = dark(c, 0.18); g.fill(); g.fillStyle = c; g.fillRect(x, y, w, h); break; }
    case 'brick': g.fillStyle = C.ink; g.fillRect(x + 14 * u, y + 14 * u, w, h); g.fillStyle = C.panel; g.fillRect(x, y, w, h); g.lineWidth = 8 * u; g.strokeStyle = C.ink; g.strokeRect(x, y, w, h); break;
    case 'round': box(0, 60); g.fillStyle = C.panel; g.fill(); g.lineWidth = 4 * u; g.strokeStyle = C.ink; g.stroke(); break;
    default: g.globalAlpha *= op; box(); g.fillStyle = c; g.fill();
  }
  g.restore();
}
