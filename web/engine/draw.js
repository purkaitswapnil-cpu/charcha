// Canvas basics: brand colours and type, text that fits, pictures, and pieces set onto any light colour.
import { photo } from '../shared/data.js';
import { coverRect, viewOf } from './frame.js';

export const SERIF = '"Cormorant", Georgia, serif';
export const SANS = '"Jost", system-ui, sans-serif';
export const C = { parchment: '#f4f0e6', white: '#fffdf8', charcoal: '#302d28', forest: '#173d35', sage: '#a4a58a', sageSoft: '#e3e1d3', champagne: '#d6c9a9', cream: '#e9e0ca', muted: '#635e54' };
export const THEME = {
  parchment: { bg: C.parchment, fg: C.charcoal, soft: C.muted, accent: C.forest },
  sage: { bg: C.sageSoft, fg: C.charcoal, soft: C.muted, accent: C.forest },
  champagne: { bg: C.cream, fg: C.charcoal, soft: C.muted, accent: C.forest },
  forest: { bg: C.forest, fg: C.parchment, soft: '#b9c4b4', accent: C.champagne },
};

export async function loadFonts() {
  const faces = [
    ['Cormorant', '/fonts/cormorant-garamond-latin-wght-normal.woff2', { weight: '300 700', style: 'normal' }],
    ['Cormorant', '/fonts/cormorant-garamond-latin-ext-wght-normal.woff2', { weight: '300 700', style: 'normal', unicodeRange: 'U+20A0-20C0' }],
    ['Cormorant', '/fonts/cormorant-garamond-latin-wght-italic.woff2', { weight: '300 700', style: 'italic' }],
    ['Cormorant', '/fonts/cormorant-garamond-latin-ext-wght-italic.woff2', { weight: '300 700', style: 'italic', unicodeRange: 'U+20A0-20C0' }],
    ['Jost', '/fonts/jost-latin-wght-normal.woff2', { weight: '100 900', style: 'normal' }],
    ['Jost', '/fonts/jost-latin-ext-wght-normal.woff2', { weight: '100 900', style: 'normal', unicodeRange: 'U+20A0-20C0' }],
  ];
  await Promise.all(faces.map(async ([family, url, opt]) => {
    const f = new FontFace(family, `url(${url})`, { ...opt, unicodeRange: opt.unicodeRange ?? 'U+0000-209F, U+20C1-FFFF' });
    document.fonts.add(await f.load());
  }));
}

/* ------------------------------ pictures ------------------------------ */

const images = new Map();
export function image(src) {
  if (!images.has(src)) {
    images.set(src, new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => no(new Error(`picture missing: ${src}`));
      i.src = src;
    }));
  }
  return images.get(src);
}

const PAGE = [244, 240, 230];
const cuts = new Map();
/** A piece with its page colour divided out, cropped to the piece: multiplied onto any light colour it sits there with its own shadow. */
export function cut(p) {
  if (!cuts.has(p.slug)) {
    cuts.set(p.slug, (async () => {
      const img = await image(photo.product(p.slug));
      const b = p.bounds?.box ?? [0, 0, 1, 1];
      const pad = 0.035;
      const x0 = Math.max(0, b[0] - pad), y0 = p.bounds?.top ? 0 : Math.max(0, b[1] - pad), x1 = Math.min(1, b[2] + pad), y1 = Math.min(1, b[3] + pad * 1.6);
      const W = Math.round((x1 - x0) * img.naturalWidth), H = Math.round((y1 - y0) * img.naturalHeight);
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, x0 * img.naturalWidth, y0 * img.naturalHeight, W, H, 0, 0, W, H);
      const px = g.getImageData(0, 0, W, H);
      const a = px.data;
      const fadeTop = p.bounds?.top ? H * 0.2 : Math.min(40, H * 0.03);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          // Fade to white (nothing) at the crop's edges, and up a pendant's chain, so no cut line shows.
          const e = Math.min(1, x / 36, (W - 1 - x) / 36, (H - 1 - y) / 36, y / fadeTop);
          for (let k = 0; k < 3; k++) {
            const v = Math.min(255, (a[i + k] / PAGE[k]) * 255);
            a[i + k] = 255 - (255 - v) * e;
          }
          a[i + 3] = 255;
        }
      }
      g.putImageData(px, 0, 0);
      return { c, W, H, top: Boolean(p.bounds?.top) };
    })());
  }
  return cuts.get(p.slug);
}

