// What each scene looks like at a moment. The same drawing makes the preview, the picture and every frame of a reel.
import { inr, photo } from '../shared/data.js';
import { dayMonthLong } from '../shared/dates.js';
import { herView } from './frame.js';
import { SAFE, arrow, bg, drift, mark, prog, title } from './parts.js';
import { M, canMove } from './motion.js';
import { C, SANS, SERIF, THEME, clamp, clip, cover, cut, dark, ease, fit, her, image, inOut, lerp, liftCut, line, onGround, place, realCut, round, sans, say, serif, spread } from './draw.js';

/** Loads what a scene needs, so drawing itself never waits. */
export async function prepare(s, d) {
  const out = {};
  const slugs = [...new Set([s.slug, s.a, s.b, ...(s.pieces ?? [])].filter(Boolean))];
  const real = slugs.filter((x) => d.real?.[x]?.length);
  out.real = real.length ? Object.fromEntries(await Promise.all(real.map(async (x) => [x, await Promise.all(d.real[x].map(async (m) => ({ clip: m.clip, el: m.clip ? await clip(m.src) : await image(m.src), lift: m.lift ? { ...m.lift, el: await image(m.lift.src) } : null })))]))) : null;
  const up = (x) => d.real[x].find((m) => m.lift)?.lift;
  const still = (x) => (d.real[x].find((m) => !m.clip && !m.lift) ?? d.real[x].find((m) => !m.clip))?.src ?? d.real[x][0].poster;
  if (['title', 'piece', 'versus', 'grid', 'note', 'date', 'guess', 'look', 'box'].includes(s.scene)) {
    out.cuts = Object.fromEntries(await Promise.all(slugs.map(async (x) => [x, !real.includes(x) ? await cut(d.piece(x)) : up(x) ? await liftCut(up(x)) : await realCut(still(x))])));
  }
  out.own = real.includes(s.slug) && !s.src;
  if (s.scene === 'photo' || s.scene === 'turn') out.photo = out.own ? (up(s.slug) && d.real[s.slug].every((m) => m.lift || m.clip) ? await onGround(up(s.slug), C.cream) : await image(still(s.slug))) : await image(s.src ?? (s.photo === 'styled' ? photo.styled(s.slug) : photo.detail(s.slug)));
  if (s.scene === 'her') out.her = await her(d.piece(s.slug));
  return out;
}

const S = {};

S.title = (g, s, e) => {
  const th = THEME[s.theme] ?? THEME.parchment;
  const ground = th === THEME.forest ? THEME.parchment : th;
  bg(g, e, ground);
  if (e.first) mark(g, e, ground.accent);
  const top = e.s.t + (e.first ? 92 : 20) * e.u;
  const tall = e.h / e.w > 1.5;
  const t = title(g, e, s.text, { size: tall ? 156 : 148, maxH: e.h * 0.34, color: ground.fg });
  let y = t.draw(top);
  if (s.sub) {
    const f = fit(g, s.sub, { font: sans(400), size: 42 * e.u, maxW: e.w - e.s.x * 2, maxLines: 2, lead: 1.25 });
    y = say(g, f, sans(400), e.s.x, y + 22 * e.u, { color: ground.soft, reveal: e.first ? 1 : prog(e, 0.2) });
  }
  const bottom = e.h - (s.sticker ? e.s.b + 40 * e.u : tall ? e.s.b - 130 * e.u : 40 * e.u);
  const box = { x: e.s.x * 0.5, y: y + 34 * e.u, w: e.w - e.s.x, h: bottom - y - 34 * e.u };
  const n = s.pieces.length;
  const slots = n === 1 ? [[0.12, 0, 0.76, 1]] : n === 2 ? [[0, 0, 0.52, 0.8], [0.46, 0.2, 0.54, 0.8]] : [[0, 0.02, 0.5, 0.58], [0.48, 0.1, 0.52, 0.52], [0.17, 0.46, 0.62, 0.54]];
  s.pieces.slice(0, 3).forEach((slug, i) => {
    const [x, yy, w, h] = slots[i];
    const p = e.still ? 1 : e.first ? ease(e.t / 0.9 + 0.55 - i * 0.12) : prog(e, 0.15 + i * 0.14, 0.7);
    const bob = e.still ? 0 : Math.sin((e.t + i) * 1.1) * 7 * e.u;
    place(g, e.a.cuts[slug], box.x + x * box.w, box.y + yy * box.h + (1 - p) * 90 * e.u + bob, w * box.w, h * box.h, { alpha: p, rot: (e.still ? 0 : Math.sin(e.t * 0.8 + i * 2) * 0.012) });
  });
  if (s.swipe) arrow(g, e, ground.accent);
};

