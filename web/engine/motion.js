// Reels: the same scenes as the posts, moving. A piece is shown by its real clip or photo when there is one, and by live 3D until then.
import { inr } from '../shared/data.js';
import { C, THEME, clamp, cover, ease, fit, line, round, sans, say, serif } from './draw.js';
import { arrow, bg, drift, mark, prog, title } from './parts.js';

export const M = {};
const groundOf = (s) => (THEME[s.theme] && s.theme !== 'forest' ? s.theme : 'parchment');
const full = (e) => ({ x: 0, y: 0, w: e.w, h: e.h });
const isChain = (e, slug, set) => {
  if (whole(e, slug, set)) return false;
  const up = lifted(e, slug);
  if (up) e.three.photo(slug, up);
  return Boolean(e.three?.chain(slug));
};
/** Can this scene move? Every piece in it needs a 3D model or something real. */
export const canMove = (s, e) => Boolean(M[s.scene]) && [s.slug, s.a, s.b, ...(s.pieces ?? [])].filter(Boolean).every((x) => e.three?.has(x) || e.a.real?.[x]);

/** A real piece off its sheet can stand on our set, like a 3D one. */
const lifted = (e, slug) => (e.three ? e.a.real?.[slug]?.find((m) => m.lift)?.lift : null);
/** Clips, and photos that are more than a piece on a sheet. */
const pictures = (e, slug) => e.a.real?.[slug]?.filter((m) => m.clip || !m.lift) ?? [];
/** Is it shown as a picture filling its space? set: this scene stands pieces on a ground. */
const whole = (e, slug, set) => Boolean(e.a.real?.[slug]) && (set ? !lifted(e, slug) : pictures(e, slug).length > 0 || !lifted(e, slug));
const CUT = 1.15;
/** Draws a piece over a rectangle, kept inside `keep`. */
function show(g, e, slug, r, { keep = r, cam, ground, p, punch = 0, n = 0, set = false }) {
  if (whole(e, slug, set)) {
    const own = pictures(e, slug), list = own.length ? own : e.a.real[slug];
    // Several pictures of one piece: a cut every second or so, each moving its own way.
    const k = list.length > 1 ? Math.floor(e.t / CUT) : 0, m = list[(n + k) % list.length];
    const q = list.length > 1 ? (e.t % CUT) / CUT : p, kick = list.length > 1 ? 1 - ease((e.t % CUT) / 0.3) : punch;
    const way = (n + k) % 3;
    cover(g, m.el, r.x, r.y, r.w, r.h, m.clip ? { zoom: 1 + 0.04 * kick } : { zoom: (way === 1 ? 1.12 - 0.08 * q : 1.04 + 0.08 * q) + 0.04 * kick, shift: [way === 2 ? (q - 0.5) * 0.05 : 0, way === 0 ? (0.5 - q) * 0.03 : 0] });
    return;
  }
  const up = lifted(e, slug);
  if (up) e.three.photo(slug, up);
  const w = Math.round(r.w), h = Math.round(r.h);
  const c = e.three.shot({ slug, cam, ground, p, punch, w, h, rect: { x: keep.x - r.x, y: keep.y - r.y, w: keep.w, h: keep.h } });
  g.drawImage(c, r.x, r.y, r.w, r.h);
}
/** Darkens a photo behind words. */
function shade(g, e, from, to) {
  const gr = g.createLinearGradient(0, from, 0, to);
  gr.addColorStop(0, 'rgba(20,24,20,.62)');
  gr.addColorStop(1, 'rgba(20,24,20,0)');
  g.fillStyle = gr;
  g.fillRect(0, Math.min(from, to), e.w, Math.abs(to - from));
}
const cams = (e, slug) => {
  const up = lifted(e, slug);
  if (up) e.three.photo(slug, up);
  return e.three?.has(slug) ? e.three.moves(slug) : ['sweep'];
};
const punch = (e, t = e.t) => 1 - ease(t / 0.42);