const hers = new Map();
/** The model wearing a piece, whole photo (832 × 1216): earrings drawn onto her portrait, the rest as photographed. */
export function her(p) {
  if (!hers.has(p.slug)) {
    hers.set(p.slug, (async () => {
      const base = await image(p.ear ? photo.portrait : photo.worn(p.slug));
      const c = document.createElement('canvas');
      c.width = base.naturalWidth;
      c.height = base.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(base, 0, 0);
      if (p.ear) g.drawImage(await image(photo.ear(p.slug)), p.ear.x, p.ear.y);
      return { c, view: viewOf(p) };
    })());
  }
  return hers.get(p.slug);
}

const mattes = new Map();
const made = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); return c; };
/**
 * A picture with nothing behind it, ready to be laid on any ground. c: what the server made (lib/nobg.mjs): a see-through
 * photo and its shadow, or a 3D piece's three parts.
 */
export function matteOf(c) {
  const key = c.p ?? c.b;
  if (!mattes.has(key)) {
    mattes.set(key, (async () => {
      const [P, B, T, S] = await Promise.all([c.p, c.b, c.t, c.s].map((x) => (x ? image(x) : null)));
      return { matte: true, src: c.src, P, B, T, S, W: c.w, H: c.h, box: c.box, top: c.top, sheet: c.sheet, glass: new Map() };
    })().catch((e) => { mattes.delete(key); throw e; }));
  }
  return mattes.get(key);
}
/** A photo's clear parts let the ground through by k: what to multiply by. */
function through(m, k) {
  const n = Math.round(k * 20);
  if (!m.glass.has(n)) {
    const { W, H } = m;
    m.glass.set(n, made(W, H, (g) => {
      g.drawImage(m.P, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'destination-over';
      g.fillStyle = '#fff';
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = n / 20;
      g.drawImage(made(W, H, (q) => { q.fillStyle = '#fff'; q.fillRect(0, 0, W, H); q.drawImage(m.P, 0, 0); }), 0, 0);
    }));
  }
  return m.glass.get(n);
}
/** The shape of a cut-out in one colour, small enough to work with. */
function shapeOf(m) {
  if (m.shape) return m.shape;
  const k = Math.min(1, 760 / Math.max(m.W, m.H)), W = Math.max(2, Math.round(m.W * k)), H = Math.max(2, Math.round(m.H * k));
  if (m.P) return (m.shape = made(W, H, (g) => { g.drawImage(m.P, 0, 0, W, H); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); }));
  return (m.shape = made(W, H, (g) => {
    g.drawImage(m.T, 0, 0, W, H);
    const im = g.getImageData(0, 0, W, H), a = im.data, b = made(W, H, (q) => q.drawImage(m.B, 0, 0, W, H)).getContext('2d').getImageData(0, 0, W, H).data;
    for (let i = 0; i < a.length; i += 4) { const v = Math.min(255, (255 - (a[i] + a[i + 1] + a[i + 2]) / 3) * 1.6 + Math.max(b[i], b[i + 1], b[i + 2]) * 0.5); a[i] = a[i + 1] = a[i + 2] = 255; a[i + 3] = v < 24 ? 0 : v; }
    g.putImageData(im, 0, 0);
  }));
}
/** That shape in a colour, grown by `r` (part of its size), rough: torn rather than cut. */
function grown(m, color, r, rough = 0) {
  const key = `${color}${r}${rough}`;
  m.grown ??= new Map();
  if (!m.grown.has(key)) {
    const s = shapeOf(m), R = Math.max(1, Math.max(s.width, s.height) * r), pad = Math.ceil(R * 1.6) + 2;
    m.grown.set(key, { pad, c: made(s.width + pad * 2, s.height + pad * 2, (g) => {
      const n = Math.max(14, Math.round(R * 2.4));
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, q = R * (rough ? 0.7 + (((i * 7919) % 13) / 13) * rough : 1); g.drawImage(s, pad + Math.cos(a) * q, pad + Math.sin(a) * q); }
      g.drawImage(s, pad, pad);
      for (let i = 0; i < 3; i++) g.drawImage(g.canvas, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = color;
      g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    }) });
  }
  return m.grown.get(key);
}
/** What goes round a cut-out: a sticker's edge, a hard shadow, a glow. True when it stands in for the cut-out's own shadow. */
function halo(g, m, fx, s, at, full) {
  const [x, y, w, h] = at, sh = shapeOf(m), k = w / sh.width, px = Math.max((m.box[2] - m.box[0]) * w, (m.box[3] - m.box[1]) * h);
  const put = (o, dx = 0, dy = 0) => g.drawImage(o.c, x - o.pad * k + dx, y - o.pad * k + dy, o.c.width * k, o.c.height * k);
  g.save();
  g.globalAlpha = full;
  g.globalCompositeOperation = 'source-over';
  let own = true;
  switch (fx.type) {
    case 'sticker': case 'torn': { const o = grown(m, fx.color, fx.type === 'torn' ? 0.022 : 0.015, fx.type === 'torn' ? 0.75 : 0); g.shadowColor = `rgba(30,15,30,${fx.lift ? 0.42 : 0.32})`; g.shadowBlur = px * (fx.lift ? 0.05 : 0.025); g.shadowOffsetY = px * (fx.lift ? 0.026 : 0.012); g.shadowOffsetX = px * 0.008; put(o); break; }
    case 'hard': put(grown(m, fx.color, 0.004), px * 0.034, px * 0.034); break;
    case 'line': put(grown(m, fx.color, 0.0065)); own = false; break;
    case 'glow': { g.shadowColor = fx.color; g.shadowBlur = px * 0.16; g.globalAlpha = full * 0.55; put(grown(m, fx.color, 0.002)); g.globalAlpha = full * 0.8; g.shadowBlur = px * 0.05; put(grown(m, fx.color, 0.003)); break; }
    case 'ghost': { const beat = Math.floor(fx.t * 8), j = (beat * 7919) % 5 === 0 ? 2.4 : 1; g.globalCompositeOperation = fx.dark === false ? 'multiply' : 'screen'; g.globalAlpha = full * 0.8; put(grown(m, fx.c, 0.002), -px * 0.016 * j, px * 0.004); put(grown(m, fx.a, 0.002), px * 0.016 * j, -px * 0.004); break; }
    default: own = false;
  }
  // What is round a piece never shows through it: clear and tinted parts keep the colour they have on a light ground.
  if (['hard', 'line', 'glow', 'ghost'].includes(fx.type)) { g.shadowColor = 'transparent'; g.globalCompositeOperation = 'source-over'; g.globalAlpha = full; put(grown(m, '#f3eee4', 0.0005)); }
  g.restore();
  return own;
}
/**
 * Lays a cut-out in a box: the piece itself fills it, its shadow and whatever runs on (a chain) reach past it.
 * shadow: how strong its shadow is, 1 as it fell; glass: how far a photo's clear parts let the ground through.
 */
