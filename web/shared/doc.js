// A post as data: pictures (scenes) made of layers. Formats make a document; from then on every part of it can be
// changed. Pieces are referred to by slot, so a different piece in a slot changes its pictures, its 3D move, its name
// and its price everywhere. Works in the browser and in Node.
import { hasPrice, inr, photo } from './data.js';
import { dayMonthLong } from './dates.js';
import { FXS, PIECE_FX, style as design } from './styles.js';

/** Room to leave clear of Instagram's own buttons, at 1080 wide. */
export const SAFE = {
  post: { t: 92, b: 92, x: 84 }, story: { t: 250, b: 290, x: 90 }, reel: { t: 270, b: 430, x: 90 },
  'ad-square': { t: 78, b: 78, x: 76 }, 'ad-feed': { t: 92, b: 92, x: 84 }, 'ad-tall': { t: 280, b: 420, x: 90 },
};
/** The brand's colours by name. A colour anywhere is one of these names, or its own #rrggbb. */
export const PALETTE = {
  parchment: '#f4f0e6', white: '#fffdf8', sage: '#e3e1d3', champagne: '#e9e0ca', blush: '#ead6d0', gold: '#d6c9a9',
  forest: '#173d35', ink: '#302d28', muted: '#635e54', mist: '#b9c4b4',
};
export const FONTS = { head: 'Cormorant', body: 'Jost' };
export const MOVES = ['sweep', 'spin', 'sway', 'low', 'macro', 'lay', 'drift', 'near', 'turn', 'still'];
export const MOVES2 = ['drift', 'zoom', 'out', 'pan', 'swing', 'still'];
export const LOOKS = ['3d', 'cut', 'detail', 'styled', 'her', 'real', 'file'];
export const INS = ['none', 'fade', 'rise', 'lines', 'type', 'pop', 'left', 'right', 'drop', 'guess'];
export const TRANS = ['slide', 'cut', 'fade', 'left', 'zoom'];
export const TYPES = ['text', 'piece', 'group', 'box', 'card', 'photo', 'shape', 'list', 'chat', 'arrow'];

/** Words and fine colours that read on a ground. */
const INKS = {
  parchment: { fg: 'ink', soft: 'muted', accent: 'forest' }, sage: { fg: 'ink', soft: 'muted', accent: 'forest' }, champagne: { fg: 'ink', soft: 'muted', accent: 'forest' },
  blush: { fg: 'ink', soft: 'muted', accent: 'forest' }, white: { fg: 'ink', soft: 'muted', accent: 'forest' }, forest: { fg: 'parchment', soft: 'mist', accent: 'gold' },
};
const inks = (t) => INKS[t] ?? INKS.parchment;

/* ------------------------------ words that follow the piece ------------------------------ */

const meaning = (p) => (p.facts?.meaning && !/paint/i.test(p.facts.meaning) ? p.facts.meaning : p.description?.[0]?.split(/(?<=\.)\s/)[0] ?? '');
const FIELD = {
  name: (p) => p.name, price: (p) => inr(p.price), line: (p) => p.gift ?? p.short, short: (p) => p.short, meaning,
  more: (p) => p.description?.[0]?.split(/(?<=\.)\s/).slice(1).find((x) => x.length < 95) ?? p.short, with: (p) => `With ${p.facts?.outfits?.[0] ?? 'anything'}`,
};
export const TOKENS = Object.keys(FIELD);
const TOKEN = /\{(\d+)\.(name|price|line|short|meaning|more|with)\}|\{(sum|count)\}/g;
/** A layer's words with its pieces filled in. */
export function say(text, doc, d, layer = {}) {
  return String(text ?? '').replace(TOKEN, (_, i, key, all) => {
    const slots = (layer.slots ?? doc.slots.map((__, n) => n)).map((n) => d.piece(doc.slots[n])).filter(Boolean);
    if (all === 'sum') return slots.every(hasPrice) ? inr(slots.reduce((n, p) => n + p.price, 0)) : '';
    if (all === 'count') return String(slots.length);
    const p = d.piece(doc.slots[i]);
    return p ? FIELD[key](p) : '';
  });
}
/** Turns a piece's own words into tokens, so they follow a swap. */
export function bind(text, slots, d) {
  let t = String(text ?? '');
  slots.forEach((slug, i) => {
    const p = d.piece(slug);
    if (!p) return;
    for (const k of ['line', 'short', 'meaning', 'more', 'with']) { const v = FIELD[k](p); if (v && v.length > 5 && t === v) t = `{${i}.${k}}`; }
    t = t.split(p.name).join(`{${i}.name}`);
    if (hasPrice(p)) t = t.split(inr(p.price)).join(`{${i}.price}`);
  });
  return t;
}
/** Does this piece's own name (its first word) still stand in words that are not a token? */
export const names = (text, p) => Boolean(p && new RegExp(`(^|[^\\p{L}])${p.name.split(' ')[0]}([^\\p{L}]|$)`, 'iu').test(String(text ?? '').replace(TOKEN, '')));

/* ------------------------------ from a format to layers ------------------------------ */

const px = Math.round;
/** All a layout needs to know about the picture it is for. */
function frameOf(kind, size, first) {
  const S = SAFE[kind] ?? SAFE.post;
  return { kind, H: size[1], S, x: S.x, W: 1080 - S.x * 2, base: size[1] - S.b, tall: size[1] / 1080 > 1.5, first, reel: kind === 'reel' };
}
const text = (id, t, o) => ({ id, type: 'text', text: t, font: 'head', weight: 600, size: 60, min: 30, color: 'ink', align: 'left', lead: 1, lines: 3, in: { type: 'lines', at: 0.1 }, ...o });
const body = (id, t, o) => text(id, t, { font: 'body', weight: 400, in: { type: 'fade', at: 0.22 }, ...o });
const logo = (c, color = 'forest') => text('logo', 'WINNIEE', { size: 34, min: 34, track: 11, color, lines: 1, box: [c.x, px(c.S.t - 3), 400, 34], in: { type: 'none' } });
const rect = (id, box, fill, o = {}) => ({ id, type: 'shape', shape: 'rect', fill, box, ...o });
const arrow = (c, color) => ({ id: 'arrow', type: 'arrow', color, box: [1080 - c.x - 74, px(c.H - c.S.b - 20), 74, 32] });
const still = { type: 'none' };
/** Name, line and price, standing on the bottom edge. */
function nameStack(c, i, { sub, price = true, size = 96, text: name, th, gap = 0, line = true }) {
  const out = [];
  let under = { bottom: c.base + gap };
  if (price) { out.push(body('price', `{${i}.price}`, { weight: 500, size: 54, lines: 1, lead: 1, color: th.accent, box: [c.x, 0, c.W, 54], flow: under, in: { type: 'fade', at: 0.34 } })); under = { bottom: { of: 'price', gap: 20 } }; }
  if (sub && line) { out.push(body('sub', sub, { size: 43, lines: 2, lead: 1.28, color: th.soft, box: [c.x, 0, c.W, 60], flow: under })); under = { bottom: { of: 'sub', gap: 18 } }; }
  out.push(text('name', name, { size, min: 52, lines: 2, color: th.fg, track: -1, box: [c.x, 0, c.W, size], flow: under }));
  return out.reverse();
}
const MOVE_FOR = (p, i) => (p?.bounds?.top ? ['sweep', 'sway', 'macro'] : /bangle|cuff/.test(p?.slug ?? '') ? ['low', 'spin', 'sweep'] : p?.category === 'earrings' ? ['sway', 'sweep', 'macro'] : ['spin', 'sweep', 'low'])[i % 3];
/** Where one, two or three cut-outs go inside a space. */
const SPOTS = { 1: [[0.12, 0, 0.76, 1]], 2: [[0, 0, 0.52, 0.8], [0.46, 0.2, 0.54, 0.8]], 3: [[0, 0.02, 0.5, 0.58], [0.48, 0.1, 0.52, 0.52], [0.17, 0.46, 0.62, 0.54]] };