/** Name, line and price, measured from the bottom up. */
function words(g, s, e) {
  const w = e.w - e.s.x * 2;
  const base = e.h - e.s.b;
  const name = fit(g, s.text ?? s.sub, { font: serif(600), size: 96 * e.u, min: 52 * e.u, maxW: w, maxLines: 2, lead: 1 });
  const sub = s.text && s.sub ? fit(g, s.sub, { font: sans(400), size: 43 * e.u, maxW: w, maxLines: 2, lead: 1.28 }) : null;
  const top = base - name.h - (sub ? sub.h + 18 * e.u : 0) - (s.price ? 74 * e.u : 0);
  return {
    top,
    draw: (th) => {
      let y = say(g, name, serif(600), e.s.x, top, { color: th.fg, spacing: -name.size * 0.01, reveal: prog(e, 0.12) });
      if (sub) y = say(g, sub, sans(400), e.s.x, y + 18 * e.u, { color: th.soft, reveal: prog(e, 0.24) });
      if (s.price) line(g, s.price, sans(500), 54 * e.u, e.s.x, base - 4 * e.u, { color: th.accent, alpha: prog(e, 0.34) });
    },
  };
}

/** One piece, whole picture, with its name and price. */
M.piece = (g, s, e) => {
  const list = cams(e, s.slug);
  const b = words(g, s, e);
  const y = e.s.t * 0.62;
  const real = whole(e, s.slug, true);
  const th = THEME[groundOf(s)];
  // A real photo keeps clear of the words: it has the space above them.
  bg(g, e, th);
  show(g, e, s.slug, real ? { x: 0, y: 0, w: e.w, h: Math.round(b.top - 60 * e.u) } : full(e), { keep: { x: e.s.x * 0.5, y, w: e.w - e.s.x, h: b.top - y - 60 * e.u }, cam: list[(s.i ?? 0) % list.length], ground: groundOf(s), p: drift(e), punch: punch(e), n: s.i ?? 0, set: true });
  if (real && (s.n || s.letter)) shade(g, e, 0, 560 * e.u);
  if (s.n) line(g, String(s.n), serif(500, true), 118 * e.u, e.s.x, e.s.t + 72 * e.u, { color: real ? C.parchment : th.accent, alpha: prog(e, 0.02) });
  if (s.letter) line(g, s.letter, serif(600), 160 * e.u, e.s.x, e.s.t + 108 * e.u, { color: real ? C.parchment : th.accent, alpha: prog(e, 0.02) });
  b.draw(th);
};

/** A piece with a headline over it, or with its name under it. */
M.turn = (g, s, e) => {
  if (!s.text) return M.piece(g, s, e);
  const below = isChain(e, s.slug);
  const t = title(g, e, s.text, { size: 136, maxH: e.h * 0.22, color: C.charcoal });
  const subH = s.sub ? 84 * e.u : 0;
  const y = below ? e.h - e.s.b - t.f.h - subH : e.s.t + (e.first ? 88 : 10) * e.u;
  const keep = below ? { x: e.s.x * 0.4, y: e.s.t * 0.5, w: e.w - e.s.x * 0.8, h: y - e.s.t * 0.5 - 70 * e.u } : { x: e.s.x * 0.4, y: y + t.f.h + 70 * e.u, w: e.w - e.s.x * 0.8, h: e.h - e.s.b * 0.8 - y - t.f.h - 70 * e.u };
  const name = groundOf(s.theme ? s : { theme: 'champagne' });
  const real = whole(e, s.slug);
  const at = Math.round(y + t.f.h + 60 * e.u);
  bg(g, e, THEME[name]);
  show(g, e, s.slug, real ? { x: 0, y: at, w: e.w, h: e.h - at } : full(e), { keep, cam: s.cam ?? 'macro', ground: name, p: drift(e), punch: e.first ? 0 : punch(e), n: s.i ?? 0 });
  if (real && s.sub) shade(g, e, e.h, e.h - 800 * e.u);
  const c = real ? C.parchment : C.charcoal;
  t.draw(y);
  if (s.sub) line(g, s.sub, sans(500), 46 * e.u, e.s.x, e.h - e.s.b - 8 * e.u, { color: c, maxW: e.w - e.s.x * 2, alpha: prog(e, 0.2) });
  if (e.first) mark(g, e, C.forest);
};
M.photo = (g, s, e) => M.turn(g, s.text ? s : { ...s, text: undefined, cam: 'macro' }, e);