S.piece = (g, s, e) => {
  const th = THEME[s.theme] === THEME.forest ? THEME.parchment : THEME[s.theme] ?? THEME.parchment;
  bg(g, e, th);
  const tall = e.h / e.w > 1.5;
  const x = e.s.x, w = e.w - x * 2;
  const base = e.h - e.s.b;
  const subF = s.sub ? fit(g, s.sub, { font: sans(400), size: 43 * e.u, maxW: w, maxLines: 2, lead: 1.28 }) : null;
  const nameF = fit(g, s.text, { font: serif(600), size: (tall ? 92 : 84) * e.u, min: 52 * e.u, maxW: w, maxLines: 2, lead: 1 });
  const priceH = s.price ? 74 * e.u : 0;
  const blockH = nameF.h + (subF ? subF.h + 18 * e.u : 0) + priceH;
  const top = base - blockH;
  const p0 = prog(e, 0.02, 0.6);
  const zoom = e.still ? 1 : 1.05 - 0.05 * ease(e.t / 1.2) + drift(e) * 0.035;
  const area = { x: x * 0.55, y: e.s.t * (tall ? 0.7 : 1), w: e.w - x * 1.1, h: top - e.s.t * (tall ? 0.7 : 1) - 46 * e.u };
  place(g, e.a.cuts[s.slug], area.x, area.y + (1 - p0) * 60 * e.u, area.w, area.h, { alpha: p0, scale: 0.96 * zoom, rot: e.still ? 0 : (drift(e) - 0.5) * 0.04 });
  if (s.n) line(g, String(s.n), serif(500, true), 104 * e.u, x, e.s.t + 72 * e.u, { color: th.accent, alpha: p0 });
  if (s.letter) line(g, s.letter, serif(600), 150 * e.u, x, e.s.t + 108 * e.u, { color: th.accent, alpha: p0 });
  let y = say(g, nameF, serif(600), x, top, { color: th.fg, spacing: -nameF.size * 0.01, reveal: prog(e, 0.12) });
  if (subF) y = say(g, subF, sans(400), x, y + 18 * e.u, { color: th.soft, reveal: prog(e, 0.24) });
  if (s.price) line(g, s.price, sans(500), 54 * e.u, x, base - 4 * e.u, { color: th.accent, alpha: prog(e, 0.34) });
};

S.photo = (g, s, e) => {
  const d0 = drift(e);
  const tall = e.h / e.w > 1.5;
  // A pendant's chain runs up out of its photo, so its words go below; everything else has them above.
  const below = s.text && !s.src && !e.a.own && s.photo === 'detail' && e.d.piece(s.slug)?.bounds?.top;
  const z = 1 + (e.still ? 0.02 : 0.02 + d0 * 0.07);
  // An anklet's close-up fills its photo, so its words get a panel.
  if (s.text && !s.src && !e.a.own && s.photo === 'detail' && e.d.piece(s.slug)?.category === 'anklets') {
    const subH = s.sub ? 78 * e.u : 0;
    const f = fit(g, s.text, { font: serif(600), size: 112 * e.u, min: 54 * e.u, maxW: e.w - e.s.x * 2 - (s.swipe ? 60 * e.u : 0), maxLines: 3, maxH: e.h * 0.2, lead: 1 });
    const y = e.h - e.s.b - f.h - subH;
    bg(g, e, THEME.forest);
    cover(g, e.a.photo, 0, 0, e.w, y - 54 * e.u, { zoom: z });
    say(g, f, serif(600), e.s.x, y, { color: C.parchment, spacing: -f.size * 0.01, reveal: e.first || e.still ? 1 : prog(e, 0.1, 0.7) });
    if (s.sub) line(g, s.sub, sans(500), 44 * e.u, e.s.x, e.h - e.s.b - 8 * e.u, { color: C.champagne, maxW: e.w - e.s.x * 2 });
    if (s.swipe) arrow(g, e, C.parchment);
    return;
  }
  // A real photo keeps clear of its headline.
  if (e.a.own && s.text) {
    const th = THEME.champagne;
    bg(g, e, th);
    if (e.first) mark(g, e, th.accent);
    const t = title(g, e, s.text, { size: 124, maxH: e.h * (tall ? 0.22 : 0.23), color: th.fg });
    const y = Math.round(t.draw(e.s.t + (e.first ? 88 : 10) * e.u) + 50 * e.u);
    const end = Math.round(e.h - (s.sub || s.sticker ? (tall ? e.s.b * 0.75 : 0) + (s.sub ? 130 * e.u : 0) : 0));
    cover(g, e.a.photo, 0, y, e.w, end - y, { zoom: z });
    if (s.sub) line(g, s.sub, sans(500), 44 * e.u, e.s.x, end + 82 * e.u, { color: th.fg, maxW: e.w - e.s.x * 2 });
    if (s.swipe) arrow(g, e, dark(e.a.photo, `${e.a.photo.src ?? s.slug}own`, [0.7, 0.8, 0.3, 0.2]) ? C.parchment : C.forest);
    return;
  }
  if (s.photo === 'detail' && !s.src && !e.a.own) spread(g, e.a.photo, e.w, e.h, { zoom: z, cy: !s.text ? (s.sub && tall ? 0.4 : 0.5) : below ? (tall ? 0.36 : 0.4) : tall ? 0.56 : 0.63 });
  else cover(g, e.a.photo, 0, 0, e.w, e.h, { zoom: z + 0.03 });
  const key = `${s.slug}${s.photo}${s.src ?? ''}`;
  const isDark = dark(e.a.photo, key, [0, 0, 1, 0.3]);
  const color = isDark ? C.parchment : C.charcoal;
  if (e.first) mark(g, e, isDark ? C.parchment : C.forest);
  const subH = s.sub ? 78 * e.u : 0;
  if (s.text) {
    const t = title(g, e, s.text, { size: 124, maxH: e.h * (tall ? 0.22 : 0.23), color });
    t.draw(below ? e.h - e.s.b - subH - t.f.h - (s.swipe ? 60 * e.u : 0) : e.s.t + (e.first ? 88 : 10) * e.u);
  }
  if (s.sub) {
    const dk = dark(e.a.photo, `${key}b`, [0, 0.82, 1, 0.18]);
    const f = fit(g, s.sub, { font: sans(500), size: 44 * e.u, maxW: e.w - e.s.x * 2, maxLines: 2, lead: 1.2 });
    say(g, f, sans(500), e.s.x, e.h - e.s.b - f.h, { color: dk ? C.parchment : C.charcoal, reveal: prog(e, 0.2) });
  }
  if (s.swipe) arrow(g, e, dark(e.a.photo, `${key}c`, [0.7, 0.85, 0.3, 0.15]) ? C.parchment : C.forest);
};