const L = {};

L.title = (s, c, k) => {
  const ground = s.theme === 'forest' ? 'parchment' : s.theme, th = inks(ground), n = Math.min(3, s.pieces.length);
  const head = (o) => text('title', k.t(s.text), { size: c.tall ? 156 : 148, min: 48, lead: 0.98, track: -1.8, color: th.fg, box: [c.x, 0, c.W, 160], maxH: px(c.H * (c.reel ? 0.26 : 0.34)), in: c.first ? still : { type: 'lines', at: 0.05 }, ...o });
  if (c.reel) {
    const below = s.pieces.some((x) => k.d.piece(x)?.bounds?.top);
    const grounds = ['champagne', 'parchment', 'blush', 'sage'];
    const subL = s.sub ? body('sub', k.t(s.sub), { size: 44, lines: 2, lead: 1.25, color: 'muted', box: [c.x, 0, c.W, 56], flow: below ? { bottom: c.base } : { top: { of: 'title', gap: 22 } }, in: c.first ? still : { type: 'fade', at: 0.2 } }) : null;
    const title = head({ color: 'ink', flow: below ? { bottom: subL ? { of: 'sub', gap: 22 } : c.base } : { top: c.S.t + (c.first ? 92 : 20) } });
    const keep = below ? { top: px(c.S.t * 0.6), bottom: { of: 'title', gap: 60 } } : { top: { of: subL ? 'sub' : 'title', gap: 60 }, bottom: px(c.H - c.S.b * 0.8) };
    return {
      bg: { type: 'color', color: grounds[0] },
      layers: [
        ...s.pieces.slice(0, n).flatMap((x, i) => {
          const span = [i / n, (i + 1) / n];
          return [...(i ? [rect(`ground${i + 1}`, [0, 0, 1080, c.H], grounds[i % 4], { span })] : []), { id: `piece${i + 1}`, type: 'piece', slot: k.i(x), look: '3d', auto: true, move: i ? MOVE_FOR(k.d.piece(x), 0) : 'macro', span, full: below ? 'above' : 'below', punch: i > 0, box: [px(c.x * 0.4), 0, px(1080 - c.x * 0.8), 600], flow: keep }];
        }),
        title, ...(subL ? [subL] : []), ...(c.first ? [logo(c)] : []),
      ],
    };
  }
  const last = s.sub ? 'sub' : 'title';
  const bottom = c.H - (s.sticker ? c.S.b + 40 : c.tall ? c.S.b - 130 : 40);
  return {
    bg: { type: 'color', color: ground },
    layers: [
      ...(c.first ? [logo(c, th.accent)] : []),
      ...s.pieces.slice(0, n).map((x, i) => ({ id: `piece${i + 1}`, type: 'piece', slot: k.i(x), look: 'cut', move: 'drift', box: [px(c.x * 0.5), 0, 1080 - c.x, 600], flow: { top: { of: last, gap: 34 }, bottom, frac: SPOTS[n][i] }, in: { type: 'rise', at: 0.1 + i * 0.12 } })),
      head({ flow: { top: c.S.t + (c.first ? 92 : 20) } }),
      ...(s.sub ? [body('sub', k.t(s.sub), { size: 42, lines: 2, lead: 1.25, color: th.soft, box: [c.x, 0, c.W, 54], flow: { top: { of: 'title', gap: 22 } } })] : []),
      ...(s.swipe ? [arrow(c, th.accent)] : []),
    ],
  };
};

L.piece = (s, c, k) => {
  const ground = s.theme === 'forest' ? 'parchment' : s.theme, th = inks(ground), i = k.i(s.slug), p = k.d.piece(s.slug);
  const stack = nameStack(c, i, { text: k.t(s.text), sub: s.sub && k.t(s.sub), price: Boolean(s.price), size: c.reel ? 96 : c.tall ? 92 : 84, th });
  const top = c.reel ? px(c.S.t * 0.62) : px(c.S.t * (c.tall ? 0.7 : 1));
  const pad = c.reel ? 0.5 : 0.55;
  return {
    bg: { type: 'color', color: ground },
    layers: [
      { id: 'piece1', type: 'piece', slot: i, look: c.reel ? '3d' : 'cut', move: c.reel ? MOVE_FOR(p, s.i ?? 0) : 'zoom', full: 'above', punch: c.reel, box: [px(c.x * pad), top, px(1080 - c.x * pad * 2), 600], flow: { top, bottom: { of: 'name', gap: c.reel ? 60 : 46 } }, in: c.reel ? still : { type: 'rise', at: 0.02 } },
      ...(s.n ? [text('number', String(s.n), { weight: 500, italic: true, size: c.reel ? 118 : 104, lines: 1, color: th.accent, box: [c.x, px(c.S.t - 12), 160, 118], in: { type: 'fade', at: 0.02 } })] : []),
      ...(s.letter ? [text('letter', s.letter, { size: c.reel ? 160 : 150, lines: 1, color: th.accent, box: [c.x, px(c.S.t - 20), 200, 160], in: { type: 'fade', at: 0.02 } })] : []),
      ...stack,
    ],
  };
};

/** A headline over one piece, seen close. */
function closeUp(s, c, k, { look, move }) {
  const i = k.i(s.slug), p = k.d.piece(s.slug), below = Boolean(p?.bounds?.top) && look === '3d';
  const ground = s.theme && s.theme !== 'forest' ? s.theme : 'champagne', th = inks(ground);
  const subL = s.sub ? body('sub', k.t(s.sub), { weight: 500, size: c.reel ? 46 : 44, lines: 2, lead: 1.2, color: th.fg, box: [c.x, 0, c.W, 56], flow: { bottom: c.base } }) : null;
  const bottom = s.sticker ? c.base - 60 : subL ? { of: 'sub', gap: 34 } : c.reel ? px(c.H - c.S.b * 0.8) : c.tall ? c.base : px(c.H - 40);
  const title = s.text ? text('title', k.t(s.text), { size: c.reel ? 136 : 124, min: 48, lead: 0.98, track: -1.5, color: th.fg, box: [c.x, 0, c.W - (s.swipe && below ? 100 : 0), 140], maxH: px(c.H * 0.23), flow: below ? { bottom: subL ? { of: 'sub', gap: 24 } : c.base } : { top: c.S.t + (c.first ? 88 : 10) }, in: c.first ? still : { type: 'lines', at: 0.05 } }) : null;
  const flow = !title ? { top: px(c.S.t * 0.55), bottom } : below ? { top: px(c.S.t * 0.5), bottom: { of: 'title', gap: 64 } } : { top: { of: 'title', gap: 60 }, bottom };
  return {
    bg: { type: 'color', color: ground },
    layers: [
      { id: 'piece1', type: 'piece', slot: i, look, auto: true, move, full: below ? 'above' : 'below', box: [px(c.x * 0.4), 0, px(1080 - c.x * 0.8), 700], flow },
      ...(title ? [title] : []), ...(subL ? [subL] : []), ...(c.first ? [logo(c, th.accent)] : []), ...(s.swipe ? [arrow(c, th.accent)] : []),
    ],
  };
}
L.turn = (s, c, k) => (s.text ? closeUp(s, c, k, { look: '3d', move: s.cam ?? 'macro' }) : L.piece({ ...s, text: s.sub, sub: undefined, theme: s.theme ?? 'parchment' }, c, k));
L.photo = (s, c, k) => {
  // A studio photo with nothing behind it is a piece on this picture's own ground.
  if (s.src && /-cut(-real)?\.jpg$/.test(s.src)) {
    const out = closeUp(s, c, k, { look: 'file', move: 'zoom' });
    out.layers[0] = { ...out.layers[0], src: s.src, auto: undefined };
    return out;
  }
  if (s.src) {
    return {
      bg: { type: 'image', src: s.src, shade: s.text ? 0.25 : 0 },
      layers: [
        ...(c.first ? [logo(c, 'parchment')] : []),
        ...(s.text ? [text('title', k.t(s.text), { size: 124, lead: 0.98, color: 'parchment', box: [c.x, 0, c.W, 140], maxH: px(c.H * 0.23), flow: { top: c.S.t + (c.first ? 88 : 10) }, in: still })] : []),
        ...(s.sub ? [body('sub', k.t(s.sub), { weight: 500, size: 44, lines: 2, color: 'parchment', box: [c.x, 0, c.W, 56], flow: { bottom: c.base } })] : []),
        ...(s.swipe ? [arrow(c, 'parchment')] : []),
      ],
      extra: [k.i(s.slug)],
    };
  }
  if (s.photo === 'styled') {
    return { bg: { type: 'color', color: 'parchment' }, layers: [{ id: 'piece1', type: 'piece', slot: k.i(s.slug), look: 'styled', ground: 'keep', move: 'zoom', box: [0, 0, 1080, c.H] }, ...(s.swipe ? [arrow(c, 'parchment')] : [])] };
  }
  if (!s.text && c.reel) return L.piece({ ...s, text: s.sub, sub: undefined, theme: 'parchment', i: 1 }, c, k);
  return closeUp(s, c, k, { look: '3d', move: 'macro' });
};