/** The opening: each piece in turn, cut hard, under one headline. */
M.title = (g, s, e) => {
  const n = s.pieces.length;
  const each = Math.max(0.4, (e.dur - 0.28) / n);
  const i = Math.min(n - 1, Math.floor(e.t / each));
  const t = e.t - i * each;
  const below = s.pieces.some((x) => isChain(e, x));
  const f = title(g, e, s.text, { size: 156, maxH: e.h * 0.26, color: C.charcoal });
  const sub = s.sub ? fit(g, s.sub, { font: sans(400), size: 44 * e.u, maxW: e.w - e.s.x * 2, maxLines: 2, lead: 1.25 }) : null;
  const blockH = f.f.h + (sub ? sub.h + 22 * e.u : 0);
  const y = below ? e.h - e.s.b - blockH : e.s.t + (e.first ? 92 : 20) * e.u;
  const keep = below ? { x: e.s.x * 0.4, y: e.s.t * 0.6, w: e.w - e.s.x * 0.8, h: y - e.s.t * 0.6 - 60 * e.u } : { x: e.s.x * 0.4, y: y + blockH + 60 * e.u, w: e.w - e.s.x * 0.8, h: e.h - e.s.b * 0.8 - y - blockH - 60 * e.u };
  const slug = s.pieces[i];
  const th = THEME.champagne;
  const at = Math.round(y + blockH + 60 * e.u);
  bg(g, e, th);
  show(g, e, slug, whole(e, slug) ? (below ? { x: 0, y: 0, w: e.w, h: Math.round(y - 60 * e.u) } : { x: 0, y: at, w: e.w, h: e.h - at }) : full(e), { keep, cam: i ? cams(e, slug)[0] : 'macro', ground: ['champagne', 'parchment', 'blush', 'sage'][i % 4], p: clamp(t / each), punch: i ? punch(e, t) : 0 });
  const bottom = title(g, e, s.text, { size: 156, maxH: e.h * 0.26, color: th.fg }).draw(y);
  if (sub) say(g, sub, sans(400), e.s.x, bottom + 22 * e.u, { color: th.soft, reveal: e.first ? 1 : prog(e, 0.2) });
  if (e.first) mark(g, e, th.accent);
};

/** Pieces landing together on one ground. */
M.look = (g, s, e) => {
  const b = title(g, e, s.text, { size: 132, maxLines: 2, maxH: e.h * 0.18, color: C.charcoal });
  const y = e.h - e.s.b - b.f.h - (s.sub ? 78 * e.u : 0);
  const gap = Math.max(0.35, Math.min(0.6, (e.dur - 1.8) / s.pieces.length));
  const at = s.pieces.map((_, i) => (i === 0 && e.first ? -1 : 0.15 + i * gap));
  for (const x of s.pieces) { const up = lifted(e, x); if (up) e.three.photo(x, up); }
  if (s.pieces.some((x) => whole(e, x, true))) {
    bg(g, e, THEME.parchment);
    tiles(g, s, e, { x: e.s.x * 0.5, y: e.s.t * 0.7, w: e.w - e.s.x, h: y - e.s.t * 0.7 - 60 * e.u }, at, false);
  } else {
    const c = e.three.group({ slugs: s.pieces, ground: groundOf(s), p: drift(e), t: e.t, at, w: e.w, h: e.h, rect: { x: e.s.x * 0.4, y: e.s.t * 0.7, w: e.w - e.s.x * 0.8, h: y - e.s.t * 0.7 - 70 * e.u } });
    g.drawImage(c, 0, 0, e.w, e.h);
  }
  b.draw(y);
  if (s.sub) line(g, s.sub, sans(500), 48 * e.u, e.s.x, e.h - e.s.b - 4 * e.u, { color: C.forest, alpha: prog(e, at.at(-1) + 0.3) });
  if (e.first) mark(g, e, C.forest);
  if (s.swipe) arrow(g, e, C.forest);
};