S.turn = (g, s, e) => {
  spread(g, e.a.photo, e.w, e.h, { zoom: 1.04 + drift(e) * 0.1, cy: e.d.piece(s.slug)?.bounds?.top ? 0.36 : 0.54 });
  if (s.text) {
    const t = title(g, e, s.text, { size: 132, maxH: e.h * 0.22, color: C.charcoal });
    t.draw(e.d.piece(s.slug)?.bounds?.top ? e.h - e.s.b - t.f.h : e.s.t + (e.first ? 88 : 10) * e.u);
  }
  if (e.first) mark(g, e, C.forest);
  if (s.sub) {
    const f = fit(g, s.sub, { font: serif(600), size: 92 * e.u, min: 52 * e.u, maxW: e.w - e.s.x * 2, maxLines: 2, lead: 1 });
    const y = e.h - e.s.b - f.h - 74 * e.u;
    say(g, f, serif(600), e.s.x, y, { color: C.charcoal, reveal: prog(e, 0.15) });
    if (s.price) line(g, s.price, sans(500), 54 * e.u, e.s.x, e.h - e.s.b - 4 * e.u, { color: C.forest, alpha: prog(e, 0.3) });
  }
};

S.her = (g, s, e) => {
  const { c, view } = e.a.her;
  const z = s.zoom && !e.still ? inOut(clamp((e.t - 0.9) / Math.max(1.4, e.dur - 1.6))) : 0;
  const maxW = e.w - e.s.x * 2 - (s.swipe ? 60 * e.u : 0);
  const f = s.text ? fit(g, s.text, { font: serif(600), size: 112 * e.u, min: 54 * e.u, maxW, maxLines: 3, maxH: e.h * 0.2, lead: 1 }) : { h: 0 };
  const subH = s.sub ? 74 * e.u : 0;
  const v = herView(view, e.w, e.h, { textH: f.h + subH, safeB: e.s.b, z, drift: e.still ? 0 : drift(e) });
  if (v.panel) bg(g, e, THEME.forest);
  cover(g, c, v.box.x, v.box.y, v.box.w, v.box.h, v);
  if (!v.panel) {
    const top = v.textTop - 320 * e.u;
    const gr = g.createLinearGradient(0, top, 0, e.h);
    gr.addColorStop(0, 'rgba(24,14,10,0)');
    gr.addColorStop(0.45, 'rgba(24,14,10,.46)');
    gr.addColorStop(1, 'rgba(24,14,10,.78)');
    g.fillStyle = gr;
    g.fillRect(0, top, e.w, e.h - top);
  }
  if (e.first) {
    const t = g.createLinearGradient(0, 0, 0, e.s.t + 190 * e.u);
    t.addColorStop(0, 'rgba(24,14,10,.5)');
    t.addColorStop(1, 'rgba(24,14,10,0)');
    g.fillStyle = t;
    g.fillRect(0, 0, e.w, e.s.t + 190 * e.u);
    mark(g, e, C.parchment);
  }
  if (s.text) say(g, f, serif(600), e.s.x, v.textTop, { color: C.parchment, spacing: -f.size * 0.01, reveal: e.first || e.still ? 1 : prog(e, 0.1, 0.7) });
  if (s.sub) line(g, s.sub, sans(500), 44 * e.u, e.s.x, e.h - e.s.b - 8 * e.u, { color: C.champagne, maxW: e.w - e.s.x * 2 });
  if (s.swipe) arrow(g, e, C.parchment);
};

