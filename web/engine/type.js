// Lettering with effects: foil, chrome, inflated, cut paper, neon and so on. A line is drawn once and kept.
import { hash } from '../shared/data.js';

const made = new Map();
const keep = (key, f) => {
  const had = made.get(key);
  if (had) { made.delete(key); made.set(key, had); return had; }
  if (made.size > 160) made.delete(made.keys().next().value);
  const v = f();
  made.set(key, v);
  return v;
};
export const forgetType = () => made.clear();
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const rgb = (hex) => { const n = parseInt(hex.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export const mixHex = (a, b, t) => { const x = rgb(a), y = rgb(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
const light = (hex, t) => mixHex(hex, '#ffffff', t), dark = (hex, t) => mixHex(hex, '#000000', t);
const lum = (hex) => { const [r, g, b] = rgb(hex).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** How far two colours stand apart, 1–21. */
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

/** The bare letters on their own, with room round them. */
function base(text, css, size, track, color, pad) {
  const probe = canvas(1, 1).getContext('2d');
  probe.font = css;
  probe.letterSpacing = `${track}px`;
  const adv = probe.measureText(text).width, w = adv + pad * 2, h = size * 1.5 + pad * 2, y = pad + size * 1.02;
  const c = canvas(w, h), g = c.getContext('2d');
  g.font = css;
  g.letterSpacing = `${track}px`;
  g.textBaseline = 'alphabetic';
  g.fillStyle = color;
  g.fillText(text, pad, y);
  return { c, adv, pad, y };
}
const pen = (b, css, track) => { const c = canvas(b.c.width, b.c.height), g = c.getContext('2d'); g.font = css; g.letterSpacing = `${track}px`; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; g.lineCap = 'round'; return { c, g }; };
const tint = (src, fill) => { const c = canvas(src.width, src.height), g = c.getContext('2d'); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = fill; g.fillRect(0, 0, c.width, c.height); return c; };

/* ------------------------------ letters as a relief ------------------------------ */

/** How far each pixel of the letters is from their edge. */
function depth(src) {
  const { width: w, height: h } = src, a = src.getContext('2d').getImageData(0, 0, w, h).data, INF = 1e9, f = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) { const v = a[i * 4 + 3] / 255; f[i] = v > 0.5 ? INF : 0; }
  const n = Math.max(w, h), d = new Float32Array(n), q = new Float32Array(n), v = new Int32Array(n), z = new Float32Array(n + 1);
  const pass = (get, set, m) => {
    for (let i = 0; i < m; i++) q[i] = get(i);
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let i = 1; i < m; i++) {
      let s;
      do { s = (q[i] + i * i - (q[v[k]] + v[k] * v[k])) / (2 * i - 2 * v[k]); } while (s <= z[k] && --k >= 0);
      k++;
      v[k] = i;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let i = 0; i < m; i++) { while (z[k + 1] < i) k++; d[i] = (i - v[k]) ** 2 + q[v[k]]; }
    for (let i = 0; i < m; i++) set(i, Math.min(INF, d[i]));
  };
  for (let y = 0; y < h; y++) pass((x) => f[y * w + x], (x, r) => { f[y * w + x] = r; }, w);
  for (let x = 0; x < w; x++) pass((y) => f[y * w + x], (y, r) => { f[y * w + x] = r; }, h);
  for (let i = 0; i < w * h; i++) f[i] = Math.sqrt(f[i]);
  return { f, a, w, h };
}
const soften = (f, w, h, r, times = 2) => {
  let a = f;
  for (let n = 0; n < times; n++) {
    const o = new Float32Array(w * h), m = new Float32Array(w * h), k = 1 / (2 * r + 1);
    for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * w + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { m[y * w + x] = s * k; s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += m[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { o[y * w + x] = s * k; s += m[Math.min(h - 1, y + r + 1) * w + x] - m[Math.max(0, y - r) * w + x]; } }
    a = o;
  }
  return a;
};
/** Shades letters as if they stood up off the page. look(nx, ny, nz, x, y, h) → [r, g, b]. */
function relief(src, size, round, look) {
  const { f, a, w, h } = depth(src), R = Math.max(2, size * round), H = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) { const t = Math.min(1, f[i] / R); H[i] = Math.sqrt(1 - (1 - t) ** 2); }
  const s = soften(H, w, h, Math.max(1, Math.round(size * 0.012)), 2), c = canvas(w, h), g = c.getContext('2d'), out = g.createImageData(w, h), o = out.data;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, al = a[i * 4 + 3];
    if (!al) continue;
    let nx = (s[i - 1] - s[i + 1]) * R * 0.5, ny = (s[i - w] - s[i + w]) * R * 0.5, nz = 1;
    const l = Math.hypot(nx, ny, nz);
    nx /= l; ny /= l; nz /= l;
    const [r, q, b] = look(nx, ny, nz, x / w, y / h, s[i]);
    o[i * 4] = r; o[i * 4 + 1] = q; o[i * 4 + 2] = b; o[i * 4 + 3] = al;
  }
  g.putImageData(out, 0, 0);
  return c;
}
const ramp = (stops) => (v) => { const x = Math.min(0.9999, Math.max(0, v)); let i = 0; while (i < stops.length - 2 && x > stops[i + 1][0]) i++; const [a, p] = stops[i], [b, q] = stops[i + 1], t = (x - a) / (b - a); return [0, 1, 2].map((k) => p[k] + (q[k] - p[k]) * Math.min(1, Math.max(0, t))); };
const CHROME = ramp([[0, [104, 116, 150]], [0.14, [150, 166, 200]], [0.3, [226, 236, 252]], [0.42, [255, 255, 255]], [0.5, [176, 188, 214]], [0.535, [74, 80, 106]], [0.6, [128, 120, 158]], [0.74, [212, 200, 238]], [0.86, [255, 250, 255]], [1, [176, 184, 208]]]);
const GOLD = ramp([[0, [70, 44, 12]], [0.2, [146, 98, 34]], [0.38, [226, 178, 88]], [0.5, [255, 240, 190]], [0.58, [196, 142, 56]], [0.75, [120, 78, 24]], [0.9, [232, 188, 100]], [1, [255, 246, 210]]]);
const BRASS = ramp([[0, [96, 60, 22]], [0.25, [176, 122, 52]], [0.45, [238, 190, 104]], [0.54, [255, 240, 190]], [0.66, [214, 158, 74]], [0.84, [140, 92, 38]], [1, [244, 200, 120]]]);

/* ------------------------------ effects ------------------------------ */

/** Each takes the letters and returns a picture of them, the same size. o: { css, size, track, color, C, text, seed }. */
const FX = {
  foil: (b, o) => { const c = canvas(b.c.width, b.c.height), g = c.getContext('2d'), k = o.size * 0.012; g.drawImage(tint(b.c, 'rgba(0,0,0,.55)'), -k, -k * 1.4); g.drawImage(tint(b.c, 'rgba(255,240,210,.35)'), k * 0.9, k * 1.3); g.drawImage(relief(b.c, o.size, 0.05, (nx, ny, nz, x, y) => GOLD(0.5 - ny * 0.42 - nx * 0.18 + Math.sin((x * 9 + y * 3) + nx) * 0.07)), 0, 0); return c; },
  brass: (b, o) => { const c = canvas(b.c.width, b.c.height), g = c.getContext('2d'); g.filter = `blur(${o.size * 0.02}px)`; g.drawImage(tint(b.c, 'rgba(0,0,0,.6)'), o.size * 0.02, o.size * 0.045); g.filter = 'none'; g.drawImage(relief(b.c, o.size, 0.075, (nx, ny, nz, x, y) => BRASS(0.5 - ny * 0.45 - nx * 0.2 + Math.sin(x * 14 + y * 5) * 0.05)), 0, 0); return c; },
  chrome: (b, o) => { const c = canvas(b.c.width, b.c.height), g = c.getContext('2d'); g.filter = `blur(${o.size * 0.05}px)`; g.drawImage(tint(b.c, 'rgba(150,170,255,.5)'), 0, 0); g.filter = 'none'; g.drawImage(relief(b.c, o.size, 0.12, (nx, ny, nz, x, y) => { const e = CHROME(0.5 - ny * 0.48 + Math.sin(x * 7 + nx * 3) * 0.045 + (y - 0.5) * 0.12), s = Math.max(0, nx * -0.45 + ny * -0.6 + nz * 0.66) ** 22 * 160; return e.map((v) => v + s); }), 0, 0); return c; },
  inflate: (b, o) => {
    const c = canvas(b.c.width, b.c.height), g = c.getContext('2d'), [r, q, l] = rgb(o.color);
    g.filter = `blur(${o.size * 0.05}px)`;
    g.globalAlpha = 0.5;
    g.drawImage(tint(b.c, dark(o.color, 0.45)), o.size * 0.01, o.size * 0.075);
    g.globalAlpha = 1;
    g.filter = 'none';
    g.drawImage(relief(b.c, o.size, 0.16, (nx, ny, nz) => {
      const d = Math.max(0, nx * -0.42 + ny * -0.62 + nz * 0.66), s = Math.max(0, nx * -0.3 + ny * -0.55 + nz * 0.78) ** 34, rim = (1 - nz) ** 2.2 * Math.max(0, ny + 0.25);
      const k = 0.5 + d * 0.62;
      return [r, q, l].map((v, i) => Math.min(255, v * k + s * 235 + rim * (90 + [40, 10, 60][i]) + (k > 1 ? (255 - v) * (k - 1) : 0)));
    }), 0, 0);
    return c;
  },
  neu: (b, o) => { const c = canvas(b.c.width, b.c.height), g = c.getContext('2d'), k = o.size * 0.028; g.filter = `blur(${k * 0.9}px)`; g.drawImage(tint(b.c, 'rgba(255,255,255,.95)'), -k, -k); g.drawImage(tint(b.c, 'rgba(80,90,130,.34)'), k, k * 1.1); g.filter = 'none'; g.drawImage(b.c, 0, 0); return c; },
  press: (b, o) => { const c = canvas(b.c.width, b.c.height), g = c.getContext('2d'), k = Math.max(0.8, o.size * 0.02); g.drawImage(tint(b.c, 'rgba(0,0,0,.6)'), 0, -k); g.drawImage(tint(b.c, 'rgba(255,255,255,.2)'), 0, k); g.drawImage(b.c, 0, 0); return c; },
  hard: (b, o) => { const { c, g } = pen(b, o.css, o.track), k = o.size * 0.065; g.lineWidth = o.size * 0.07; g.strokeStyle = o.C.ink; g.fillStyle = o.C.ink; for (let i = k; i > 0; i -= 1) g.fillText(o.text, b.pad + i, b.y + i); g.strokeText(o.text, b.pad, b.y); g.fillStyle = o.bright; g.fillText(o.text, b.pad, b.y); return c; },
  outline: (b, o) => { const { c, g } = pen(b, o.css, o.track); g.lineWidth = Math.max(1.5, o.size * 0.03); g.strokeStyle = o.color; g.strokeText(o.text, b.pad, b.y); return c; },
  block: (b, o) => { const { c, g } = pen(b, o.css, o.track), n = Math.round(o.size * 0.2); for (let i = n; i > 0; i--) { g.fillStyle = mixHex(o.C.d, o.color, 0.25 + 0.3 * (1 - i / n)); g.fillText(o.text, b.pad + i * 0.86, b.y + i * 0.5); } for (let i = n; i > 0; i -= 1) { g.globalAlpha = 1; } g.lineWidth = Math.max(1, o.size * 0.012); g.strokeStyle = light(o.color, 0.35); g.fillStyle = o.color; g.fillText(o.text, b.pad, b.y); g.strokeText(o.text, b.pad, b.y); return c; },
  retro: (b, o) => {
    const { c, g } = pen(b, o.css, o.track), hot = o.C.a, cold = o.C.c;
    g.shadowColor = hot; g.shadowBlur = o.size * 0.22; g.fillStyle = hot; g.globalAlpha = 0.6; g.fillText(o.text, b.pad, b.y); g.globalAlpha = 1; g.shadowBlur = 0;
    g.lineWidth = o.size * 0.075; g.strokeStyle = dark(hot, 0.35); g.strokeText(o.text, b.pad, b.y);
    g.lineWidth = o.size * 0.035; g.strokeStyle = light(cold, 0.2); g.strokeText(o.text, b.pad, b.y);
    const gr = g.createLinearGradient(0, b.y - o.size * 0.78, 0, b.y + o.size * 0.06);
    for (const [s, v] of [[0, '#ffffff'], [0.3, light(cold, 0.35)], [0.5, '#3a0f6b'], [0.53, hot], [0.8, light(hot, 0.5)], [1, '#ffffff']]) gr.addColorStop(s, v);
    g.fillStyle = gr; g.fillText(o.text, b.pad, b.y);
    return c;
  },
  neon: (b, o) => { const { c, g } = pen(b, o.css, o.track); for (const [bl, a] of [[0.4, 0.9], [0.18, 0.9], [0.07, 0.8]]) { g.shadowColor = o.C.a; g.shadowBlur = o.size * bl; g.globalAlpha = a; g.fillStyle = light(o.C.a, 0.4); g.fillText(o.text, b.pad, b.y); } g.globalAlpha = 1; g.shadowColor = 'transparent'; g.fillStyle = light(o.C.paper, 0.2); g.fillText(o.text, b.pad, b.y); return c; },
  worn: (b, o) => {
    const c = canvas(b.c.width, b.c.height), g = c.getContext('2d');
    g.drawImage(b.c, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    let s = hash(o.text) || 1;
    const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < c.width * c.height * 0.004 / Math.max(1, o.size / 90); i++) { const r = o.size * (0.003 + rnd() ** 4 * 0.03); g.globalAlpha = 0.4 + rnd() * 0.6; g.beginPath(); g.ellipse(rnd() * c.width, rnd() * c.height, r, r * (0.4 + rnd()), rnd() * 3, 0, 7); g.fill(); }
    g.strokeStyle = '#000';
    for (let i = 0; i < 14; i++) { g.globalAlpha = 0.5; g.lineWidth = o.size * (0.003 + rnd() * 0.008); const x = rnd() * c.width, y = rnd() * c.height; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * o.size * 2, y + (rnd() - 0.5) * o.size * 0.5); g.stroke(); }
    return c;
  },
  /** Each letter its own piece of paper. */
  cut: (b, o) => {
    const { c, g } = pen(b, o.css, 0), set = o.accents.length ? o.accents : [o.color];
    let x = b.pad, n = 0;
    for (const ch of o.text) {
      const w = g.measureText(ch).width;
      if (ch.trim()) {
        const h = hash(`${o.text}${n}`), col = set[n % set.length];
        g.save();
        g.translate(x + w / 2, b.y - o.size * 0.34);
        g.rotate((((h % 100) / 100) - 0.5) * 0.13);
        g.shadowColor = 'rgba(40,20,30,.38)'; g.shadowBlur = o.size * 0.06; g.shadowOffsetX = o.size * 0.018; g.shadowOffsetY = o.size * 0.045;
        g.lineWidth = o.size * 0.085; g.strokeStyle = '#fffdf6'; g.strokeText(ch, -w / 2, o.size * 0.34);
        g.shadowColor = 'transparent';
        g.fillStyle = col; g.fillText(ch, -w / 2, o.size * 0.34);
        g.restore();
      }
      x += w + o.track;
      n++;
    }
    return c;
  },
  tilt: (b, o) => {
    const { c, g } = pen(b, o.css, 0);
    let x = b.pad, n = 0;
    for (const ch of o.text) { const w = g.measureText(ch).width, h = hash(`${o.text}${n}t`); g.save(); g.translate(x + w / 2, b.y - o.size * 0.3); if (h % 5 === 0) g.scale(1, 1.22); else if (h % 7 === 0) g.rotate(0.16); else if (h % 11 === 0) g.transform(1, 0, -0.35, 1, 0, 0); g.fillStyle = o.color; g.fillText(ch, -w / 2, o.size * 0.3); g.restore(); x += w + o.track; n++; }
    return c;
  },
  wave: (b, o) => {
    const flat = pen(b, o.css, o.track), g = flat.g, set = [o.C.c, o.C.b, o.C.a];
    set.forEach((col, i) => { g.lineWidth = o.size * (0.28 - i * 0.09); g.strokeStyle = col; g.strokeText(o.text, b.pad, b.y); });
    g.lineWidth = o.size * 0.05; g.strokeStyle = o.C.paper; g.strokeText(o.text, b.pad, b.y);
    g.fillStyle = o.color; g.fillText(o.text, b.pad, b.y);
    return flat.c;
  },
};
const ROOM = { wave: 0.5, retro: 0.4, neon: 0.5, inflate: 0.3, cut: 0.25, block: 0.34, hard: 0.2, chrome: 0.2, brass: 0.2, tilt: 0.3, neu: 0.2 };

/** A line of lettering at its baseline start. o: { css, size, track, align, color, fx, C, accents, t, still, seed }. Returns its width. */
export function letters(g, text, x, y, o) {
  const { size, track } = o, pad = size * (ROOM[o.fx] ?? 0.14), fx = o.fx === 'glitch' ? null : FX[o.fx];
  const key = `${o.css}|${text}|${track}|${o.color}|${o.fx}|${o.C?.ink}${o.C?.a}${o.C?.c}|${(o.accents ?? []).join()}`;
  const b = keep(`b${key}`, () => base(text, o.css, size, track, o.color, pad));
  const left = o.align === 'center' ? x - b.adv / 2 : o.align === 'right' ? x - b.adv : x;
  if (o.fx === 'glitch') return glitched(g, b, left, y, o, key), b.adv;
  const pic = fx ? keep(key, () => fx(b, o)) : b.c;
  const X = left - b.pad, Y = y - b.y;
  if (o.fx === 'wave') {
    // Columns of it rise and fall.
    const step = Math.max(2, Math.round(size * 0.03)), amp = size * 0.07, t = o.still ? 0.6 : o.t;
    for (let i = 0; i < pic.width; i += step) g.drawImage(pic, i, 0, step, pic.height, X + i, Y + Math.sin((i / size) * 1.5 + t * 2.4) * amp, step + 0.6, pic.height);
  } else g.drawImage(pic, X, Y);
  return b.adv;
}
/** Colours out of step, and slices knocked sideways now and then. */
function glitched(g, b, left, y, o, key) {
  const X = left - b.pad, Y = y - b.y, beat = o.still ? 3 : Math.floor(o.t * 9), h = hash(`${o.text ?? ''}${beat}`), loud = o.still || h % 5 < 2, k = o.size * (loud ? 0.045 : 0.018);
  const r = keep(`r${key}`, () => tint(b.c, o.C.c)), c = keep(`c${key}`, () => tint(b.c, o.C.a));
  g.save();
  g.globalCompositeOperation = lum(o.color) > 0.4 ? 'lighter' : 'multiply';
  const a = g.globalAlpha;
  g.globalAlpha = a * 0.85;
  g.drawImage(r, X - k, Y + k * 0.3);
  g.drawImage(c, X + k, Y - k * 0.3);
  g.restore();
  if (!loud) { g.drawImage(b.c, X, Y); return; }
  const n = 9, sh = b.c.height / n;
  for (let i = 0; i < n; i++) { const q = hash(`${beat}${i}`) % 9, dx = q === 0 ? o.size * 0.16 : q === 1 ? -o.size * 0.1 : 0; g.drawImage(b.c, 0, i * sh, b.c.width, sh + 0.5, X + dx, Y + i * sh, b.c.width, sh + 0.5); }
}