/** Two, three or four pieces in their own tiles. */
function tiles(g, s, e, r, at, named = true) {
  const n = s.pieces.length, cols = n === 4 ? 2 : 1, rows = Math.ceil(n / cols), gap = 22 * e.u;
  const w = (r.w - gap * (cols - 1)) / cols, h = (r.h - gap * (rows - 1)) / rows;
  s.pieces.slice(0, 4).forEach((slug, i) => {
    const k = ease((e.t - at[i]) / 0.4);
    if (k <= 0) return;
    const p = e.d.piece(slug);
    const t = { x: Math.round(r.x + (i % cols) * (w + gap)), y: Math.round(r.y + Math.floor(i / cols) * (h + gap)), w: Math.round(w), h: Math.round(h) };
    const foot = named ? 118 * e.u : 0;
    g.save();
    g.globalAlpha = clamp(k);
    g.translate(t.x + t.w / 2, t.y + t.h / 2);
    g.scale(0.94 + 0.06 * k, 0.94 + 0.06 * k);
    g.translate(-t.x - t.w / 2, -t.y - t.h / 2);
    round(g, t.x, t.y, t.w, t.h, 26 * e.u);
    g.clip();
    const keep = cols === 2 ? { x: t.x + 22 * e.u, y: t.y + 22 * e.u, w: t.w - 44 * e.u, h: t.h - 44 * e.u - foot } : { x: t.x + t.w * 0.42, y: t.y + 18 * e.u, w: t.w * 0.54, h: t.h - 36 * e.u };
    g.fillStyle = THEME.parchment.bg;
    g.fillRect(t.x, t.y, t.w, t.h);
    const shot = !whole(e, slug, true) ? t : cols === 2 ? { ...t, h: Math.round(t.h - foot) } : { ...t, x: Math.round(t.x + t.w * 0.46), w: Math.round(t.w * 0.54) };
    show(g, e, slug, shot, { keep, cam: cams(e, slug)[0], ground: ['parchment', 'sage', 'champagne', 'blush'][i % 4], p: drift(e), set: true });
    if (named) {
      const c = THEME.parchment;
      if (cols === 2) {
        line(g, p.name, sans(500), 34 * e.u, t.x + 26 * e.u, t.y + t.h - 68 * e.u, { color: c.fg, maxW: t.w - 50 * e.u });
        line(g, inr(p.price), sans(400), 38 * e.u, t.x + 26 * e.u, t.y + t.h - 24 * e.u, { color: c.accent });
      } else {
        const f = fit(g, p.name, { font: serif(600), size: 58 * e.u, min: 34 * e.u, maxW: t.w * 0.38, maxLines: 3, lead: 1.02 });
        say(g, f, serif(600), t.x + 34 * e.u, t.y + t.h / 2 - f.h / 2 - 30 * e.u, { color: c.fg });
        line(g, inr(p.price), sans(500), 44 * e.u, t.x + 34 * e.u, t.y + t.h / 2 + f.h / 2 + 26 * e.u, { color: c.accent });
      }
    }
    g.restore();
  });
}
M.grid = (g, s, e) => {
  bg(g, e, { bg: '#fffdf8' });
  if (e.first) mark(g, e, C.forest);
  const y = title(g, e, s.text, { size: 140, maxLines: 2, maxH: e.h * 0.2, color: C.charcoal }).draw(e.s.t + (e.first ? 82 : 0) * e.u);
  const top = y + 44 * e.u, bottom = e.h - e.s.b + 70 * e.u;
  tiles(g, s, e, { x: e.s.x * 0.6, y: top, w: e.w - e.s.x * 1.2, h: bottom - top }, s.pieces.map((_, i) => (e.first ? -0.3 + i * 0.16 : 0.1 + i * 0.14)));
};