S.versus = (g, s, e) => {
  const tall = e.h / e.w > 1.5;
  bg(g, e, THEME.parchment);
  const t = title(g, e, s.text, { size: tall ? 120 : 104, maxLines: 2, color: C.charcoal, maxH: 250 * e.u });
  const head = e.s.t + (e.first ? 78 * e.u : 0) + t.f.h + 44 * e.u;
  const end = s.sticker ? e.h - e.s.b - 150 * e.u : tall ? e.h - e.s.b + 60 * e.u : e.h;
  const boxes = tall
    ? [[0, head, e.w, (end - head) / 2, THEME.sage], [0, head + (end - head) / 2, e.w, (end - head) / 2, THEME.champagne]]
    : [[0, head, e.w / 2, end - head, THEME.sage], [e.w / 2, head, e.w / 2, end - head, THEME.champagne]];
  const half = e.w / 2;
  boxes.forEach(([x, y, w, h, th], i) => {
    const slug = i ? s.b : s.a, p = e.d.piece(slug);
    g.fillStyle = th.bg;
    g.fillRect(x, y, w, h);
    const pulse = e.still ? 1 : 1 + 0.045 * Math.max(0, Math.sin(e.t * 3.1 + i * Math.PI));
    const k = e.still || e.first ? 1 : prog(e, 0.1 + i * 0.12);
    if (tall) {
      place(g, e.a.cuts[slug], half - 70 * e.u, y + 26 * e.u, half + 30 * e.u, h - 52 * e.u, { alpha: k, scale: pulse * 0.97 });
      line(g, i ? 'B' : 'A', serif(600), 150 * e.u, e.s.x, y + 150 * e.u, { color: C.forest, alpha: k });
      const f = fit(g, p.name, { font: sans(500), size: 38 * e.u, maxW: half - e.s.x - 60 * e.u, maxLines: 3, lead: 1.2 });
      say(g, f, sans(500), e.s.x, y + h - f.h - 84 * e.u, { color: C.charcoal });
      line(g, inr(p.price), sans(400), 40 * e.u, e.s.x, y + h - 36 * e.u, { color: C.forest });
    } else {
      place(g, e.a.cuts[slug], x + 12 * e.u, y + 110 * e.u, w - 24 * e.u, h - 270 * e.u, { alpha: k, scale: pulse });
      line(g, i ? 'B' : 'A', serif(600), 140 * e.u, x + 50 * e.u, y + 136 * e.u, { color: C.forest, alpha: k });
      line(g, p.name, sans(500), 37 * e.u, x + 50 * e.u, y + h - 82 * e.u, { color: C.charcoal, maxW: w - 90 * e.u });
      line(g, inr(p.price), sans(400), 38 * e.u, x + 50 * e.u, y + h - 32 * e.u, { color: C.forest });
    }
  });
  if (tall && end < e.h) {
    g.fillStyle = THEME.parchment.bg;
    g.fillRect(0, end, e.w, e.h - end);
  }
  if (e.first) mark(g, e, C.forest);
  t.draw(e.s.t + (e.first ? 78 * e.u : 0));
};

S.grid = (g, s, e) => {
  const th = THEME[s.theme] === THEME.forest ? THEME.parchment : THEME[s.theme] ?? THEME.parchment;
  bg(g, e, th);
  if (e.first) mark(g, e, th.accent);
  const tall = e.h / e.w > 1.5;
  let y = title(g, e, s.text, { size: tall ? 140 : 120, maxLines: 2, maxH: e.h * 0.2, color: th.fg }).draw(e.s.t + (e.first ? 82 : 0) * e.u);
  if (s.sub) y = line(g, s.sub, sans(400), 40 * e.u, e.s.x, y + 46 * e.u, { color: th.soft, maxW: e.w - e.s.x * 2 }) && y + 60 * e.u;
  const n = s.pieces.length, rows = n === 4 ? 2 : n, cols = n === 4 ? 2 : 1;
  const top = y + 40 * e.u, bottom = e.h - (s.sticker ? e.s.b + 120 * e.u : tall ? e.s.b - 60 * e.u : 64 * e.u);
  const gap = 26 * e.u, W = e.w - e.s.x * 1.4, cw = (W - gap * (cols - 1)) / cols, ch = (bottom - top - gap * (rows - 1)) / rows;
  s.pieces.slice(0, 4).forEach((slug, i) => {
    const p = e.d.piece(slug);
    const x = e.s.x * 0.7 + (i % cols) * (cw + gap), yy = top + Math.floor(i / cols) * (ch + gap);
    const k = e.still || e.first ? (e.still ? 1 : ease(e.t / 0.6 + 0.5 - i * 0.14)) : prog(e, 0.1 + i * 0.12);
    g.save();
    g.globalAlpha = 0.55 * k;
    g.fillStyle = '#ffffff';
    round(g, x, yy, cw, ch, 22 * e.u);
    g.fill();
    g.restore();
    if (cols === 2) {
      place(g, e.a.cuts[slug], x + 18 * e.u, yy + 16 * e.u, cw - 36 * e.u, ch - 136 * e.u, { alpha: k });
      line(g, p.name, sans(500), 34 * e.u, x + 26 * e.u, yy + ch - 70 * e.u, { color: th.fg, alpha: k, maxW: cw - 50 * e.u });
      line(g, inr(p.price), sans(400), 36 * e.u, x + 26 * e.u, yy + ch - 24 * e.u, { color: th.accent, alpha: k });
    } else {
      place(g, e.a.cuts[slug], x + 20 * e.u, yy + 16 * e.u, cw * 0.44, ch - 32 * e.u, { alpha: k });
      const f = fit(g, p.name, { font: serif(600), size: 56 * e.u, min: 34 * e.u, maxW: cw * 0.48, maxLines: 2, lead: 1.02 });
      say(g, f, serif(600), x + cw * 0.49, yy + ch / 2 - f.h / 2 - 30 * e.u, { color: th.fg, alpha: k });
      line(g, inr(p.price), sans(500), 42 * e.u, x + cw * 0.49, yy + ch / 2 + f.h / 2 + 24 * e.u, { color: th.accent, alpha: k });
    }
  });
};