L.her = (s, c, k) => {
  const i = k.i(s.slug);
  const subL = s.sub ? body('sub', k.t(s.sub), { weight: 500, size: 44, lines: 1, color: 'gold', box: [c.x, 0, c.W, 50], flow: { bottom: c.base + 2 }, in: still }) : null;
  return {
    bg: { type: 'color', color: 'forest' },
    layers: [
      { id: 'piece1', type: 'piece', slot: i, look: 'her', move: s.zoom ? 'in' : 'drift', box: [0, 0, 1080, c.H], flow: { top: 0, bottom: { of: s.text ? 'title' : subL ? 'sub' : 'none', gap: 54 } }, scene: true },
      ...(s.text ? [text('title', k.t(s.text), { size: 112, min: 54, lead: 1, track: -1, color: 'parchment', box: [c.x, 0, c.W - (s.swipe ? 60 : 0), 120], maxH: px(c.H * 0.2), flow: { bottom: subL ? { of: 'sub', gap: 24 } : c.base }, in: c.first ? still : { type: 'lines', at: 0.1 } })] : []),
      ...(subL ? [subL] : []), ...(c.first ? [logo(c, 'parchment')] : []), ...(s.swipe ? [arrow(c, 'parchment')] : []),
    ],
  };
};

L.versus = (s, c, k) => {
  const ia = k.i(s.a), ib = k.i(s.b);
  const head = text('title', k.t(s.text), { size: c.tall ? 120 : 104, lines: 2, lead: 0.98, maxH: 250, box: [c.x, 0, c.W, 120], flow: { top: c.S.t + (c.first ? 78 : 0) }, in: c.first ? still : { type: 'lines', at: 0.05 } });
  const end = s.sticker ? c.H - c.S.b - 150 : c.reel ? c.H - c.S.b + 90 : c.tall ? c.H - c.S.b + 60 : c.H;
  const region = (frac) => ({ top: { of: 'title', gap: 44 }, bottom: end, left: 0, right: 1080, frac });
  const half = (n, i) => {
    const A = n ? 'B' : 'A', fill = n ? 'champagne' : 'sage';
    const f = c.tall ? [0, n * 0.5, 1, 0.5] : [n * 0.5, 0, 0.5, 1];
    const sub = (x, y, w, h) => region([f[0] + x * f[2], f[1] + y * f[3], w * f[2], h * f[3]]);
    const look = c.reel ? '3d' : 'cut', move = c.reel ? MOVE_FOR(k.d.piece(n ? s.b : s.a), 0) : 'pulse';
    return c.tall ? [
      rect(`ground${A}`, [0, 0, 1080, 400], fill, { flow: sub(0, 0, 1, 1) }),
      { id: `piece${A}`, type: 'piece', slot: i, look, move, full: 'right', punch: c.reel, box: [0, 0, 1080, 400], flow: sub(c.reel ? 0.4 : 0.435, 0.05, c.reel ? 0.57 : 0.53, 0.9) },
      text(`letter${A}`, A, { size: c.reel ? 160 : 150, lines: 1, color: 'forest', box: [c.x, 0, 200, 160], flow: { ...sub(0, 0.04, 1, 0.4), pin: 'top' }, in: still }),
      body(`name${A}`, `{${i}.name}`, { weight: 500, size: 40, lines: 3, lead: 1.2, box: [c.x, 0, 330, 120], flow: { ...sub(0, 0.3, 1, 0.49), pin: 'bottom' }, in: still }),
      body(`price${A}`, `{${i}.price}`, { size: 42, lines: 1, color: 'forest', box: [c.x, 0, 330, 50], flow: { ...sub(0, 0.8, 1, 0.13), pin: 'bottom' }, in: still }),
    ] : [
      rect(`ground${A}`, [0, 0, 540, 800], fill, { flow: sub(0, 0, 1, 1) }),
      { id: `piece${A}`, type: 'piece', slot: i, look, move, box: [n * 540, 0, 540, 600], flow: sub(0.02, 0.13, 0.96, 0.68) },
      text(`letter${A}`, A, { size: 140, lines: 1, color: 'forest', box: [n * 540 + 50, 0, 160, 140], flow: { ...sub(0, 0.02, 1, 0.3), pin: 'top' }, in: still }),
      body(`name${A}`, `{${i}.name}`, { weight: 500, size: 37, min: 24, lines: 1, box: [n * 540 + 50, 0, 450, 44], flow: { ...sub(0, 0.5, 1, 0.415), pin: 'bottom' }, in: still }),
      body(`price${A}`, `{${i}.price}`, { size: 38, lines: 1, color: 'forest', box: [n * 540 + 50, 0, 450, 44], flow: { ...sub(0, 0.5, 1, 0.47), pin: 'bottom' }, in: still }),
    ];
  };
  return { bg: { type: 'color', color: 'parchment' }, layers: [...half(0, ia), ...half(1, ib), head, ...(c.first ? [logo(c)] : [])] };
};