/** A or B, one above the other. */
M.versus = (g, s, e) => {
  bg(g, e, THEME.parchment);
  const t = title(g, e, s.text, { size: 120, maxLines: 2, color: C.charcoal, maxH: 250 * e.u });
  const head = Math.round(e.s.t + (e.first ? 78 * e.u : 0) + t.f.h + 44 * e.u);
  const h = Math.round((e.h - e.s.b + 90 * e.u - head) / 2);
  [s.a, s.b].forEach((slug, i) => {
    const p = e.d.piece(slug);
    const r = { x: 0, y: head + i * h, w: e.w, h };
    g.save();
    g.beginPath();
    g.rect(r.x, r.y, r.w, r.h);
    g.clip();
    const th = THEME[i ? 'champagne' : 'sage'];
    g.fillStyle = th.bg;
    g.fillRect(r.x, r.y, r.w, r.h);
    const left = Math.round(e.w * 0.4);
    show(g, e, slug, whole(e, slug, true) ? { ...r, x: left, w: e.w - left } : r, { keep: { x: e.w * 0.4, y: r.y + 24 * e.u, w: e.w * 0.57, h: h - 48 * e.u }, cam: cams(e, slug)[0], ground: i ? 'champagne' : 'sage', p: drift(e), punch: punch(e, e.t - i * 0.12), set: true });
    g.restore();
    line(g, i ? 'B' : 'A', serif(600), 160 * e.u, e.s.x, r.y + 156 * e.u, { color: C.forest });
    const f = fit(g, p.name, { font: sans(500), size: 40 * e.u, maxW: e.w * 0.3, maxLines: 3, lead: 1.2 });
    say(g, f, sans(500), e.s.x, r.y + h - f.h - 88 * e.u, { color: th.fg });
    line(g, inr(p.price), sans(400), 42 * e.u, e.s.x, r.y + h - 38 * e.u, { color: th.accent });
  });
  const foot = head + h * 2;
  g.fillStyle = THEME.parchment.bg;
  g.fillRect(0, foot, e.w, e.h - foot);
  if (e.first) mark(g, e, C.forest);
  t.draw(e.s.t + (e.first ? 78 * e.u : 0));
};

/** The gift box opening. */
M.box = (g, s, e) => {
  const f = fit(g, s.text, { font: serif(600), size: 98 * e.u, min: 50 * e.u, maxW: e.w - e.s.x * 2, maxLines: 2, lead: 1 });
  const y = e.h - e.s.b - f.h;
  if (whole(e, s.slug, true)) {
    bg(g, e, THEME[groundOf(s)]);
    show(g, e, s.slug, { x: 0, y: 0, w: e.w, h: Math.round(y - 60 * e.u) }, { p: drift(e), punch: punch(e), n: 1, set: true });
  } else {
    cams(e, s.slug);
    const c = e.three.open({ slug: s.slug, ground: groundOf(s), t: e.t, p: drift(e), w: e.w, h: e.h, rect: { x: e.s.x * 0.4, y: e.s.t * 0.75, w: e.w - e.s.x * 0.8, h: y - e.s.t * 0.75 - 90 * e.u } });
    g.drawImage(c, 0, 0, e.w, e.h);
  }
  say(g, f, serif(600), e.s.x, y, { color: C.charcoal, reveal: prog(e, 0.1) });
};