S.list = (g, s, e) => {
  const th = THEME.forest;
  bg(g, e, th);
  if (e.first) mark(g, e, th.accent);
  const mid = e.h / e.w > 1.5;
  const t = title(g, e, s.text, { size: 132, maxH: e.h * 0.3, color: th.fg });
  const rowH = 132 * e.u;
  const blockH = t.f.h + 70 * e.u + rowH * s.items.length;
  let y = mid ? Math.max(e.s.t + 100 * e.u, (e.h - blockH) / 2 - 60 * e.u) : Math.max(e.s.t + 110 * e.u, e.h - e.s.b - blockH);
  y = t.draw(y) + 70 * e.u;
  s.items.forEach((item, i) => {
    const k = prog(e, 0.25 + i * 0.18);
    g.save();
    g.globalAlpha = 0.5 * k;
    g.fillStyle = th.accent;
    g.fillRect(e.s.x, y + i * rowH, (e.w - e.s.x * 2) * k, 2 * e.u);
    g.restore();
    line(g, item, sans(400), 48 * e.u, e.s.x, y + i * rowH + 84 * e.u, { color: th.fg, alpha: k, maxW: e.w - e.s.x * 2 });
  });
};

S.note = (g, s, e) => {
  const th = THEME[s.theme] ?? THEME.sage;
  bg(g, e, th);
  if (e.first) mark(g, e, th.accent);
  const tall = e.h / e.w > 1.5;
  const w = e.w - e.s.x * 1.6;
  const f = fit(g, s.text, { font: serif(500, true), size: 108 * e.u, min: 56 * e.u, maxW: w - 150 * e.u, maxLines: 6, lead: 1.08 });
  const h = Math.max(f.h + 250 * e.u, tall ? 640 * e.u : 560 * e.u);
  const has = s.slug && e.a.cuts?.[s.slug];
  const y = has ? e.s.t + (s.sub ? 170 : 90) * e.u : (e.h - h) / 2;
  const x = (e.w - w) / 2;
  if (s.sub) line(g, s.sub, serif(600), 70 * e.u, e.s.x, e.s.t + 112 * e.u, { color: th.fg, maxW: e.w - e.s.x * 2 });
  if (has) {
    const k = prog(e, e.still ? 0 : Math.max(0.2, e.dur * 0.62), 0.8);
    place(g, e.a.cuts[s.slug], e.w * 0.2, y + h - 10 * e.u + (1 - k) * 80 * e.u, e.w * 0.6, e.h - (tall ? e.s.b - 130 * e.u : 30 * e.u) - y - h, { alpha: k });
  }
  g.save();
  g.translate(x + w / 2, y + h / 2);
  g.rotate(-0.018);
  g.shadowColor = 'rgba(48,45,40,.2)';
  g.shadowBlur = 60 * e.u;
  g.shadowOffsetY = 22 * e.u;
  g.fillStyle = C.white;
  round(g, -w / 2, -h / 2, w, h, 10 * e.u);
  g.fill();
  g.shadowColor = 'transparent';
  g.strokeStyle = 'rgba(214,201,169,.9)';
  g.lineWidth = 2 * e.u;
  round(g, -w / 2 + 26 * e.u, -h / 2 + 26 * e.u, w - 52 * e.u, h - 52 * e.u, 6 * e.u);
  g.stroke();
  g.font = serif(500, true)(f.size);
  g.fillStyle = C.forest;
  g.textAlign = 'left';
  const total = f.lines.join('').length;
  let left = s.write && !e.still ? Math.floor(clamp((e.t - 0.1) / Math.max(1, e.dur * 0.55)) * total * 1.02 + (e.first ? total * 0.12 : 0)) : total;
  f.lines.forEach((l, i) => {
    const part = l.slice(0, Math.max(0, left));
    left -= l.length;
    g.fillText(part, -w / 2 + 76 * e.u, -f.h / 2 + f.size * 0.8 + i * f.lead);
  });
  g.restore();
};