L.grid = (s, c, k) => {
  const ground = c.reel ? 'white' : s.theme === 'forest' ? 'parchment' : s.theme, th = inks(ground);
  const n = Math.min(4, s.pieces.length), cols = n === 4 ? 2 : 1, rows = Math.ceil(n / cols);
  const head = text('title', k.t(s.text), { size: c.tall ? 140 : 120, lines: 2, lead: 0.98, maxH: px(c.H * 0.2), color: th.fg, box: [c.x, 0, c.W, 140], flow: { top: c.S.t + (c.first ? 82 : 0) }, in: c.first ? still : { type: 'lines', at: 0.05 } });
  const subL = s.sub ? body('sub', k.t(s.sub), { size: 40, lines: 1, color: th.soft, box: [c.x, 0, c.W, 48], flow: { top: { of: 'title', gap: 12 } } }) : null;
  const bottom = c.reel ? c.H - c.S.b + 70 : c.H - (s.sticker ? c.S.b + 120 : c.tall ? c.S.b - 60 : 64);
  const mx = c.reel ? px(c.x * 0.6) : px(c.x * 0.7), W = 1080 - mx * 2, gap = c.reel ? 22 : 26;
  const gx = gap / W, gy = 0.025, cw = (1 - gx * (cols - 1)) / cols, ch = (1 - gy * (rows - 1)) / rows;
  const tiles = s.pieces.slice(0, n).flatMap((x, j) => {
    const i = k.i(x), f = [(j % cols) * (cw + gx), Math.floor(j / cols) * (ch + gy), cw, ch];
    const sub = (a, b, w, h) => ({ top: { of: subL ? 'sub' : 'title', gap: 42 }, bottom, left: mx, right: 1080 - mx, frac: [f[0] + a * f[2], f[1] + b * f[3], w * f[2], h * f[3]] });
    const at = { type: 'pop', at: c.first && c.reel ? -0.3 + j * 0.16 : 0.1 + j * 0.12 };
    const fill = c.reel ? ['parchment', 'sage', 'champagne', 'blush'][j % 4] : 'white';
    const look = c.reel ? '3d' : 'cut', move = c.reel ? MOVE_FOR(k.d.piece(x), 0) : 'still';
    const tx = mx + f[0] * W;
    return [
      { id: `tile${j + 1}`, type: 'shape', shape: 'rect', radius: 24, fill, op: c.reel ? 1 : 0.55, box: [mx, 0, 400, 300], flow: sub(0, 0, 1, 1), in: at },
      { id: `piece${j + 1}`, type: 'piece', slot: i, look, move, full: 'tile', tile: `tile${j + 1}`, box: [mx, 0, 400, 300], flow: cols === 2 ? sub(0.05, 0.05, 0.9, c.reel ? 0.66 : 0.64) : sub(0.03, 0.06, 0.44, 0.88), in: at },
      ...(cols === 2 ? [
        body(`name${j + 1}`, `{${i}.name}`, { weight: 500, size: 34, min: 20, lines: 1, color: th.fg, box: [px(tx + 26), 0, px(cw * W - 52), 40], flow: { ...sub(0, 0.5, 1, 0.365), pin: 'bottom' }, in: at }),
        body(`price${j + 1}`, `{${i}.price}`, { size: 37, lines: 1, color: th.accent, box: [px(tx + 26), 0, px(cw * W - 52), 44], flow: { ...sub(0, 0.5, 1, 0.45), pin: 'bottom' }, in: at }),
      ] : [
        text(`name${j + 1}`, `{${i}.name}`, { size: 56, min: 34, lines: 2, lead: 1.02, color: th.fg, box: [px(tx + W * 0.49), 0, px(W * 0.48), 116], flow: { ...sub(0, 0.12, 1, 0.5), pin: 'bottom' }, in: at }),
        body(`price${j + 1}`, `{${i}.price}`, { weight: 500, size: 42, lines: 1, color: th.accent, box: [px(tx + W * 0.49), 0, px(W * 0.48), 50], flow: { ...sub(0, 0.66, 1, 0.3), pin: 'top' }, in: at }),
      ]),
    ];
  });
  return { bg: { type: 'color', color: ground }, layers: [...tiles, head, ...(subL ? [subL] : []), ...(c.first ? [logo(c, th.accent)] : []), ...(s.swipe ? [arrow(c, th.accent)] : [])] };
};

L.look = (s, c, k) => {
  const ground = s.theme === 'forest' ? 'parchment' : s.theme, th = inks(ground), idx = s.pieces.map((x) => k.i(x));
  if (c.reel) {
    const subL = s.sub ? body('sub', k.t(s.sub), { weight: 500, size: 48, lines: 1, color: 'forest', slots: idx, box: [c.x, 0, c.W, 54], flow: { bottom: c.base + 4 }, in: { type: 'fade', at: 0.4 + s.pieces.length * 0.6 } }) : null;
    return {
      bg: { type: 'color', color: ground },
      layers: [
        { id: 'group', type: 'group', slots: idx, look: '3d', first: c.first, gap: 0.6, box: [px(c.x * 0.4), px(c.S.t * 0.7), px(1080 - c.x * 0.8), 900], flow: { top: px(c.S.t * 0.7), bottom: { of: 'title', gap: 70 } } },
        text('title', k.t(s.text), { size: 132, lines: 2, lead: 0.98, maxH: px(c.H * 0.18), box: [c.x, 0, c.W, 140], flow: { bottom: subL ? { of: 'sub', gap: 24 } : c.base }, in: c.first ? still : { type: 'lines', at: 0.05 } }),
        ...(subL ? [subL] : []), ...(c.first ? [logo(c)] : []),
      ],
    };
  }
  const n = s.pieces.length;
  const spots = n >= 4 ? [[0, 0, 0.5, 0.48], [0.5, 0.02, 0.5, 0.52], [0, 0.5, 0.52, 0.46], [0.48, 0.56, 0.52, 0.42]] : [[0, 0, 0.52, 0.5], [0.48, 0.04, 0.52, 0.5], [0.14, 0.52, 0.72, 0.48]];
  const bottom = c.H - (c.tall ? c.S.b : 92);
  return {
    bg: { type: 'color', color: ground },
    layers: [
      ...(c.first ? [logo(c, th.accent)] : []),
      ...s.pieces.slice(0, 4).map((x, j) => ({ id: `piece${j + 1}`, type: 'piece', slot: k.i(x), look: 'cut', move: 'drift', box: [px(c.x * 0.5), 0, 1080 - c.x, 800], flow: { top: { of: 'title', gap: 24 }, bottom: bottom - 100, frac: spots[j] }, in: { type: 'rise', at: 0.1 + j * 0.12 } })),
      text('title', k.t(s.text), { size: 128, lines: 2, lead: 0.98, maxH: px(c.H * 0.2), color: th.fg, box: [c.x, 0, c.W, 130], flow: { top: c.S.t + (c.first ? 82 : 0) }, in: still }),
      ...(s.sub ? [body('sub', k.t(s.sub), { weight: 500, size: 46, lines: 1, color: th.accent, slots: idx, box: [c.x, 0, c.W - 120, 52], flow: { bottom: bottom + 2 } })] : []),
      ...(s.swipe ? [arrow(c, th.accent)] : []),
    ],
  };
};

L.box = (s, c, k) => {
  const ground = s.theme === 'forest' ? 'parchment' : s.theme ?? 'champagne', i = k.i(s.slug);
  if (c.reel) {
    return {
      bg: { type: 'color', color: ground },
      layers: [
        { id: 'box', type: 'box', slot: i, open: true, box: [px(c.x * 0.4), px(c.S.t * 0.75), px(1080 - c.x * 0.8), 800], flow: { top: px(c.S.t * 0.75), bottom: { of: 'title', gap: 90 } } },
        text('title', k.t(s.text), { size: 98, min: 50, lines: 2, box: [c.x, 0, c.W, 100], flow: { bottom: c.base }, in: { type: 'lines', at: 0.1 } }),
      ],
    };
  }
  return {
    bg: { type: 'color', color: ground },
    layers: [
      { id: 'box', type: 'box', slot: i, open: true, box: [60, 0, 960, 900], flow: { top: { of: 'title', gap: 50 }, bottom: c.H - (c.tall ? c.S.b : 60) } },
      text('title', k.t(s.text), { size: 92, min: 50, lines: 2, align: 'center', box: [c.x, 0, c.W, 100], flow: { top: c.tall ? c.S.t + 60 : c.S.t }, in: { type: 'lines', at: 0.1 } }),
    ],
  };
};