export function lay(g, m, x, y, w, h, { alpha = 1, scale = 1, rot = 0, align = 'middle', shadow = 1, glass = 0, flip = false, filter = '', shift = [0, 0], fx = null } = {}) {
  const [bx0, by0, bx1, by1] = m.box, bw = (bx1 - bx0) * m.W, bh = (by1 - by0) * m.H, s = Math.min(w / bw, h / bh) * scale;
  const dh = bh * s, cx = x + w / 2 + shift[0] * w, cy = (align === 'bottom' ? y + h - dh / 2 : align === 'top' ? y + dh / 2 : y + h / 2) + shift[1] * h;
  const at = [-((bx0 + bx1) / 2) * m.W * s, -((by0 + by1) / 2) * m.H * s, m.W * s, m.H * s];
  g.save();
  g.globalAlpha *= alpha;
  const full = g.globalAlpha;
  g.translate(cx, cy);
  g.rotate(rot);
  if (flip) g.scale(-1, 1);
  g.imageSmoothingQuality = 'high';
  g.filter = 'none';
  const put = (img, op, a = full, f = 'none') => { g.globalCompositeOperation = op; g.globalAlpha = a; g.filter = f || 'none'; g.drawImage(img, ...at); };
  const own = fx && halo(g, m, fx, s, at, full);
  if (m.S && !own) for (let k = Math.min(2, shadow); k > 0.01; k -= 1) put(m.S, 'multiply', full * Math.min(1, k));
  if (m.P && glass > 0.02) {
    put(through(m, glass), 'multiply');
    m.lit ??= made(m.W, m.H, (q) => { q.fillStyle = '#000'; q.fillRect(0, 0, m.W, m.H); q.drawImage(m.P, 0, 0); });
    put(m.lit, 'lighter', full * (1 - glass), filter);
  } else if (m.P) put(m.P, 'source-over', full, filter);
  else {
    put(m.T, 'multiply');
    put(m.B, 'lighter', full, filter);
  }
  g.restore();
  return { x: cx - (bw * s) / 2, y: cy - dh / 2, w: bw * s, h: dh };
}