S.date = (g, s, e) => {
  const th = THEME[s.theme] ?? THEME.sage;
  bg(g, e, th);
  if (e.first) mark(g, e, th.accent);
  const [day, month] = dayMonthLong(s.date).split(' ');
  const tall = e.h / e.w > 1.5;
  const y = e.s.t + (tall ? 420 : 400) * e.u;
  const w = line(g, day, serif(500), 420 * e.u, e.s.x - 14 * e.u, y, { color: th.accent, spacing: -8 * e.u });
  line(g, month, serif(600), 92 * e.u, e.s.x + w + 26 * e.u, y - 90 * e.u, { color: th.fg, maxW: e.w - e.s.x * 2 - w });
  line(g, s.sub, sans(400), 46 * e.u, e.s.x + w + 30 * e.u, y - 16 * e.u, { color: th.soft, maxW: e.w - e.s.x * 2 - w });
  const f = fit(g, s.text, { font: serif(600), size: 120 * e.u, min: 60 * e.u, maxW: e.w - e.s.x * 2, maxLines: 2, lead: 1 });
  const bottom = say(g, f, serif(600), e.s.x, y + 138 * e.u, { color: th.fg });
  const ps = s.pieces ?? [];
  const bw = (e.w - e.s.x) / ps.length, bt = bottom + 40 * e.u, bb = e.h - (s.sticker ? e.s.b + 60 * e.u : tall ? e.s.b - 60 * e.u : 50 * e.u);
  ps.forEach((slug, i) => place(g, e.a.cuts[slug], e.s.x * 0.5 + i * bw + 14 * e.u, bt, bw - 28 * e.u, bb - bt, { alpha: prog(e, 0.15 + i * 0.12) }));
  if (s.swipe) arrow(g, e, th.accent);
};

S.end = (g, s, e) => {
  const th = THEME.forest;
  bg(g, e, th);
  const k = prog(e, 0, 0.6);
  const cy = e.h * 0.46;
  line(g, 'WINNIEE', serif(500), 124 * e.u, e.w / 2, cy, { color: th.fg, align: 'center', spacing: 40 * e.u, alpha: k });
  line(g, s.tagline, serif(400, true), 54 * e.u, e.w / 2, cy + 92 * e.u, { color: th.accent, align: 'center', alpha: prog(e, 0.15) });
  const f = fit(g, s.text, { font: sans(400), size: 46 * e.u, maxW: e.w - e.s.x * 2.4, maxLines: 2, lead: 1.25 });
  g.save();
  g.globalAlpha = prog(e, 0.3) * 0.6;
  g.fillStyle = th.accent;
  g.fillRect(e.w / 2 - 44 * e.u, cy + 166 * e.u, 88 * e.u, 2 * e.u);
  g.restore();
  say(g, f, sans(400), e.w / 2, cy + 214 * e.u, { color: th.fg, align: 'center', reveal: prog(e, 0.3) });
};