L.note = (s, c, k) => {
  const ground = s.theme ?? 'sage', th = inks(ground), i = s.slug ? k.i(s.slug) : null;
  const head = s.sub ? text('title', k.t(s.sub), { size: c.reel ? 74 : 70, min: 34, lines: 1, color: th.fg, box: [c.x, 0, c.W, 74], flow: { top: c.S.t + 56 }, in: still }) : null;
  const top = c.S.t + (head ? 150 : 70);
  return {
    bg: { type: 'color', color: ground },
    layers: [
      ...(c.first ? [logo(c, th.accent)] : []),
      { id: 'card', type: 'card', look: c.reel ? '3d' : '2d', text: k.t(s.text), font: 'head', color: 'forest', paper: 'white', edge: 'gold', size: 168, ...(i === null ? {} : { slot: i }), write: Boolean(s.write), box: i === null && !c.reel ? [72, px(c.H / 2 - 320), 936, 640] : [px(c.x * 0.5), top, px(1080 - c.x), px((c.reel ? c.H - c.S.b * 0.75 : c.H - (c.tall ? c.S.b - 130 : 30)) - top)] },
      ...(head ? [head] : []),
    ],
  };
};

L.guess = (s, c, k) => {
  const ground = s.theme ?? 'sage', th = inks(ground), i = k.i(s.slug), p = k.d.piece(s.slug);
  return {
    bg: { type: 'color', color: ground },
    layers: [
      { id: 'piece1', type: 'piece', slot: i, look: c.reel ? '3d' : 'cut', move: c.reel ? MOVE_FOR(p, 0) : 'zoom', full: 'above', punch: c.reel, box: [px(c.x * 0.5), px(c.S.t * 0.62), px(1080 - c.x), 700], flow: { top: px(c.S.t * 0.62), bottom: { of: 'price', gap: 30 } } },
      text('price', `{${i}.price}`, { size: 220, lines: 1, min: 90, color: th.accent, box: [c.x, 0, c.W, 220], flow: { bottom: { of: 'name', gap: -6 } }, in: { type: 'guess', at: 0.42 } }),
      text('name', k.t(s.text), { size: 84, min: 50, lines: 2, color: th.fg, box: [c.x, 0, c.W, 84], flow: { bottom: c.base }, in: still }),
    ],
  };
};

L.list = (s, c, k) => {
  const rowsH = 132 * s.items.length, th = INKS.forest;
  return {
    bg: { type: 'color', color: 'forest' },
    layers: [
      ...(c.first ? [logo(c, th.accent)] : []),
      text('title', k.t(s.text), { size: 132, maxH: px(c.H * 0.3), color: th.fg, box: [c.x, 0, c.W, 140], flow: c.tall ? { top: Math.max(c.S.t + 100, px((c.H - rowsH - 330) / 2 - 60)) } : { bottom: { of: 'rows', gap: 70 } }, in: c.first ? still : { type: 'lines', at: 0.05 } }),
      { id: 'rows', type: 'list', items: s.items.map((x) => k.t(x)), font: 'body', weight: 400, size: 48, row: 132, color: th.fg, rule: th.accent, box: [c.x, 0, c.W, rowsH], flow: c.tall ? { top: { of: 'title', gap: 70 } } : { bottom: c.base }, in: { type: 'fade', at: 0.25 } },
    ],
  };
};

L.date = (s, c, k) => {
  const ground = s.theme ?? 'sage', th = inks(ground);
  const [day, month] = dayMonthLong(s.date).split(' ');
  const y = c.S.t + (c.tall ? 420 : 400), ps = s.pieces ?? [], n = ps.length;
  const bottom = c.H - (s.sticker ? c.S.b + 60 : c.tall ? c.S.b - 60 : 50);
  return {
    bg: { type: 'color', color: ground },
    layers: [
      ...(c.first ? [logo(c, th.accent)] : []),
      ...ps.slice(0, 4).map((x, j) => ({ id: `piece${j + 1}`, type: 'piece', slot: k.i(x), look: 'cut', move: 'drift', box: [px(c.x * 0.5), 0, 1080 - c.x, 400], flow: { top: { of: 'title', gap: 40 }, bottom, frac: [j / n + 0.015, 0, 1 / n - 0.03, 1] }, in: { type: 'fade', at: 0.15 + j * 0.12 } })),
      text('day', day, { weight: 500, size: 420, min: 200, lines: 1, track: -8, color: th.accent, box: [c.x - 14, y - 336, 430, 420], in: still }),
      text('month', month, { size: 92, min: 40, lines: 1, color: th.fg, box: [c.x + (day.length > 1 ? 400 : 230), y - 164, 1080 - c.x * 2 - (day.length > 1 ? 400 : 230), 92], in: still }),
      body('sub', k.t(s.sub), { size: 46, min: 26, lines: 1, color: th.soft, box: [c.x + (day.length > 1 ? 404 : 234), y - 52, 1080 - c.x * 2 - (day.length > 1 ? 404 : 234), 50], in: still }),
      text('title', k.t(s.text), { size: 120, min: 60, lines: 2, color: th.fg, box: [c.x, y + 138, c.W, 120], in: still }),
      ...(s.swipe ? [arrow(c, th.accent)] : []),
    ],
  };
};

L.end = (s, c, k) => {
  const cy = px(c.H * 0.46), th = INKS.forest;
  return {
    bg: { type: 'color', color: 'forest' },
    layers: [
      text('logo', 'WINNIEE', { weight: 500, size: 124, lines: 1, track: 40, align: 'center', color: th.fg, box: [40, cy - 100, 1000, 124], in: { type: 'fade', at: 0 } }),
      text('tagline', s.tagline ?? '', { weight: 400, italic: true, size: 54, lines: 2, align: 'center', color: th.accent, box: [c.x, cy + 48, c.W, 60], in: { type: 'fade', at: 0.15 } }),
      rect('rule', [496, cy + 166, 88, 2], th.accent, { op: 0.6, in: { type: 'fade', at: 0.3 } }),
      body('text', k.t(s.text), { size: 46, lines: 2, lead: 1.25, align: 'center', color: th.fg, box: [px(c.x * 1.2), cy + 214, px(1080 - c.x * 2.4), 60], in: { type: 'fade', at: 0.3 } }),
    ],
  };
};

L.chat = (s, c, k) => ({
  bg: { type: 'color', color: 'parchment' },
  layers: [
    ...(c.reel ? [{ id: 'box', type: 'box', open: false, box: [150, px(c.H * 0.64), 780, px(c.H * 0.25)] }] : []),
    ...(c.first ? [logo(c)] : []),
    ...(s.text ? [text('title', k.t(s.text), { size: c.reel ? 116 : 150, lead: 0.98, maxH: px(c.H * 0.2), box: [c.x, 0, c.W, 120], flow: { top: c.S.t + 92 }, in: still })] : []),
    { id: 'chat', type: 'chat', messages: s.messages.map((m) => ({ me: Boolean(m.me), text: k.t(m.text) })), size: c.reel ? 45 : 50, font: 'body', mine: 'forest', theirs: 'white', box: [px(c.x * 0.8), 0, px(1080 - c.x * 1.6), 600], flow: { top: s.text ? { of: 'title', gap: 40 } : c.S.t + 96 } },
  ],
});

const NAME = { title: 'Opening', piece: 'Piece', turn: 'Close up', photo: 'Close up', her: 'On her', versus: 'A or B', grid: 'Tiles', look: 'Together', box: 'Gift box', note: 'Note', guess: 'Price', list: 'List', date: 'Date', end: 'Sign-off', chat: 'Chat' };