/** A note being written, then the piece beside it. */
M.note = (g, s, e) => {
  const lines = fit(g, s.text, { font: serif(500, true), size: 168, min: 84, maxW: 1060, maxLines: 5, maxH: 640, lead: 1.1 });
  const total = lines.lines.join('').length;
  const shown = s.write ? Math.floor(clamp((e.t - 0.1) / Math.max(1, e.dur * 0.5)) * total * 1.02 + (e.first ? total * 0.12 : 0)) : total;
  const top = e.s.t + 150 * e.u;
  const real = whole(e, s.slug, true);
  if (!real) cams(e, s.slug);
  if (real) {
    show(g, e, s.slug, full(e), { p: drift(e), set: true });
    g.fillStyle = 'rgba(20,24,20,.4)';
    g.fillRect(0, 0, e.w, e.h);
    const w = e.w - e.s.x * 1.6, h = Math.max(560 * e.u, lines.h * 0.62 * e.u + 260 * e.u), k = 0.62 * e.u;
    const x = (e.w - w) / 2, y = top + 90 * e.u;
    g.fillStyle = C.white;
    round(g, x, y, w, h, 10 * e.u);
    g.fill();
    g.save();
    g.translate(x + 70 * e.u, y + h / 2 - (lines.h * k) / 2);
    g.scale(k, k);
    g.fillStyle = C.forest;
    g.font = serif(500, true)(lines.size);
    let left = shown;
    lines.lines.forEach((l, i) => { g.fillText(l.slice(0, Math.max(0, left)), 0, lines.size * 0.8 + i * lines.lead); left -= l.length; });
    g.restore();
  } else {
    const c = e.three.note({ slug: s.slug, lines: lines.lines, size: Math.round(lines.size), shown, ground: groundOf(s), t: e.t, p: drift(e), pieceAt: e.dur * 0.6, w: e.w, h: e.h, rect: { x: e.s.x * 0.5, y: top, w: e.w - e.s.x, h: e.h - e.s.b * 0.75 - top } });
    g.drawImage(c, 0, 0, e.w, e.h);
  }
  const color = real ? C.parchment : C.charcoal;
  if (s.sub) line(g, s.sub, serif(600), 74 * e.u, e.s.x, e.s.t + 112 * e.u, { color, maxW: e.w - e.s.x * 2 });
  if (e.first) mark(g, e, real ? C.parchment : C.forest);
};

/** The price, hidden, then shown. */
M.guess = (g, s, e) => {
  const f = fit(g, s.text, { font: serif(600), size: 84 * e.u, min: 50 * e.u, maxW: e.w - e.s.x * 2, maxLines: 2, lead: 1 });
  const base = e.h - e.s.b, size = 220 * e.u, top = base - f.h - size * 1.05;
  const list = cams(e, s.slug);
  const th = THEME[groundOf(s)];
  bg(g, e, th);
  show(g, e, s.slug, whole(e, s.slug, true) ? { x: 0, y: 0, w: e.w, h: Math.round(top - 20 * e.u) } : full(e), { keep: { x: e.s.x * 0.5, y: e.s.t * 0.62, w: e.w - e.s.x, h: top - e.s.t * 0.62 - 40 * e.u }, cam: list[0], ground: groundOf(s), p: drift(e), punch: punch(e), n: 1, set: true });
  const reveal = clamp((e.t - e.dur * 0.42) / 0.5);
  const done = reveal >= 1;
  const text = [...s.price].map((ch, i) => (/\d/.test(ch) && !done && reveal < (i + 1) / s.price.length ? '?' : ch)).join('');
  line(g, text, serif(600), size * (done ? 1 + 0.05 * Math.max(0, 1 - (e.t - e.dur * 0.42 - 0.5) * 4) : 1), e.s.x, top + size * 0.78, { color: th.accent });
  say(g, f, serif(600), e.s.x, base - f.h, { color: th.fg });
};

/** When a reel's first shot looks finished, for its cover (part of the shot). */
export const COVER = { title: 0.12, look: 0.92, grid: 0.8, versus: 0.6, note: 0.92, turn: 0.45, photo: 0.45, box: 0.8 };