S.chat = (g, s, e) => {
  // Moving: the gift box waits, shut, under the messages.
  const under = e.kind === 'reel' && !e.still && e.three;
  if (under) g.drawImage(e.three.shut({ p: drift(e), w: e.w, h: e.h, rect: { x: e.w * 0.14, y: e.h * 0.64, w: e.w * 0.72, h: e.h * 0.25 } }), 0, 0, e.w, e.h);
  else bg(g, e, THEME.parchment);
  if (e.first) mark(g, e, C.forest);
  const size = (under ? 45 : 50) * e.u, padX = 42 * e.u, padY = (under ? 25 : 34) * e.u, maxW = e.w * 0.66;
  const step = e.still ? 0 : (e.dur - 0.9) / s.messages.length;
  const head = s.text ? title(g, e, s.text, { size: under ? 116 : 150, maxH: e.h * 0.2, color: C.charcoal }) : null;
  const headEnd = head ? head.draw(e.s.t + 92 * e.u) : e.s.t;
  g.font = sans(400)(size);
  const rows = s.messages.map((m) => {
    const ls = wrapLines(g, m.text, maxW);
    return { ...m, ls, w: Math.max(...ls.map((l) => g.measureText(l).width)) + padX * 2, h: ls.length * size * 1.22 + padY * 2 };
  });
  const gap = (under ? 20 : 30) * e.u;
  const tallest = rows.reduce((n, m) => n + m.h + gap, 0);
  let y = head ? headEnd + (under ? 40 : 60) * e.u : Math.max(e.s.t + 96 * e.u, (e.h - e.s.b + e.s.t - tallest) / 2);
  rows.forEach((m, i) => {
    const at = i * step;
    const typing = !m.me && !e.still && e.t > at - step * 0.45 && e.t < at;
    const k = e.still || (e.first && i === 0) ? 1 : ease((e.t - at) / 0.32);
    const x = m.me ? e.w - e.s.x * 0.8 - m.w : e.s.x * 0.8;
    if (typing) {
      g.fillStyle = C.white;
      round(g, e.s.x * 0.8, y, 150 * e.u, 92 * e.u, 46 * e.u);
      g.fill();
      for (let j = 0; j < 3; j++) {
        g.globalAlpha = 0.35 + 0.5 * Math.max(0, Math.sin(e.t * 9 - j));
        g.fillStyle = C.muted;
        g.beginPath();
        g.arc(e.s.x * 0.8 + (46 + j * 29) * e.u, y + 46 * e.u, 9 * e.u, 0, 7);
        g.fill();
      }
      g.globalAlpha = 1;
    }
    if (k > 0) {
      g.save();
      g.globalAlpha = clamp(k);
      g.translate(0, (1 - k) * 34 * e.u);
      g.fillStyle = m.me ? C.forest : C.white;
      round(g, x, y, m.w, m.h, 46 * e.u);
      g.fill();
      g.fillStyle = m.me ? C.parchment : C.charcoal;
      g.font = sans(400)(size);
      g.textBaseline = 'alphabetic';
      m.ls.forEach((l, j) => g.fillText(l, x + padX, y + padY + size * 0.95 + j * size * 1.22));
      g.restore();
    }
    y += m.h + gap;
  });
};
const wrapLines = (g, text, maxW) => {
  const out = [];
  let l = '';
  for (const w of text.split(' ')) {
    const n = l ? `${l} ${w}` : w;
    if (l && g.measureText(n).width > maxW) { out.push(l); l = w; } else l = n;
  }
  return [...out, l];
};

S.guess = (g, s, e) => {
  const th = THEME[s.theme] ?? THEME.sage;
  bg(g, e, th);
  const x = e.s.x, base = e.h - e.s.b;
  const f = fit(g, s.text, { font: serif(600), size: 84 * e.u, min: 50 * e.u, maxW: e.w - x * 2, maxLines: 2, lead: 1 });
  const priceSize = 210 * e.u;
  const top = base - f.h - priceSize * 1.05;
  place(g, e.a.cuts[s.slug], x * 0.6, e.s.t * 0.75, e.w - x * 1.2, top - e.s.t * 0.75 - 40 * e.u, { scale: e.still ? 1 : 1 + drift(e) * 0.04 });
  const reveal = e.still ? 1 : clamp((e.t - e.dur * 0.42) / 0.5);
  const done = reveal >= 1;
  const text = [...s.price].map((ch, i) => (/\d/.test(ch) && !done && reveal < (i + 1) / s.price.length ? '?' : ch)).join('');
  line(g, text, serif(600), priceSize * (done && !e.still ? 1 + 0.05 * Math.max(0, 1 - (e.t - e.dur * 0.42 - 0.5) * 4) : 1), x, top + priceSize * 0.78, { color: th.accent });
  say(g, f, serif(600), x, base - f.h, { color: th.fg });
};

S.look = (g, s, e) => {
  const th = THEME[s.theme] === THEME.forest ? THEME.parchment : THEME[s.theme] ?? THEME.parchment;
  bg(g, e, th);
  if (e.first) mark(g, e, th.accent);
  const tall = e.h / e.w > 1.5;
  let y = title(g, e, s.text, { size: 128, maxLines: 2, maxH: e.h * 0.2, color: th.fg }).draw(e.s.t + (e.first ? 82 : 0) * e.u);
  const bottom = e.h - (tall ? e.s.b : 92 * e.u);
  const n = s.pieces.length;
  const slots = n >= 4 ? [[0, 0, 0.5, 0.48], [0.5, 0.02, 0.5, 0.52], [0, 0.5, 0.52, 0.46], [0.48, 0.56, 0.52, 0.42]] : [[0, 0, 0.52, 0.5], [0.48, 0.04, 0.52, 0.5], [0.14, 0.52, 0.72, 0.48]];
  const box = { x: e.s.x * 0.5, y: y + 24 * e.u, w: e.w - e.s.x, h: bottom - y - 124 * e.u };
  const each = s.build && !e.still ? Math.max(0.35, (e.dur - 1.4) / n) : 0;
  s.pieces.forEach((slug, i) => {
    const [x, yy, w, h] = slots[i % slots.length];
    const k = e.still || (e.first && i === 0) ? 1 : ease((e.t - (s.build ? i * each : 0.1 + i * 0.12)) / 0.5);
    if (k <= 0) return;
    place(g, e.a.cuts[slug], box.x + x * box.w + 16 * e.u, box.y + yy * box.h + (1 - k) * 60 * e.u, w * box.w - 32 * e.u, h * box.h - 12 * e.u, { alpha: clamp(k), scale: 0.96 + 0.04 * k });
  });
  if (s.sub) line(g, s.sub, sans(500), 46 * e.u, e.s.x, bottom - 6 * e.u, { color: th.accent, alpha: s.build ? prog(e, Math.max(0, e.dur - 1.3)) : 1 });
  if (s.swipe) arrow(g, e, th.accent);
};