/** A format's scenes as a document. spec: { kind, size, scenes, slugs? }. */
export function compile(spec, d) {
  const slots = [];
  const i = (slug) => { let n = slots.indexOf(slug); if (n < 0) n = slots.push(slug) - 1; return n; };
  // Slots in the order the post names its pieces.
  for (const s of spec.scenes) for (const x of [s.slug, s.a, s.b, ...(s.pieces ?? [])]) if (x) i(x);
  const k = { d, i, t: (t) => bind(t, slots, d) };
  const scenes = spec.scenes.map((s, n) => {
    const c = frameOf(spec.kind, spec.size, n === 0);
    const out = (L[s.scene] ?? L.end)(s, c, k);
    return { id: `s${n + 1}`, name: NAME[s.scene] ?? 'Picture', layout: s.scene, beats: s.beats ?? 4, trans: 'slide', bg: out.bg, layers: out.layers };
  });
  return { v: 1, kind: spec.kind, size: [...spec.size], slots, style: {}, scenes };
}

/** A new picture in a layout, for the pieces a post already has. */
export function layoutScene(layout, doc, d, { theme = 'parchment' } = {}) {
  const s = doc.slots.filter((x) => d.piece(x)), p = d.piece(s[0]) ?? d.ours[0];
  const spec = {
    title: { scene: 'title', theme, text: 'Your words here.', pieces: s.slice(0, 3) }, piece: { scene: 'piece', theme, slug: p.slug, text: p.name, sub: p.gift, price: inr(p.price) },
    turn: { scene: 'turn', cam: 'macro', slug: p.slug, text: 'Your words here.' }, her: { scene: 'her', slug: p.slug, text: 'Your words here.' }, photo: { scene: 'photo', photo: 'styled', slug: p.slug },
    versus: { scene: 'versus', a: s[0] ?? p.slug, b: s[1] ?? d.ours.find((x) => x.slug !== p.slug).slug, text: 'A or B?' }, grid: { scene: 'grid', theme, text: 'Your words here.', pieces: s.length >= 2 ? s.slice(0, 4) : d.ours.slice(0, 4).map((x) => x.slug) },
    look: { scene: 'look', theme, text: 'Together.', pieces: s.length >= 2 ? s.slice(0, 4) : d.ours.slice(0, 3).map((x) => x.slug) }, box: { scene: 'box', theme, slug: p.slug, text: 'Boxed. With your note.' }, note: { scene: 'note', theme: 'sage', slug: p.slug, text: 'Your words here.' },
    guess: { scene: 'guess', theme: 'sage', slug: p.slug, text: p.name, price: inr(p.price) }, list: { scene: 'list', text: 'Your words here.', items: ['One', 'Two', 'Three'] }, end: { scene: 'end', text: 'Follow for launch day', tagline: d.brand?.tagline ?? '' },
    chat: { scene: 'chat', text: 'Your words here.', messages: [{ me: true, text: 'Hi' }, { text: 'Hello' }] }, blank: null,
  }[layout];
  if (!spec) return { slots: doc.slots, scene: { id: '', name: 'Picture', layout: 'blank', beats: 4, trans: 'slide', bg: { type: 'color', color: theme }, layers: [] } };
  // Compiled with this post's slots first, so nothing already there is renumbered.
  const c = compile({ kind: doc.kind, size: doc.size, scenes: [{ scene: 'title', text: '', pieces: doc.slots, theme }, { ...spec, beats: 4 }] }, d);
  return { slots: c.slots, scene: c.scenes[1] };
}
export const LAYOUTS = [['blank', 'Blank'], ['title', 'Opening'], ['piece', 'Piece'], ['turn', 'Close up'], ['her', 'On her'], ['photo', 'Photo'], ['versus', 'A or B'], ['grid', 'Tiles'], ['look', 'Together'], ['box', 'Gift box'], ['note', 'Note'], ['guess', 'Price'], ['list', 'List'], ['chat', 'Chat'], ['end', 'Sign-off']];

/* ------------------------------ changing a document ------------------------------ */

/** The same post in another shape: everything keeps its place between the safe edges. A story is one picture. */
export function convert(doc, kind, sizes) {
  const out = structuredClone(doc), H0 = doc.size[1], H1 = sizes[kind][1], A = SAFE[doc.kind] ?? SAFE.post, B = SAFE[kind] ?? SAFE.post;
  const y = (v) => Math.round(v <= A.t ? (v / A.t) * B.t : v >= H0 - A.b ? H1 - B.b + ((v - (H0 - A.b)) / A.b) * B.b : B.t + ((v - A.t) / (H0 - A.b - A.t)) * (H1 - B.b - B.t));
  out.kind = kind;
  out.size = [...sizes[kind]];
  if (kind === 'story') out.scenes = out.scenes.slice(0, 1);
  for (const sc of out.scenes) for (const l of sc.layers) {
    const [x, t, w, h] = l.box, fixed = ['text', 'arrow', 'list', 'chat'].includes(l.type) || l.shape === 'line';
    l.box = t <= 0 && t + h >= H0 ? [x, 0, w, H1] : [x, y(t), w, fixed ? h : Math.max(8, y(t + h) - y(t))];
    if (typeof l.flow?.top === 'number') l.flow.top = y(l.flow.top);
    if (typeof l.flow?.bottom === 'number') l.flow.bottom = y(l.flow.bottom);
    if (kind !== 'reel') { delete l.out; if (l.span) { if (l.span[0] > 0.001) l.hide = true; delete l.span; } }
  }
  return out;
}

let n0 = 0;
export const newId = (p = 'l') => `${p}${Date.now().toString(36)}${(n0++).toString(36)}`;

/**
 * Puts a different piece in a slot: everything that uses it follows. `hook` is given each line and the old and new piece,
 * and may hand back another line (one about the old piece only). left: lines that still name the old piece.
 */
export function swap(doc, i, slug, d, hook = () => null) {
  const was = d.piece(doc.slots[i]);
  const out = structuredClone(doc);
  out.slots[i] = slug;
  const left = [], again = [];
  // Pictures of the old piece: the shop's own have a twin for the new one; a studio photo is to be taken again.
  if (was && slug !== was.slug) {
    for (const sc of out.scenes) for (const l of [...sc.layers, sc.bg]) {
      if (!l?.src || !(l.src.includes(`/${was.slug}`) || photo.all(was.slug).includes(l.src))) continue;
      const mine = l.type !== 'piece' || l.slot === i;
      if (!mine) continue;
      if (l.src.startsWith(`/shots/${was.slug}-`)) again.push({ scene: sc.id, layer: l.id ?? null, src: l.src });
      else if (l.src.startsWith('/w/images/products/') || l.src.startsWith('/w/images/designs/') || l.src.startsWith('/designs/')) { const k = ['product', 'detail', 'styled'].find((x) => photo[x](was.slug) === l.src) ?? (l.src.startsWith('/w/images/products/') ? l.src.split('/').pop().replace(/\.\w+$/, '') : 'product'); l.src = photo[k]?.(slug) ?? photo.product(slug); }
      else if (l.src.startsWith('/w/images/model/')) { const to = d.piece(slug); if (to?.ear || to?.worn) l.src = l.src.replace(was.slug, slug); else if (l.type === 'piece') { l.look = '3d'; l.move = 'sweep'; delete l.src; } } else if (l.type === 'piece') { l.look = '3d'; l.move = 'sweep'; delete l.src; }
    }
  }
  for (const sc of out.scenes) for (const l of sc.layers) {
    if (l.type !== 'text' && l.type !== 'card') continue;
    if (!was || slug === was.slug) continue;
    const next = hook(l.text, was, d.piece(slug));
    if (next) l.text = next; else if (names(l.text, was)) left.push({ scene: sc.id, layer: l.id, text: l.text });
  }
  return { doc: out, left, again };
}
/** Takes a layer out; anything laid out from it is laid out from what it stood on. */
export function removeLayer(scene, id) {
  const gone = scene.layers.find((l) => l.id === id);
  scene.layers = scene.layers.filter((l) => l.id !== id);
  for (const l of scene.layers) for (const side of ['top', 'bottom']) {
    if (l.flow?.[side]?.of === id) {
      if (gone?.flow?.[side] !== undefined) l.flow[side] = structuredClone(gone.flow[side]);
      else if (gone?.box) l.flow[side] = side === 'top' ? gone.box[1] : gone.box[1] + gone.box[3];
      else delete l.flow[side];
    }
    if (l.tile === id) delete l.tile;
  }
}