const clips = new Map();
/** A real clip, ready to be drawn. */
export function clip(src) {
  if (!clips.has(src)) {
    clips.set(src, new Promise((ok, no) => {
      const v = document.createElement('video');
      v.muted = v.playsInline = v.loop = true;
      v.preload = 'auto';
      v.oncanplay = () => ok(v);
      v.onerror = () => no(new Error(`clip missing: ${src}`));
      v.src = src;
    }));
  }
  return clips.get(src);
}
/** A real photo in place of a cut-out: drawn as a photo, not set onto the ground. */
export async function realCut(src) {
  const c = await image(src);
  return { c, W: c.naturalWidth, H: c.naturalHeight, photo: true, top: false };
}

/** Draws `img` to cover a box. focus: the point to keep in view; zoom; shift in parts of the box. */
export function cover(g, img, x, y, w, h, { focus = [0.5, 0.5], zoom = 1, shift = [0, 0] } = {}) {
  const { dx, dy, dw, dh } = coverRect(img.videoWidth ?? img.naturalWidth ?? img.width, img.videoHeight ?? img.naturalHeight ?? img.height, w, h, { focus, zoom, shift });
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, x + dx, y + dy, dw, dh);
  g.restore();
  return { x: x + dx, y: y + dy, w: dw, h: dh };
}

const MELT = 0.16;
const melts = new WeakMap();
/** A photo whose open edges fade into their own average colour, so the backdrop carries on without a seam or streaks. */
function melted(img, top, bottom) {
  const key = `${top}${bottom}`;
  const had = melts.get(img) ?? {};
  melts.set(img, had);
  if (had[key]) return had[key];
  const iw = img.naturalWidth ?? img.width, ih = img.naturalHeight ?? img.height;
  const made = (w, h, f) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const q = c.getContext('2d');
    q.imageSmoothingQuality = 'high';
    f(q);
    return c;
  };
  const band = Math.round(ih * 0.05);
  const edge = (sy) => made(1, 1, (q) => q.drawImage(made(16, 4, (p) => p.drawImage(img, 0, sy, iw, band, 0, 0, 16, 4)), 0, 0, 1, 1));
  const c = made(iw, ih, (q) => {
    q.drawImage(img, 0, 0, iw, ih);
    q.globalCompositeOperation = 'destination-out';
    const fade = (from, to) => {
      const gr = q.createLinearGradient(0, from, 0, to);
      for (let i = 0; i <= 8; i++) gr.addColorStop(i / 8, `rgba(0,0,0,${(i / 8) ** 2 * (3 - i / 4)})`);
      q.fillStyle = gr;
      q.fillRect(0, Math.min(from, to), iw, Math.abs(to - from));
    };
    if (top) fade(ih * MELT, 0);
    if (bottom) fade(ih * (1 - MELT), ih);
  });
  return (had[key] = { c, above: edge(0), below: edge(ih - band) });
}
/** A studio photo set to the frame's width, its plain backdrop carried on above and below, so nothing is cropped. cy: where its middle sits. */
export function spread(g, img, w, h, { zoom = 1, cy = 0.5, focusY = 0.5 } = {}) {
  const iw = img.naturalWidth ?? img.width, ih = img.naturalHeight ?? img.height;
  const dw = w * zoom, dh = (dw * ih) / iw;
  const x = (w - dw) / 2, y = cy * h - focusY * dh;
  g.save();
  g.beginPath();
  g.rect(0, 0, w, h);
  g.clip();
  g.imageSmoothingQuality = 'high';
  const m = melted(img, y > 0, y + dh < h);
  if (y > 0) g.drawImage(m.above, x, -2, dw, y + dh * MELT + 2);
  if (y + dh < h) g.drawImage(m.below, x, y + dh * (1 - MELT), dw, h - y - dh * (1 - MELT) + 2);
  g.drawImage(m.c, x, y, dw, dh);
  g.restore();
}