// Winniee's own gift box (the drawing from the shop's add-to-bag animation), in its 220 × 176 units.
const P = (d) => new Path2D(d);
const BOW = [P('M127 34 C112 14 92 18 104 30 C110 36 122 35 127 34 Z'), P('M127 34 C142 14 162 18 150 30 C144 36 132 35 127 34 Z')];
const TISSUE = P('M18 92 L25 66 L41 53 L53 71 L65 47 L85 38 L101 67 L113 43 L133 34 L147 65 L161 45 L181 52 L191 71 L202 92 Z');
const FOLDS = P('M41 53 L53 71 L57 92 L45 92 Z M85 38 L101 67 L104 92 L82 92 Z M133 34 L147 65 L150 92 L134 92 Z M181 52 L191 71 L194 92 L178 92 Z');
S.box = (g, s, e) => {
  const th = THEME[s.theme] ?? THEME.champagne;
  bg(g, e, th);
  const k = e.still ? 1 : ease((e.t - 0.1) / 0.8);
  const rise = e.still ? 1 : inOut((e.t - 0.45) / 1.1);
  const u = (e.w * 0.78) / 220;
  const bx = (e.w - 220 * u) / 2, by = e.h * 0.52 - 40 * u + (1 - k) * 80 * e.u;
  const u2 = (f) => {
    g.save();
    g.translate(bx, by);
    g.scale(u, u);
    f();
    g.restore();
  };
  u2(() => {
    g.save();
    g.translate(196, 70);
    g.rotate((-16 * k * Math.PI) / 180);
    g.translate(-196, -70);
    g.fillStyle = C.forest; g.beginPath(); g.roundRect(44, 34, 168, 34, 5); g.fill();
    g.fillStyle = '#24574b'; g.beginPath(); g.roundRect(44, 34, 168, 5, 2.5); g.fill();
    g.fillStyle = C.champagne; g.fillRect(118, 34, 18, 34);
    for (const b of BOW) { g.fill(b); g.strokeStyle = '#b9a983'; g.lineWidth = 1.2; g.stroke(b); }
    g.fillStyle = '#c8b88f'; g.beginPath(); g.arc(127, 33, 5, 0, 7); g.fill();
    g.restore();
    g.fillStyle = '#0f2a24'; g.fillRect(18, 62, 184, 30);
    g.fillStyle = '#f6f1e6'; g.fill(TISSUE); g.fillStyle = '#e6decb'; g.fill(FOLDS); g.strokeStyle = '#d9cfb8'; g.lineWidth = 0.8; g.stroke(TISSUE);
  });
  const ph = 120 * u, py = by + 92 * u - ph * (0.35 + 0.85 * rise);
  g.save();
  g.beginPath();
  g.rect(0, 0, e.w, by + 88 * u);
  g.clip();
  place(g, e.a.cuts[s.slug], e.w / 2 - 78 * u, py, 156 * u, ph, { align: 'bottom' });
  g.restore();
  u2(() => {
    g.fillStyle = C.forest; g.beginPath(); g.roundRect(12, 86, 196, 88, 6); g.fill();
    g.fillStyle = '#24574b'; g.beginPath(); g.roundRect(12, 86, 196, 6, 3); g.fill();
    g.fillStyle = C.champagne; g.fillRect(12, 118, 196, 22);
    g.fillStyle = C.forest; g.font = `600 13px ${SERIF}`; g.textAlign = 'center'; g.letterSpacing = '5px'; g.fillText('WINNIEE', 112.5, 133.5); g.letterSpacing = '0px';
  });
  const f = fit(g, s.text, { font: serif(600), size: 92 * e.u, min: 50 * e.u, maxW: e.w - e.s.x * 2, maxLines: 2, lead: 1 });
  say(g, f, serif(600), e.w / 2, e.h / e.w > 1.5 ? e.s.t + 60 * e.u : e.s.t, { color: th.fg, align: 'center', reveal: prog(e, 0.1) });
};

/** Draws a scene. o: { w, h, kind, t, dur, still, first, d, a (prepared), frame }. */
export function draw(g, s, o) {
  const e = { ...o, u: o.w / 1080, s: scaleSafe(SAFE[o.kind] ?? SAFE.post, o.w / 1080) };
  g.save();
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.textBaseline = 'alphabetic';
  ((e.kind === 'reel' && !e.still && canMove(s, e) ? M[s.scene] : S[s.scene]) ?? S.end)(g, s, e);
  g.restore();
}
const scaleSafe = (s, u) => ({ t: s.t * u, b: s.b * u, x: s.x * u });
export const SCENES = Object.keys(S);
export { SANS };