/** A bank line about one piece, for one about another: of the same sort if there is one. ok: may it be used? */
export function bankLine(hooks, text, from, to, ok = () => true) {
  const same = hooks.filter((x) => x.text === text), old = same.filter((x) => x.product === from.slug);
  // Not from the bank, or true of any piece, or already true of the new one: it stays.
  if (!old.length || same.some((x) => x.product === null || x.product === to.slug)) return null;
  const pool = hooks.filter((x) => x.screen && x.product === to.slug && x.fits === 'any' && x.template !== 'price-guess' && x.lang === old[0].lang && ok(x.text));
  const sorts = new Set(same.map((x) => x.template));
  return (pool.find((x) => sorts.has(x.template) && x.template !== 'line') ?? pool.find((x) => sorts.has(x.template)) ?? pool[0])?.text ?? null;
}
/** The same swap in what a post was made from, so its caption follows. */
export function swapParams(params, was, slug) {
  const one = (v) => (v === was ? slug : v);
  const out = Object.fromEntries(Object.entries(params ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v.map(one) : typeof v === 'string' ? one(v) : v]));
  return out;
}
/** The pieces a document shows. */
export const shown = (doc) => {
  const used = new Set();
  for (const sc of doc.scenes) {
    for (const l of sc.layers) {
      if (l.hide) continue;
      if (Number.isInteger(l.slot) && ['piece', 'box', 'card'].includes(l.type) && !(l.type === 'box' && !l.open)) used.add(l.slot);
      if (l.type === 'group') for (const x of l.slots ?? []) used.add(x);
      for (const m of String(l.text ?? '').matchAll(TOKEN)) if (m[1]) used.add(Number(m[1]));
    }
    if (Number.isInteger(sc.bg?.slot)) used.add(sc.bg.slot);
  }
  return [...used].sort((a, b) => a - b).map((x) => doc.slots[x]).filter(Boolean);
};
/** Every word it draws, for the rules. */
export const words = (doc, d) => doc.scenes.flatMap((sc) => sc.layers.filter((l) => !l.hide).flatMap((l) => [l.text !== undefined && say(l.text, doc, d, l), ...(l.items ?? []).map((x) => say(x, doc, d, l)), ...(l.messages ?? []).map((m) => say(m.text, doc, d, l))])).filter(Boolean).join('\n');
/** What each picture says, for people who can't see it. */
export const alts = (doc, d) => doc.scenes.map((sc) => {
  const ps = [...new Set(sc.layers.filter((l) => l.type === 'piece' && !l.hide).map((l) => d.piece(doc.slots[l.slot])).filter(Boolean))];
  const t = sc.layers.filter((l) => !l.hide && l.type === 'text' && l.id !== 'logo').map((l) => say(l.text, doc, d, l)).filter(Boolean).join(' ');
  return ps.length === 1 ? `${ps[0].name}: ${ps[0].short}${hasPrice(ps[0]) ? ` ${inr(ps[0].price)}.` : ''}` : t;
});
/** Shows a design by its made-up pictures (AI), not by real photos of it, nor by reference screenshots. It then gets Instagram's AI label. */
export const showsDesign = (doc, d) => {
  const made = shown(doc).filter((s) => d.piece(s)?.design && d.piece(s).pictures !== 'reference');
  return made.some((s) => !d.real?.[s]?.length || files(doc).some((f) => photo.all(s).includes(f) || (f.startsWith(`/shots/${s}-`) && !/-real\.jpg$/.test(f))));
};
export const usesModel = (doc) => doc.scenes.some((sc) => sc.layers.some((l) => l.type === 'piece' && l.look === 'her' && !l.hide) || sc.bg?.look === 'her');
/** Pictures that are the owner's own files. */
export const files = (doc) => doc.scenes.flatMap((sc) => [sc.bg?.src, ...sc.layers.map((l) => l.src)]).filter(Boolean);

/* ------------------------------ cleaning what comes in ------------------------------ */

const num = (v, lo, hi, def) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, Number(v))) : def);
const str = (v, max = 400) => String(v ?? '').slice(0, max);
const one = (v, list, def) => (list.includes(v) ? v : def);
/** A cut-out's edge. Older saves kept it in fx, which is also a picture's focus. */
const edgeOf = (l) => one(l.edge ?? (typeof l.fx === 'string' ? l.fx : undefined), PIECE_FX, undefined);
export const colour = (v, def = 'ink') => (typeof v === 'string' && (v in PALETTE || /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v)) ? v : def);
const path = (v) => (typeof v === 'string' && /^\/(shots|real|media|cloth|designs|w\/images)\/[\w./ -]+$/.test(v) && !v.includes('..') ? v : undefined);
const pair = (v, lo, hi) => (Array.isArray(v) && v.length === 2 ? [num(v[0], lo, hi, 0), num(v[1], lo, hi, 0)] : undefined);
const boxOf = (v) => (Array.isArray(v) && v.length === 4 ? v.map((x, i) => num(x, i < 2 ? -4000 : 1, 6000, i < 2 ? 0 : 100)) : [100, 100, 400, 300]);
const edge = (v) => (typeof v === 'number' ? num(v, -4000, 6000, 0) : v && typeof v === 'object' && typeof v.of === 'string' ? { of: str(v.of, 40), gap: num(v.gap, -2000, 2000, 0) } : undefined);
const put = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const font = (v) => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 60) || undefined : undefined);