/** Sets a piece inside a box. */
export function place(g, piece, x, y, w, h, o = {}) {
  if (piece.matte) return lay(g, piece, x, y, w, h, o);
  const { alpha = 1, scale = 1, rot = 0, align = 'middle' } = o;
  const s = Math.min(w / piece.W, h / piece.H) * scale;
  const dw = piece.W * s, dh = piece.H * s;
  const cy = align === 'bottom' ? y + h - dh / 2 : align === 'top' ? y + dh / 2 : y + h / 2;
  g.save();
  g.globalAlpha = alpha;
  if (piece.photo) {
    g.beginPath();
    g.roundRect(x + w / 2 - dw / 2, cy - dh / 2, dw, dh, Math.min(dw, dh) * 0.06);
    g.clip();
  } else g.globalCompositeOperation = 'multiply';
  g.translate(x + w / 2, cy);
  g.rotate(rot);
  g.imageSmoothingQuality = 'high';
  g.drawImage(piece.c, -dw / 2, -dh / 2, dw, dh);
  g.restore();
  return { x: x + w / 2 - dw / 2, y: cy - dh / 2, w: dw, h: dh };
}

/* ------------------------------ words ------------------------------ */

/** Breaks words into lines no wider than maxW, evened out so no single word is left behind. */
export function wrap(g, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(' ');
    const greedy = (limit) => {
      const ls = [];
      let l = '';
      for (const w of words) {
        const n = l ? `${l} ${w}` : w;
        if (l && g.measureText(n).width > limit) { ls.push(l); l = w; } else l = n;
      }
      if (l) ls.push(l);
      return ls;
    };
    let best = greedy(maxW);
    if (best.length > 1) {
      let lo = maxW * 0.45, hi = maxW;
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2;
        if (greedy(mid).length > best.length) lo = mid; else hi = mid;
      }
      best = greedy(hi);
    }
    out.push(...best);
  }
  return out;
}

/** The largest size at which text fits the box; returns { lines, size, lead, h }. */
export function fit(g, text, { font, size, min = 30, maxW, maxH = Infinity, maxLines = 4, lead = 1.02 }) {
  for (let s = size; ; s -= Math.max(2, s * 0.04)) {
    g.font = font(s);
    const ls = wrap(g, text, maxW);
    const wide = Math.max(...ls.map((l) => g.measureText(l).width));
    if ((ls.length <= maxLines && wide <= maxW && ls.length * s * lead <= maxH) || s <= min) return { lines: ls, size: s, lead: s * lead, h: ls.length * s * lead };
  }
}

export const serif = (weight = 600, italic = false) => (s) => `${italic ? 'italic ' : ''}${weight} ${s}px ${SERIF}`;
export const sans = (weight = 400) => (s) => `${weight} ${s}px ${SANS}`;

/** Draws fitted lines from a top edge. Returns the bottom edge. */
export function say(g, f, font, x, y, { color, align = 'left', spacing = 0, alpha = 1, reveal = 1, dy = 0 } = {}) {
  g.save();
  g.font = font(f.size);
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.letterSpacing = `${spacing}px`;
  f.lines.forEach((l, i) => {
    const p = Math.min(1, Math.max(0, reveal * f.lines.length - i));
    if (p <= 0) return;
    g.globalAlpha = alpha * p;
    g.fillText(l, x, y + f.size * 0.8 + i * f.lead + (1 - p) * 26 + dy);
  });
  g.restore();
  return y + f.h;
}

/** One line. y is the baseline. */
export function line(g, text, font, size, x, y, { color, align = 'left', spacing = 0, alpha = 1, maxW } = {}) {
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.letterSpacing = `${spacing}px`;
  let s = size;
  g.font = font(s);
  while (maxW && s > 14 && g.measureText(text).width > maxW) g.font = font((s -= 1));
  g.fillText(text, x + (align === 'center' ? spacing / 2 : 0), y);
  const w = g.measureText(text).width;
  g.restore();
  return w;
}

export function round(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

/* ------------------------------ motion ------------------------------ */

export const clamp = (x) => Math.min(1, Math.max(0, x));
export const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);
export const inOut = (x) => { const t = clamp(x); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const lerp = (a, b, t) => a + (b - a) * t;

const tones = new Map();
/** Is this part of a picture dark? box in 0–1. */
export function dark(img, key, [x, y, w, h]) {
  const k = `${key}|${x}|${y}`;
  if (!tones.has(k)) {
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const g = c.getContext('2d', { willReadFrequently: true });
    const iw = img.naturalWidth ?? img.width, ih = img.naturalHeight ?? img.height;
    g.drawImage(img, x * iw, y * ih, w * iw, h * ih, 0, 0, 16, 16);
    const a = g.getImageData(0, 0, 16, 16).data;
    let sum = 0;
    for (let i = 0; i < a.length; i += 4) sum += 0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2];
    tones.set(k, sum / 256 < 135);
  }
  return tones.get(k);
}