function cleanLayer(l, slots) {
  const type = one(l?.type, TYPES, null);
  if (!type) return null;
  const slot = Number.isInteger(l.slot) && l.slot >= 0 && l.slot < slots ? l.slot : undefined;
  const list = Array.isArray(l.slots) ? l.slots.filter((x) => Number.isInteger(x) && x >= 0 && x < slots).slice(0, 6) : undefined;
  const flow = l.flow && typeof l.flow === 'object' ? put({ top: edge(l.flow.top), bottom: edge(l.flow.bottom), left: typeof l.flow.left === 'number' ? num(l.flow.left, -2000, 4000, 0) : undefined, right: typeof l.flow.right === 'number' ? num(l.flow.right, -2000, 4000, 1080) : undefined, frac: Array.isArray(l.flow.frac) && l.flow.frac.length === 4 ? l.flow.frac.map((x) => num(x, -3, 4, 0)) : undefined, pin: one(l.flow.pin, ['top', 'bottom', 'middle'], undefined) }) : undefined;
  const base = put({
    id: str(l.id, 40).replace(/[^\w-]/g, '') || newId(), type, box: boxOf(l.box), flow: flow && Object.keys(flow).length ? flow : undefined, rot: num(l.rot, -360, 360, undefined), op: num(l.op, 0, 1, undefined),
    hide: l.hide ? true : undefined, lock: l.lock ? true : undefined, span: pair(l.span, 0, 1), label: l.label ? str(l.label, 40) : undefined,
    in: l.in && typeof l.in === 'object' ? put({ type: one(l.in.type, INS, 'none'), at: num(l.in.at, -2, 30, 0), dur: num(l.in.dur, 0.05, 10, undefined) }) : undefined,
    out: l.out && typeof l.out === 'object' ? put({ type: one(l.out.type, ['none', 'fade', 'left', 'right', 'drop'], 'none'), dur: num(l.out.dur, 0.05, 5, undefined) }) : undefined,
  });
  const words = { font: font(l.font), weight: num(l.weight, 100, 900, undefined), italic: l.italic ? true : undefined, size: num(l.size, 8, 900, undefined), min: num(l.min, 6, 400, undefined), color: l.color === undefined ? undefined : colour(l.color), align: one(l.align, ['left', 'center', 'right'], undefined), lead: num(l.lead, 0.6, 3, undefined), track: num(l.track, -30, 120, undefined), lines: num(l.lines, 1, 30, undefined), maxH: num(l.maxH, 10, 4000, undefined), upper: l.upper ? true : undefined, shadow: num(l.shadow, 0, 1, undefined), back: l.back === undefined ? undefined : colour(l.back), backPad: num(l.backPad, 0, 200, undefined), slots: list, valign: one(l.valign, ['top', 'middle', 'bottom'], undefined) };
  const pic = { src: path(l.src), look: one(l.look, LOOKS, undefined), fit: one(l.fit, ['cover', 'contain', 'spread'], undefined), move: one(l.move, [...MOVES, ...MOVES2, 'in', 'pulse', 'custom'], undefined), radius: num(l.radius, 0, 2000, undefined), shade: num(l.shade, 0, 1, undefined), zoom: num(l.zoom, 0.2, 6, undefined), fx: num(l.fx, 0, 1, undefined), fy: num(l.fy, 0, 1, undefined), flip: l.flip ? true : undefined, sat: num(l.sat, 0, 3, undefined), bright: num(l.bright, 0.2, 3, undefined), ground: one(l.ground, ['keep', 'cut'], undefined), glass: num(l.glass, 0, 1, undefined) };
  const pose = l.pose && typeof l.pose === 'object' ? put({ el: pair(l.pose.el, 2, 89), az: pair(l.pose.az, -360, 360), k: pair(l.pose.k, 0.1, 4), light: pair(l.pose.light, -360, 360), ry: pair(l.pose.ry, -1080, 1080), rz: pair(l.pose.rz, -360, 360), y: pair(l.pose.y, -2, 40), part: one(l.pose.part, ['all', 'detail'], undefined) }) : undefined;
  const three = { shadow: num(l.shadow, 0, 1, undefined), pose, punch: l.punch ? true : undefined };
  const extra = {
    text: put({ text: str(l.text, 1200), ...words, fx: one(l.fx, FXS, undefined), plain: l.plain ? true : undefined }),
    piece: put({ slot: slot ?? 0, ...pic, ...three, auto: l.auto ? true : undefined, full: one(l.full, ['above', 'below', 'right', 'tile'], undefined), tile: l.tile ? str(l.tile, 40) : undefined, scene: l.scene ? true : undefined, edge: edgeOf(l) }),
    group: put({ slots: list ?? [], look: one(l.look, ['3d', 'cut'], '3d'), first: l.first ? true : undefined, gap: num(l.gap, 0, 4, undefined), ...three }),
    box: put({ slot, open: Boolean(l.open), ...three, ribbon: l.ribbon === undefined ? undefined : colour(l.ribbon, 'gold'), colour: l.colour === undefined ? undefined : colour(l.colour, 'forest'), name: l.name === undefined ? undefined : str(l.name, 24) }),
    card: put({ text: str(l.text, 400), look: one(l.look, ['2d', '3d'], '3d'), slot, write: l.write ? true : undefined, paper: l.paper === undefined ? undefined : colour(l.paper, 'white'), edge: l.edge === undefined ? undefined : colour(l.edge, 'gold'), ...three, font: font(l.font), weight: words.weight, italic: l.italic === false ? false : undefined, size: words.size, color: words.color }),
    photo: put({ ...pic, shadow: three.shadow, edge: edgeOf(l) }),
    shape: put({ shape: one(l.shape, ['rect', 'ellipse', 'line'], 'rect'), fill: l.fill === 'none' ? 'none' : colour(l.fill, 'forest'), stroke: l.stroke === undefined ? undefined : colour(l.stroke), width: num(l.width, 0, 80, undefined), radius: num(l.radius, 0, 2000, undefined), glass: num(l.glass, 0, 80, undefined), plain: l.plain ? true : undefined }),
    list: put({ items: (Array.isArray(l.items) ? l.items : []).slice(0, 12).map((x) => str(x, 160)), row: num(l.row, 30, 500, 132), rule: l.rule === 'none' ? 'none' : l.rule === undefined ? undefined : colour(l.rule), ...words }),
    chat: put({ messages: (Array.isArray(l.messages) ? l.messages : []).slice(0, 14).map((m) => ({ me: Boolean(m?.me), text: str(m?.text, 240) })), mine: colour(l.mine, 'forest'), theirs: colour(l.theirs, 'white'), font: words.font, size: words.size }),
    arrow: put({ color: colour(l.color, 'forest') }),
  }[type];
  return { ...base, ...extra };
}
function cleanBg(b) {
  const type = one(b?.type, ['color', 'two', 'image', 'cloth'], 'color');
  if (type === 'two') return { type, from: colour(b.from, 'champagne'), to: colour(b.to, 'parchment'), angle: num(b.angle, 0, 360, 180) };
  if (type === 'image') return put({ type, src: path(b.src), color: colour(b.color, 'parchment'), zoom: num(b.zoom, 1, 6, undefined), fx: num(b.fx, 0, 1, undefined), fy: num(b.fy, 0, 1, undefined), shade: num(b.shade, 0, 1, undefined), blur: num(b.blur, 0, 80, undefined), move: one(b.move, MOVES2, undefined) });
  if (type === 'cloth') return put({ type, name: str(b.name, 30).replace(/[^\w]/g, ''), shade: num(b.shade, 0, 1, undefined) });
  return { type: 'color', color: colour(b?.color, 'parchment') };
}
/** Only what a document may hold, within sensible limits. Unknown pieces fall out. Returns null when it isn't one. */
export function clean(doc, d, sizes) {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.scenes) || !doc.scenes.length || !sizes[doc.kind]) return null;
  const slots = (Array.isArray(doc.slots) ? doc.slots : []).slice(0, 12).map((s) => (d.piece(s) ? s : d.ours[0].slug));
  const ids = new Set();
  const fresh = (id, p) => { let x = id; while (!x || ids.has(x)) x = newId(p); ids.add(x); return x; };
  const st = doc.style ?? {};
  return {
    v: 1, kind: doc.kind, size: [...sizes[doc.kind]], slots: slots.length ? slots : [d.ours[0].slug],
    style: put({ look: design(st.look)?.id, tone: one(st.tone, ['own', 'brand'], undefined), seed: num(st.seed, 0, 9999, undefined), head: font(st.head), body: font(st.body), colors: st.colors && typeof st.colors === 'object' ? Object.fromEntries(Object.entries(st.colors).filter(([k, v]) => k in PALETTE && /^#[0-9a-f]{6}$/i.test(v))) : undefined }),
    scenes: doc.scenes.slice(0, 20).map((sc) => {
      const seen = new Set();
      return {
        id: fresh(str(sc?.id, 40).replace(/[^\w-]/g, ''), 's'), name: str(sc?.name, 40) || 'Picture', layout: str(sc?.layout, 20), beats: num(sc?.beats, 0.5, 40, 4), trans: one(sc?.trans, TRANS, 'slide'), bg: cleanBg(sc?.bg), ...(sc?.art === false ? { art: false } : {}),
        layers: (Array.isArray(sc?.layers) ? sc.layers : []).slice(0, 60).map((l) => cleanLayer(l, Math.max(1, slots.length))).filter((l) => l && !seen.has(l.id) && seen.add(l.id)),
      };
    }),
  };
}
