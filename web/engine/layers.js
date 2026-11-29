// Draws a document (shared/doc.js): works out where every layer sits, then draws them, still or moving.
// The same drawing makes the preview, the picture and every frame of a reel.
import { photo } from '../shared/data.js';
import { FONTS, PALETTE, SAFE, say } from '../shared/doc.js';
import { hash } from '../shared/data.js';
import { FILES, dress, styleOf, toned, tonesOf } from '../shared/styles.js';
import { back, forgetArt, over, plate as tile } from './art.js';
import { contrast, forgetType, letters, mixHex } from './type.js';
import { clamp, clip, cover, cut, ease, fit, her, image, inOut, lay, lerp, matteOf, place, realCut } from './draw.js';
import { coverRect, herView } from './frame.js';

export const FPS = 30;
const OVERLAP = 0.28;
const CUT = 1.15;

/* ------------------------------ colours and fonts ------------------------------ */

export const ink = (doc, d, c) => (typeof c === 'string' && c[0] === '#' ? c : doc.style?.colors?.[c] ?? toned(doc, c) ?? d.look?.colors?.[c] ?? PALETTE[c] ?? PALETTE.ink);
export const family = (doc, d, f) => (f === 'head' || f === undefined ? doc.style?.head ?? styleOf(doc)?.head.font ?? d.look?.head ?? FONTS.head : f === 'body' ? doc.style?.body ?? styleOf(doc)?.body.font ?? d.look?.body ?? FONTS.body : f);
const face = (doc, d, f) => `"${family(doc, d, f)}", ${f === 'body' ? '"Jost", system-ui, sans-serif' : '"Cormorant", Georgia, serif'}`;
const cssFont = (doc, d, l) => { const fam = face(doc, d, l.font); return (s) => `${l.italic ? 'italic ' : ''}${l.weight ?? 400} ${s}px ${fam}`; };
const bright = (hex) => { const n = parseInt(hex.slice(1, 7), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };

/* ------------------------------ what a picture needs ------------------------------ */

const got = new Map();
/** Anything that can't be loaded is left out of the picture, not left to stop it. */
const want = async (key, make) => {
  if (got.has(key)) return;
  try { got.set(key, await make()); } catch (e) { console.warn(key, e.message); got.set(key, null); }
};
/** Forgets pictures that may have changed. */
export const forget = () => { got.clear(); sizes.clear(); tones.clear(); reads.clear(); forgetArt(); forgetType(); };
const isClip = (src) => /\.(mp4|webm)$/i.test(src ?? '');
const media = (src) => (isClip(src) ? clip(src) : image(src));
const realOf = (d, slug) => d.real?.[slug] ?? [];
/** A real piece cut out of its photo. */
/** A design to be's own packshot, cut out, once it is. */
const designCut = (d, slug) => { if (!d.piece(slug)?.design || realOf(d, slug).length) return null; const c = d.cuts?.[photo.product(slug)]; return c && !c.why && c.sure ? c : null; };
const cutOf = (d, slug) => realOf(d, slug).find((m) => m.cut)?.cut ?? designCut(d, slug);
/** Clips, and photos that are more than a piece on a ground. */
const picturesOf = (d, slug) => realOf(d, slug).filter((m) => m.clip || !m.cut);

/** How a piece layer is really shown: what it asks for, or the nearest thing there is. */
export function lookOf(l, slug, d, three) {
  const real = realOf(d, slug), own = cutOf(d, slug);
  if (l.look === 'file') return l.src ? 'file' : 'cut';
  if (l.look === 'real') return real.length ? 'real' : 'styled';
  if (l.look === 'her') return d.piece(slug)?.ear || d.piece(slug)?.worn || photo.hers(slug).length ? 'her' : 'styled';
  if (l.look === '3d') {
    if (l.auto && picturesOf(d, slug).length) return 'real';
    if (three && (own || (!real.length && three.has(slug)))) return '3d';
    return real.length && !own ? 'real' : 'cut';
  }
  if (l.look === 'detail' || l.look === 'styled') return real.length ? 'real' : l.look;
  return real.length && !own ? 'real' : 'cut';
}

/* ------------------------------ with nothing behind it ------------------------------ */

/** Which real photos and clips a layer shows. */
function realList(l, slug, d) {
  const all = realOf(d, slug), own = l.src ? all.filter((m) => m.src === l.src) : l.auto ? picturesOf(d, slug) : [];
  return own.length ? own : all;
}
/** The picture a layer shows, if it's one that can stand without its background. */
export function pictureOf(l, slug, d, look, n = 0) {
  const src = l.type === 'photo' || look === 'file' ? l.src : look === 'detail' ? photo.detail(slug) : look === 'styled' ? photo.styled(slug) : look === 'real' ? realList(l, slug, d).filter((m, i, a) => i === n % a.length && !m.clip)[0]?.src : null;
  return src && !isClip(src) ? src : null;
}
/** A piece's own cut-out. */
const productOf = (slug, d) => (realOf(d, slug).length ? cutOf(d, slug)?.src ?? null : photo.product(slug));
/** Every picture a document needs without its background. */
export function pictures(doc, d) {
  const out = new Set();
  const add = (x) => x && out.add(x);
  for (const sc of doc.scenes) sc.layers.forEach((l) => {
    if (l.hide) return;
    if (l.type === 'photo' && l.ground !== 'keep') add(pictureOf(l));
    if (l.type === 'piece' && d.piece(doc.slots[l.slot])) {
      const slug = doc.slots[l.slot], look = lookOf(l, slug, d, { has: () => true });
      if (look === '3d' || look === 'cut') add(productOf(slug, d));
      else if (l.ground !== 'keep') for (let n = 0; n < (look === 'real' ? realList(l, slug, d).length : 1); n++) add(pictureOf(l, slug, d, look, n));
    }
    if (l.type === 'box' || l.type === 'card') if (Number.isInteger(l.slot) && d.piece(doc.slots[l.slot])) add(productOf(doc.slots[l.slot], d));
    if (l.type === 'group') for (const i of l.slots) if (d.piece(doc.slots[i])) add(productOf(doc.slots[i], d));
  });
  return [...out];
}
/**
 * How cut-outs are asked for where they are not made yet. ask(src): what the server says; patience: how long a picture may
 * wait for one before it's drawn without (ms); late(src): one has come since.
 */
export const cutting = { ask: null, patience: 900, late: null, now: new Map() };
async function wantCut(src, d) {
  const key = `x:${src}`;
  if (got.has(key)) return;
  d.cuts ??= {};
  let info = d.cuts[src];
  if (!info && cutting.ask) {
    if (!cutting.now.has(src)) cutting.now.set(src, cutting.ask(src).then((i) => (d.cuts[src] = i), (e) => ({ src, why: 'failed', error: e.message })).finally(() => cutting.now.delete(src)));
    const coming = cutting.now.get(src);
    info = await Promise.race([coming, new Promise((ok) => setTimeout(ok, cutting.patience, null))]);
    if (!info) return void coming.then(() => cutting.late?.(src));
  }
  if (!info) return;
  if (info.why) got.set(key, null); else await want(key, () => matteOf(info));
}
/** The cut-out to draw for a layer, or null to show its picture whole. */
function bare(l, src, d) {
  if (!src || l.ground === 'keep') return null;
  const c = d.cuts?.[src];
  return c && !c.why && (c.sure || l.ground === 'cut') ? got.get(`x:${src}`) ?? null : null;
}
/** Is a layer's picture shown without its background? null: not known yet. */
export function isBare(l, src, d) {
  const c = d.cuts?.[src];
  return l.ground === 'keep' ? false : !c ? null : Boolean(!c.why && (c.sure || l.ground === 'cut'));
}
/** A piece on its own: its cut-out, or until there is one the shop's picture with its page colour divided out. */
const aPiece = (d, slug) => got.get(`x:${productOf(slug, d)}`) ?? got.get(cutKey(d, slug));

/** Loads everything a scene may show, so drawing itself never waits. */
export async function prepare(doc, sc, d) {
  const jobs = [];
  if (sc.bg?.type === 'image' && sc.bg.src) jobs.push(want(`m:${sc.bg.src}`, () => media(sc.bg.src)));
  if (sc.bg?.type === 'cloth') jobs.push(want(`m:/cloth/${sc.bg.name}.jpg`, () => image(`/cloth/${sc.bg.name}.jpg`)));
  const pieceNeeds = (slug, l) => {
    const p = d.piece(slug);
    if (!p) return;
    const real = realOf(d, slug), own = productOf(slug, d);
    jobs.push((own ? wantCut(own, d) : Promise.resolve()).then(() => (own && got.get(`x:${own}`) ? null : want(cutKey(d, slug), () => (real.length ? realCut(real.find((m) => !m.clip)?.src ?? real[0].poster) : cut(p))))));
    for (const [n, m] of real.entries()) {
      jobs.push(want(`m:${m.src}`, () => media(m.src)));
      if (l.type === 'piece' && l.ground !== 'keep' && ['real', 'detail', 'styled'].includes(l.look)) { const src = pictureOf(l, slug, d, 'real', n); if (src) jobs.push(wantCut(src, d)); }
    }
    if (l.look === 'detail') jobs.push(want(`m:${photo.detail(slug)}`, () => image(photo.detail(slug))));
    if (l.look === 'styled' || l.look === 'real') jobs.push(want(`m:${photo.styled(slug)}`, () => image(photo.styled(slug))));
    if (!real.length && l.ground !== 'keep' && l.type === 'piece') { const src = pictureOf(l, slug, d, lookOf(l, slug, d, null)); if (src) jobs.push(wantCut(src, d)); }
    if (l.look === 'her' && (p.ear || p.worn || photo.hers(slug).length)) jobs.push(want(`h:${slug}`, () => her(p)));
  };
  for (const l of sc.layers) {
    if (l.src) jobs.push(want(`m:${l.src}`, () => media(l.src)));
    if (l.src && !isClip(l.src) && l.ground !== 'keep' && (l.type === 'photo' || l.look === 'file')) jobs.push(wantCut(l.src, d));
    if (Number.isInteger(l.slot)) pieceNeeds(doc.slots[l.slot], l);
    if (l.type === 'group') for (const i of l.slots) pieceNeeds(doc.slots[i], l);
    if (l.font && l.font !== 'head' && l.font !== 'body') jobs.push(useFont(l.font, l.weight, l.italic));
  }
  for (const f of ['head', 'body']) jobs.push(useFont(family(doc, d, f), 500));
  await Promise.all(jobs);
}
const cutKey = (d, slug) => `c:${slug}:${realOf(d, slug)[0]?.src ?? ''}`;

const fonts = new Map();
/** The owner's own font files: [{ family, src }]. */
export function addFonts(list) {
  for (const f of list ?? []) if (!fonts.has(f.family)) fonts.set(f.family, new FontFace(f.family, `url("${f.src}")`).load().then((x) => document.fonts.add(x)).catch((e) => console.warn(f.family, e.message)));
}
const useFont = async (fam, weight = 400, italic = false) => {
  if (!fonts.has(fam) && FILES[fam]) {
    const list = FILES[fam], one = list.length === 1;
    fonts.set(fam, Promise.all(list.flatMap((f, i) => ['', '-ext'].map((ext) => new FontFace(fam, `url(/fonts/styles/${f}${ext}.woff2)`, { weight: one ? '100 900' : i ? '100 650' : '651 900', unicodeRange: ext ? 'U+20A0-20C0' : 'U+0000-209F, U+20C1-FFFF' }).load().then((x) => document.fonts.add(x)).catch(() => {})))));
  }
  if (fonts.has(fam)) await fonts.get(fam);
  else await document.fonts.load(`${italic ? 'italic ' : ''}${weight} 40px "${fam}"`).catch(() => {});
};

/* ------------------------------ where things sit ------------------------------ */

const safeOf = (doc) => SAFE[doc.kind] ?? SAFE.post;
const sizes = new Map();
/** The words of a text layer, measured to fit. In 1080-wide units. */
function measure(g, doc, d, l, w, maxH) {
  const t = say(l.text, doc, d, l);
  const words = l.upper ? t.toLocaleUpperCase('en-IN') : l.lower ? t.toLocaleLowerCase('en-IN') : t;
  if (!words.trim()) return null;
  const css = cssFont(doc, d, l);
  const key = `${css(1)}|${words}|${l.size}|${l.min}|${Math.round(w)}|${Math.round(maxH)}|${l.lines}|${l.lead}|${l.track}|${l.back ? l.backPad ?? 24 : 0}`;
  if (sizes.has(key)) return sizes.get(key);
  if (sizes.size > 3000) sizes.clear();
  g.save();
  g.letterSpacing = `${l.track ?? 0}px`;
  const f = fit(g, words, { font: css, size: l.size ?? 60, min: Math.min(l.min ?? 24, l.size ?? 60), maxW: Math.max(20, w - (l.back ? (l.backPad ?? 24) * 2 : 0)), maxH, maxLines: l.lines ?? 3, lead: l.lead ?? 1 });
  g.restore();
  sizes.set(key, f);
  return f;
}
/** Every layer's box, in 1080-wide units: { x, y, w, h, f }. Auto layout follows the words as they really are. */
export function layout(g, doc, sc, d) {
  const out = new Map(), layers = sc.layers.map((l) => dress(doc, l));
  const byId = new Map(layers.map((l) => [l.id, l]));
  const busy = new Set();
  const edge = (e, side, l) => {
    if (typeof e === 'number') return e;
    const o = byId.get(e.of);
    if (!o || o.hide) return side === 'top' ? l.box[1] : l.box[1] + l.box[3];
    const r = place1(o);
    if (!r) return side === 'top' ? l.box[1] : l.box[1] + l.box[3];
    // Nothing there to stand on: stand where it would have stood, without the gap.
    const gap = r.empty ? 0 : e.gap ?? 0;
    return side === 'top' ? r.y + r.h + gap : r.y - gap;
  };
  function place1(l) {
    if (out.has(l.id)) return out.get(l.id);
    if (busy.has(l.id)) return null;
    busy.add(l.id);
    let [x, y, w, h] = l.box;
    const fl = l.flow;
    let top, bottom;
    if (fl) {
      top = fl.top !== undefined ? edge(fl.top, 'top', l) : undefined;
      bottom = fl.bottom !== undefined ? edge(fl.bottom, 'bottom', l) : undefined;
      if (fl.frac) {
        const L = fl.left ?? (fl.pin ? 0 : x), R = fl.right ?? (fl.pin ? 1080 : x + w), T = top ?? y, B = bottom ?? y + h;
        const [fx, fy, fw, fh] = fl.frac;
        if (!fl.pin) { x = L + fx * (R - L); w = Math.max(8, fw * (R - L)); }
        y = T + fy * (B - T);
        h = Math.max(8, fh * (B - T));
        top = y;
        bottom = y + h;
      } else if (top !== undefined && bottom !== undefined) {
        y = top;
        h = Math.max(40, bottom - top);
      }
    }
    let r;
    if (l.type === 'text') {
      const room = fl?.frac ? h : Infinity;
      const f = measure(g, doc, d, l, w, Math.min(l.maxH ?? Infinity, room));
      const pad = l.back ? l.backPad ?? 24 : 0;
      const th = f ? f.h + pad * 2 : 0;
      const up = fl?.pin === 'bottom' || (fl && top === undefined && bottom !== undefined);
      r = { x, y: up ? bottom - th : fl?.pin === 'middle' ? (top + bottom) / 2 - th / 2 : top ?? y, w, h: th, f, empty: !f, pad };
    } else if (l.type === 'list') {
      const th = (l.row ?? 132) * (l.items?.length ?? 0);
      r = { x, y: fl && top === undefined && bottom !== undefined ? bottom - th : top ?? y, w, h: th };
    } else if (l.type === 'chat') {
      const c = chatRows(g, doc, d, l, w);
      r = { x, y: top ?? y, w, h: c.h, chat: c };
    } else r = { x, y: fl && top === undefined && bottom !== undefined ? bottom - h : y === l.box[1] && top !== undefined ? top : y, w, h };
    out.set(l.id, r);
    busy.delete(l.id);
    return r;
  }
  for (const l of layers) place1(l);
  return out;
}

/* ------------------------------ in a style ------------------------------ */

const wide = new WeakMap();
/** How wide a text really is, in 1080-wide units. */
function inkWidth(g, doc, d, l, f) {
  if (!wide.has(f)) { g.save(); g.font = cssFont(doc, d, l)(f.size); g.letterSpacing = `${l.track ?? 0}px`; wide.set(f, Math.max(...f.lines.map((x) => g.measureText(x).width))); g.restore(); }
  return wide.get(f);
}
const union = (list) => (list.length ? list.reduce((a, b) => { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]; }) : null);
/** The brand's colours, or the style's, in the places a style has for them. */
export function tonesFor(doc, d) {
  const t = tonesOf(doc);
  if (!t || doc.style.tone !== 'brand' || styleOf(doc).dark) return t;
  return { ...t, ground: ink(doc, d, 'parchment'), ground2: ink(doc, d, 'sage'), ground3: ink(doc, d, 'champagne'), ground4: ink(doc, d, 'blush'), panel: ink(doc, d, 'white'), ink: ink(doc, d, 'ink'), soft: ink(doc, d, 'muted'), a: ink(doc, d, 'forest'), b: ink(doc, d, 'gold') };
}
/** What a style needs to know about a scene to draw round it. */
function artOf(g, doc, sc, o, u, rects, layers) {
  const s = styleOf(doc);
  if (!s) return null;
  const C = tonesFor(doc, o.d), H = o.h / u, texts = [], pieces = [], small = [];
  let title = null, logo = null;
  for (const l of layers) {
    const q = rects.get(l.id);
    if (!q || l.hide || (l.span && l.span[0] > 0.001 && l.type !== 'piece')) continue;
    if (l.type === 'text') {
      if (q.empty || !q.f) continue;
      const w = Math.min(q.w, inkWidth(g, doc, o.d, l, q.f) + (q.pad ?? 0) * 2), x = l.align === 'center' ? q.x + (q.w - w) / 2 : l.align === 'right' ? q.x + q.w - w : q.x, r = [x, q.y, w, q.h];
      if (l.id === 'logo') { logo = r; continue; }
      if (/^(number|letter)/.test(l.id)) { small.push(r); continue; }
      texts.push(r);
      if (/^(number|letter|price|day|month)/.test(l.id)) continue;
      if (!title || (l.id === 'title' && title.id !== 'title') || (title.id !== 'title' && q.f.size > title.size)) title = { id: l.id, size: q.f.size, r };
    } else if (l.type === 'list' || l.type === 'chat') texts.push([q.x, q.y, q.w, q.h]);
    else if (['piece', 'photo', 'group', 'box', 'card'].includes(l.type) && !(q.w > 1060 && q.h > H * 0.6)) { const r = [Math.max(0, q.x), Math.max(0, q.y), Math.min(1080, q.x + q.w) - Math.max(0, q.x), Math.min(H, q.y + q.h) - Math.max(0, q.y)]; if (r[2] > 20 && r[3] > 20) pieces.push(r); }
  }
  const bg = sc.bg?.color ?? sc.bg?.from ?? 'parchment', ground = bg === 'forest' && (s.dark || C.deep) ? C.deep ?? C.ground2 : ink(doc, o.d, bg);
  return { id: s.id, s, w: o.w, h: o.h, u, H, C, ground, calm: ground, seed: hash(`${doc.style.seed ?? 0}${sc.id}${doc.slots?.[0] ?? ''}`) % 9973, n: o.n ?? 0, t: o.still ? 1.3 : o.t + (o.n ?? 0) * 2.1, still: Boolean(o.still), T: union(texts), L: logo, P: union(pieces), texts: [...texts, ...small, ...(logo ? [logo] : [])], pieces, title: title?.r ?? null, titleW: title?.r[2] ?? 0, head: family(doc, o.d, 'head') };
}
const reads = new Map();
/** A colour that reads on what is already there, and whether it needs a plate under it. need: how far apart they must be. */
function readable(g, r, color, C, need, key) {
  if (!reads.has(key)) {
    if (reads.size > 1200) reads.clear();
    dot.width = 24;
    dot.height = 12;
    const c = dot.getContext('2d', { willReadFrequently: true });
    c.drawImage(g.canvas, Math.max(0, r.x), Math.max(0, r.y), Math.max(1, Math.min(g.canvas.width, r.w)), Math.max(1, r.h), 0, 0, 24, 12);
    const a = c.getImageData(0, 0, 24, 12).data, m = [0, 0, 0];
    let s = 0, s2 = 0;
    const n = a.length / 4;
    for (let i = 0; i < a.length; i += 4) { const v = (0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2]) / 255; s += v; s2 += v * v; for (let k = 0; k < 3; k++) m[k] += a[i + k]; }
    const mean = `#${m.map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join('')}`, rough = Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2));
    let best = color;
    if (contrast(color, mean) < need) best = [C.ink, C.paper, C.a, '#ffffff', '#101014'].reduce((x, y) => (contrast(y, mean) > contrast(x, mean) + 0.4 ? y : x));
    reads.set(key, { color: best, plate: rough > 0.2 || contrast(best, mean) < need * 0.75, mean });
  }
  return reads.get(key);
}
function chatRows(g, doc, d, l, w) {
  const size = l.size ?? 50, padX = size * 0.93, padY = size * 0.6, maxW = w * 0.72, font = cssFont(doc, d, { font: l.font ?? 'body', weight: 400 })(size);
  g.save();
  g.font = font;
  g.letterSpacing = '0px';
  const rows = l.messages.map((m) => {
    const out = [];
    let cur = '';
    for (const word of say(m.text, doc, d, l).split(' ')) {
      const n = cur ? `${cur} ${word}` : word;
      if (cur && g.measureText(n).width > maxW) { out.push(cur); cur = word; } else cur = n;
    }
    out.push(cur);
    return { me: m.me, ls: out, w: Math.max(...out.map((x) => g.measureText(x).width)) + padX * 2, h: out.length * size * 1.22 + padY * 2 };
  });
  g.restore();
  const gap = size * 0.45;
  return { rows, gap, size, padX, padY, font, h: rows.reduce((n, r) => n + r.h + gap, 0) };
}

/* ------------------------------ timing ------------------------------ */

/** Scene lengths in seconds, on the music's beat. */
export function timeline(doc, bpm = 104) {
  const beat = 60 / bpm;
  let at = 0;
  const shots = doc.scenes.map((s) => {
    const dur = (s.beats ?? 4) * beat;
    const shot = { s, at, dur: dur + OVERLAP };
    at += dur;
    return shot;
  });
  if (shots.length) shots[shots.length - 1].dur -= OVERLAP;
  return { shots, total: at, beat };
}
/** How far a layer has come in: 1 when it's all there. */
const come = (l, e, def = 0.55) => (e.still || !l.in || l.in.type === 'none' ? 1 : clamp((e.t - (l.in.at ?? 0)) / (l.in.dur ?? def)));
const leave = (l, e) => (e.still || !l.out || l.out.type === 'none' ? 1 : clamp((e.dur - e.t) / (l.out.dur ?? 0.35)));

/* ------------------------------ drawing ------------------------------ */

const D = {};
const at = (r, u) => ({ x: r.x * u, y: r.y * u, w: r.w * u, h: r.h * u });
const punchOf = (l, e, t = e.t) => (l.punch && !e.still ? 1 - ease(t / 0.42) : 0);

function drawBg(g, sc, e) {
  const { doc, d, w, h } = e, b = sc.bg ?? { type: 'color', color: 'parchment' };
  const p = e.still ? 0.5 : clamp(e.t / e.dur);
  g.fillStyle = ink(doc, d, b.color ?? 'parchment');
  g.fillRect(0, 0, w, h);
  if (b.type === 'two') {
    const a = ((b.angle ?? 180) - 90) * (Math.PI / 180), L = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h) / 2;
    const gr = g.createLinearGradient(w / 2 - Math.cos(a) * L, h / 2 - Math.sin(a) * L, w / 2 + Math.cos(a) * L, h / 2 + Math.sin(a) * L);
    gr.addColorStop(0, ink(doc, d, b.from));
    gr.addColorStop(1, ink(doc, d, b.to));
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }
  const src = b.type === 'image' ? b.src : b.type === 'cloth' ? `/cloth/${b.name}.jpg` : null;
  const el = src ? got.get(`m:${src}`) : null;
  if (el) {
    g.save();
    if (b.blur) g.filter = `blur(${b.blur * e.u}px)`;
    const z = move2(b.move ?? 'still', p);
    const m = b.blur ? b.blur * e.u * 2 : 0;
    cover(g, el, -m, -m, w + m * 2, h + m * 2, { zoom: (b.zoom ?? 1) * z.zoom, focus: [b.fx ?? 0.5, b.fy ?? 0.5], shift: z.shift });
    g.restore();
  }
  if (b.shade) {
    g.fillStyle = `rgba(18,20,18,${b.shade})`;
    g.fillRect(0, 0, w, h);
  }
}
/** A flat picture's own movement. */
function move2(move, p) {
  switch (move) {
    case 'zoom': return { zoom: 1.02 + 0.09 * p, shift: [0, 0], rot: 0 };
    case 'out': return { zoom: 1.12 - 0.09 * p, shift: [0, 0], rot: 0 };
    case 'in': return { zoom: lerp(1, 1.35, inOut(clamp((p - 0.12) / 0.7))), shift: [0, 0], rot: 0 };
    case 'pan': return { zoom: 1.1, shift: [(p - 0.5) * 0.08, 0], rot: 0 };
    case 'swing': return { zoom: 1.03, shift: [0, 0], rot: Math.sin((p - 0.1) * 5) * 0.035 };
    case 'drift': return { zoom: 1.015 + 0.03 * p, shift: [0, (0.5 - p) * 0.012], rot: (p - 0.5) * 0.02 };
    default: return { zoom: 1, shift: [0, 0], rot: 0 };
  }
}
const filterOf = (l) => [l.bright !== undefined && `brightness(${l.bright})`, l.sat !== undefined && `saturate(${l.sat})`].filter(Boolean).join(' ');

/** What a style puts round a cut-out, in colours. */
function fxOf(l, e) {
  if (!l.edge || l.edge === 'none') return null;
  const C = e.art?.C ?? { ink: '#302d28', paper: '#fffdf8', a: '#173d35', c: '#d6a39a' }, p = e.art?.s.piece ?? {};
  return { type: l.edge, color: C[p.tone] ?? (l.edge === 'glow' ? C.c ?? C.a : l.edge === 'hard' || l.edge === 'line' ? C.ink : '#ffffff'), a: C.a, c: C.c, lift: p.lift, t: e.still ? 0.3 : e.t, seed: e.art?.seed ?? 1, dark: e.art?.s.dark };
}
/** A cut-out in a box, with its own place and movement. */
function laid(g, m, l, r, e, { p, kick = 0, move = 'zoom' }) {
  const z = e.still ? { zoom: 1, rot: 0, shift: [0, 0] } : move2(['zoom', 'out', 'in', 'pan', 'swing', 'drift', 'still'].includes(l.move) ? l.move : move, p);
  lay(g, m, r.x, r.y, r.w, r.h, { fx: fxOf(l, e), scale: (l.zoom ?? 1) * z.zoom * (1 + 0.04 * kick), rot: z.rot, shadow: (l.shadow ?? 0.24) / 0.24, glass: l.glass ?? 0, flip: Boolean(l.flip), filter: filterOf(l), shift: [z.shift[0] + 0.5 - (l.fx ?? 0.5), z.shift[1] + 0.5 - (l.fy ?? 0.5)] });
}

/** A picture covering a box, with its own crop and movement. */
function picture(g, el, r, l, e, { p, kick = 0 }) {
  if (!el) return;
  const z = move2(l.move && ['zoom', 'out', 'in', 'pan', 'swing', 'drift', 'still'].includes(l.move) ? l.move : 'zoom', p);
  g.save();
  g.beginPath();
  if (l.radius) g.roundRect(r.x, r.y, r.w, r.h, Math.min(l.radius * e.u, r.w / 2, r.h / 2)); else g.rect(r.x, r.y, r.w, r.h);
  g.clip();
  const f = filterOf(l);
  if (f) g.filter = f;
  if (l.flip) { g.translate(r.x * 2 + r.w, 0); g.scale(-1, 1); }
  if (l.fit === 'contain') {
    const iw = el.videoWidth ?? el.naturalWidth ?? el.width, ih = el.videoHeight ?? el.naturalHeight ?? el.height, s = Math.min(r.w / iw, r.h / ih) * (l.zoom ?? 1) * z.zoom;
    g.translate(r.x + r.w / 2, r.y + r.h / 2);
    g.rotate(z.rot);
    g.drawImage(el, (-iw * s) / 2, (-ih * s) / 2, iw * s, ih * s);
  } else cover(g, el, r.x, r.y, r.w, r.h, { zoom: (l.zoom ?? 1) * z.zoom + 0.04 * kick, focus: [l.fx ?? 0.5, l.fy ?? 0.5], shift: z.shift });
  g.restore();
  if (l.shade) {
    g.save();
    g.beginPath();
    if (l.radius) g.roundRect(r.x, r.y, r.w, r.h, Math.min(l.radius * e.u, r.w / 2, r.h / 2)); else g.rect(r.x, r.y, r.w, r.h);
    g.fillStyle = `rgba(18,20,18,${l.shade})`;
    g.fill();
    g.restore();
  }
}

const tones = new Map(), dot = typeof document === 'undefined' ? null : document.createElement('canvas');
/** Is the canvas dark under a box? Asked once for each look of it. */
function darkUnder(g, r, key) {
  if (!tones.has(key)) {
    if (tones.size > 800) tones.clear();
    dot.width = dot.height = 8;
    const c = dot.getContext('2d', { willReadFrequently: true });
    c.drawImage(g.canvas, Math.max(0, r.x), Math.max(0, r.y), Math.max(1, r.w), Math.max(1, r.h), 0, 0, 8, 8);
    const a = c.getImageData(0, 0, 8, 8).data;
    let s = 0;
    for (let i = 0; i < a.length; i += 4) s += 0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2];
    tones.set(key, s / 64 < 140);
  }
  return tones.get(key);
}

/** Where a picture goes when it fills the space its piece was given. */
function fullBox(l, r, e, rects) {
  if (l.full === 'above') return { x: 0, y: 0, w: e.w, h: r.y + r.h + 6 * e.u };
  if (l.full === 'below') return { x: 0, y: r.y, w: e.w, h: e.h - r.y };
  if (l.full === 'right') { const q = rects.get(l.tile); const o = q ? at(q, e.u) : r; return { x: r.x, y: o.y, w: e.w - r.x, h: o.h }; }
  if (l.full === 'tile') { const q = rects.get(l.tile); if (q) { const o = at(q, e.u); return { x: o.x, y: o.y, w: o.w, h: Math.max(r.h, r.y + r.h - o.y) }; } }
  return r;
}
D.piece = (g, l, r, e, rects) => {
  const { doc, d } = e, slug = doc.slots[l.slot], p = e.p;
  if (!d.piece(slug)) return;
  const look = lookOf(l, slug, d, e.three);
  const a = e.alpha;
  if (look === '3d') {
    photo3(e, [slug]);
    g.save();
    if (l.tile) { const q = rects.get(l.tile); if (q) { const o = at(q, e.u); g.beginPath(); g.roundRect(o.x, o.y, o.w, o.h, 24 * e.u); g.clip(); } }
    e.three.piece(g, r, { slug, move: l.move, pose: l.pose, p, punch: punchOf(l, e, e.tl), alpha: a, shadow: l.shadow ?? 0.24, roll: ((l.rot ?? 0) * -Math.PI) / 180, card: Boolean(e.art), ...(l.tile ? { bleed: 0.5 } : {}) });
    g.restore();
    return;
  }
  g.save();
  g.globalAlpha *= a;
  turnAbout(g, l, r);
  if (look === 'her') {
    const h = got.get(`h:${slug}`);
    if (h) {
      if (l.scene) {
        const z = l.move === 'in' && !e.still ? inOut(clamp((e.t - 0.9) / Math.max(1.4, e.dur - 1.6))) : 0;
        const S = safeOf(doc), textH = Math.max(0, (doc.size[1] - S.b) * e.u - (r.y + r.h) - 54 * e.u);
        const v = herView(h.view, e.w, e.h, { textH, safeB: S.b * e.u, z, drift: e.still ? 0 : p });
        cover(g, h.c, v.box.x, v.box.y, v.box.w, v.box.h, v);
        if (!v.panel) {
          const top = v.textTop - 320 * e.u, gr = g.createLinearGradient(0, top, 0, e.h);
          gr.addColorStop(0, 'rgba(24,14,10,0)');
          gr.addColorStop(0.45, 'rgba(24,14,10,.46)');
          gr.addColorStop(1, 'rgba(24,14,10,.78)');
          g.fillStyle = gr;
          g.fillRect(0, top, e.w, e.h - top);
        }
        if (e.first) {
          const gr = g.createLinearGradient(0, 0, 0, (S.t + 190) * e.u);
          gr.addColorStop(0, 'rgba(24,14,10,.5)');
          gr.addColorStop(1, 'rgba(24,14,10,0)');
          g.fillStyle = gr;
          g.fillRect(0, 0, e.w, (S.t + 190) * e.u);
        }
      } else picture(g, h.c, r, { fx: h.view.at[0], fy: h.view.at[1], ...l, zoom: (l.zoom ?? 1) * 1.05, move: l.move === 'in' ? 'in' : l.move }, e, { p });
    }
  } else if (look === 'file') {
    const m = bare(l, pictureOf(l, slug, d, look), d);
    if (m) laid(g, m, l, r, e, { p, kick: punchOf(l, e) }); else picture(g, got.get(`m:${l.src}`), l.full ? fullBox(l, r, e, rects) : r, l, e, { p, kick: punchOf(l, e) });
  } else if (look === 'real') {
    const list = realList(l, slug, d);
    const many = list.length > 1 && !e.still, k = many ? Math.floor(e.tl / CUT) : 0, m = list[(k + (e.n ?? 0)) % list.length];
    const q = many ? (e.tl % CUT) / CUT : p, kick = many ? 1 - ease((e.tl % CUT) / 0.3) : punchOf(l, e, e.tl);
    const move = many ? ['zoom', 'out', 'pan'][k % 3] : l.move && ['zoom', 'out', 'pan', 'in', 'still', 'drift'].includes(l.move) ? l.move : 'zoom';
    const x = m?.clip ? null : bare(l, m?.src, d);
    if (x) laid(g, x, { ...l, move }, r, e, { p: q, kick }); else picture(g, got.get(`m:${m?.src}`), l.full ? fullBox(l, r, e, rects) : r, { ...l, move: m?.clip ? 'still' : move }, e, { p: q, kick });
  } else if (look === 'detail' || look === 'styled') {
    const src = pictureOf(l, slug, d, look), m = bare(l, src, d);
    if (m) laid(g, m, l, r, e, { p, kick: punchOf(l, e) }); else picture(g, got.get(`m:${src}`), r, l, e, { p, kick: punchOf(l, e) });
  } else {
    const c = aPiece(d, slug);
    if (c) {
      if (!c.photo && !c.matte && darkUnder(g, r, `${e.sc.id}${l.id}${slug}${Math.round(r.x)}${Math.round(r.y)}${JSON.stringify(e.sc.bg)}`)) plate(g, r, e);
      const z = l.move === 'pulse' ? { zoom: e.still ? 1 : 1 + 0.045 * Math.max(0, Math.sin(e.t * 3.1 + (l.id.endsWith('B') ? Math.PI : 0))), rot: 0, shift: [0, 0] } : e.still ? { zoom: 1, rot: 0, shift: [0, 0] } : move2(l.move ?? 'drift', p);
      const f = filterOf(l);
      if (f && !c.matte) g.filter = f;
      if (l.flip && !c.matte) { g.translate(r.x * 2 + r.w, 0); g.scale(-1, 1); }
      place(g, c, r.x, r.y + z.shift[1] * r.h, r.w, r.h, { fx: c.matte ? fxOf(l, e) : null, scale: (l.zoom ?? 1) * (c.photo ? 1 : c.matte ? 0.93 : 0.98) * z.zoom, rot: z.rot, shadow: (l.shadow ?? 0.24) / 0.24, glass: l.glass ?? 0, flip: Boolean(l.flip), filter: f });
    }
  }
  g.restore();
};
/** A light ground for a piece that can't be set onto a dark one. */
function plate(g, r, e) {
  g.save();
  g.fillStyle = ink(e.doc, e.d, 'parchment');
  g.beginPath();
  g.roundRect(r.x, r.y, r.w, r.h, 28 * e.u);
  g.fill();
  g.restore();
}
function turnAbout(g, l, r) {
  if (!l.rot) return;
  g.translate(r.x + r.w / 2, r.y + r.h / 2);
  g.rotate((l.rot * Math.PI) / 180);
  g.translate(-r.x - r.w / 2, -r.y - r.h / 2);
}

D.photo = (g, l, r, e) => {
  g.save();
  g.globalAlpha *= e.alpha;
  turnAbout(g, l, r);
  const el = got.get(`m:${l.src}`), m = bare(l, pictureOf(l), e.d);
  if (m) laid(g, m, l, r, e, { p: e.p, move: 'still' });
  else if (el) picture(g, el, r, { move: 'still', ...l }, e, { p: e.p });
  else if (!e.clean) {
    g.setLineDash([10 * e.u, 10 * e.u]);
    g.strokeStyle = 'rgba(48,45,40,.4)';
    g.lineWidth = 2 * e.u;
    g.strokeRect(r.x, r.y, r.w, r.h);
  }
  g.restore();
};

const photo3 = (e, slugs) => { for (const s of slugs) { const own = cutOf(e.d, s), m = own && got.get(`x:${own.src}`); if (m) e.three.photo(s, m); } };
D.group = (g, l, r, e) => {
  const { doc, d } = e, slugs = [...new Set(l.slots.map((i) => doc.slots[i]).filter((s) => d.piece(s)))];
  const n = slugs.length;
  if (!n) return;
  const gap = Math.max(0.35, Math.min(l.gap ?? 0.6, (e.dur - 1.8) / n));
  const when = slugs.map((_, i) => (e.still ? -9 : i === 0 && l.first ? -1 : 0.15 + i * gap));
  const solid = e.three && slugs.every((s) => cutOf(d, s) || (!realOf(d, s).length && e.three.has(s)));
  if (l.look !== 'cut' && solid) {
    photo3(e, slugs);
    e.three.group(g, r, { slugs, pose: l.pose, p: e.p, t: e.still ? 9 : e.t, at: when, alpha: e.alpha, shadow: l.shadow ?? 0.24, roll: ((l.rot ?? 0) * -Math.PI) / 180, card: Boolean(e.art) });
    return;
  }
  // Cut-outs in the same places.
  const cells = n <= 1 ? [[0.1, 0.1, 0.8, 0.8]] : n === 2 ? [[0, 0, 0.55, 0.55], [0.45, 0.45, 0.55, 0.55]] : n === 3 ? [[0, 0, 0.5, 0.5], [0.5, 0.02, 0.5, 0.5], [0.2, 0.5, 0.6, 0.5]] : Array.from({ length: n }, (_, i) => [(i % 2) * 0.5, Math.floor(i / 2) / Math.ceil(n / 2), 0.5, 1 / Math.ceil(n / 2)]);
  slugs.forEach((s, i) => {
    const c = aPiece(d, s), k = e.still ? 1 : ease((e.t - when[i]) / 0.5), [x, y, w, h] = cells[i];
    if (c && k > 0) place(g, c, r.x + x * r.w + 10 * e.u, r.y + y * r.h + 10 * e.u + (1 - k) * 60 * e.u, w * r.w - 20 * e.u, h * r.h - 20 * e.u, { alpha: clamp(k) * e.alpha, scale: 0.96 });
  });
};

D.box = (g, l, r, e) => {
  const { doc, d } = e, slug = Number.isInteger(l.slot) && l.open ? doc.slots[l.slot] : null;
  const t = e.still ? 9 : e.t;
  if (e.three && (!slug || cutOf(d, slug) || e.three.has(slug))) {
    if (slug) photo3(e, [slug]);
    const ok = slug && (cutOf(d, slug) || !realOf(d, slug).length);
    e.three.gift(g, r, { slug: ok ? slug : null, open: l.open, pose: l.pose, t, p: e.p, alpha: e.alpha, shadow: l.shadow ?? 0.24, roll: ((l.rot ?? 0) * -Math.PI) / 180, look: { colour: ink(doc, d, l.colour ?? 'forest'), ribbon: ink(doc, d, l.ribbon ?? 'gold'), ink: ink(doc, d, l.colour ?? 'forest'), name: l.name ?? 'WINNIEE', font: face(doc, d, 'head') } });
    return;
  }
  flatBox(g, l, r, e, slug);
};
// Winniee's own gift box (the drawing from the shop's add-to-bag animation), in its 220 × 176 units.
const P = (x) => (typeof Path2D === 'undefined' ? null : new Path2D(x));
const BOW = [P('M127 34 C112 14 92 18 104 30 C110 36 122 35 127 34 Z'), P('M127 34 C142 14 162 18 150 30 C144 36 132 35 127 34 Z')];
const TISSUE = P('M18 92 L25 66 L41 53 L53 71 L65 47 L85 38 L101 67 L113 43 L133 34 L147 65 L161 45 L181 52 L191 71 L202 92 Z');
function flatBox(g, l, r, e, slug) {
  const { doc, d } = e, main = ink(doc, d, l.colour ?? 'forest'), rib = ink(doc, d, l.ribbon ?? 'gold');
  const u = Math.min((r.w * 0.8) / 220, (r.h * 0.5) / 176), bx = r.x + (r.w - 220 * u) / 2, by = r.y + r.h - 190 * u;
  const in2 = (f) => { g.save(); g.translate(bx, by); g.scale(u, u); f(); g.restore(); };
  g.save();
  g.globalAlpha *= e.alpha;
  in2(() => {
    g.save();
    if (l.open) { g.translate(196, 70); g.rotate((-16 * Math.PI) / 180); g.translate(-196, -70); }
    g.fillStyle = main; g.beginPath(); g.roundRect(44, 34, 168, 34, 5); g.fill();
    g.fillStyle = rib; g.fillRect(118, 34, 18, 34);
    for (const b of BOW) g.fill(b);
    g.restore();
    if (l.open) { g.fillStyle = main; g.fillRect(18, 62, 184, 30); g.fillStyle = '#f6f1e6'; g.fill(TISSUE); g.strokeStyle = '#d9cfb8'; g.lineWidth = 0.8; g.stroke(TISSUE); }
  });
  const c = slug ? aPiece(d, slug) : null;
  if (c) place(g, c, r.x + r.w * 0.2, r.y, r.w * 0.6, by + 70 * u - r.y, { align: 'bottom' });
  in2(() => {
    g.fillStyle = main; g.beginPath(); g.roundRect(12, 86, 196, 88, 6); g.fill();
    g.fillStyle = rib; g.fillRect(12, 118, 196, 22);
    g.fillStyle = main; g.font = `600 13px ${face(doc, d, 'head')}`; g.textAlign = 'center'; g.letterSpacing = '5px'; g.fillText(l.name ?? 'WINNIEE', 112.5, 133.5); g.letterSpacing = '0px';
  });
  g.restore();
}

D.card = (g, l, r, e) => {
  const { doc, d } = e, slug = Number.isInteger(l.slot) ? doc.slots[l.slot] : null;
  const font = cssFont(doc, d, { font: l.font ?? 'head', weight: l.weight ?? 500, italic: l.italic !== false });
  const words = say(l.text, doc, d, l);
  const paper = ink(doc, d, l.paper ?? 'white'), rim = ink(doc, d, l.edge ?? 'gold'), want0 = ink(doc, d, l.color ?? 'forest');
  const inkC = e.art && contrast(want0, paper) < 3 ? [e.art.C.ink, e.art.C.d, e.art.C.paper, '#2a1a0c'].reduce((a, b) => (contrast(b, paper) > contrast(a, paper) ? b : a)) : want0;
  g.save();
  g.letterSpacing = '0px';
  const f = fit(g, words || ' ', { font, size: Math.min(220, l.size ?? 168), min: 60, maxW: 1060, maxLines: 5, maxH: 640, lead: 1.1 });
  g.restore();
  const total = f.lines.join('').length;
  const shown = l.write && !e.still ? Math.floor(clamp((e.t - 0.1) / Math.max(1, e.dur * 0.5)) * total * 1.02 + (e.first ? total * 0.12 : 0)) : total;
  const solid = e.three && (!slug || cutOf(d, slug) || (!realOf(d, slug).length && e.three.has(slug)));
  if (l.look !== '2d' && solid) {
    if (slug) photo3(e, [slug]);
    e.three.note(g, r, { slug, lines: f.lines, size: Math.round(f.size), shown, font, ink: inkC, paper, edge: rim, pose: l.pose, t: e.still ? 99 : e.t, p: e.p, pieceAt: e.dur * 0.6, alpha: e.alpha, shadow: l.shadow ?? 0.24, roll: ((l.rot ?? 0) * -Math.PI) / 180 });
    return;
  }
  // Flat: the card, and the piece under it.
  const cw = r.w * (slug ? 0.92 : 1), k = cw / 1300, ch = Math.min(r.h * (slug ? 0.58 : 1), Math.max(560 * k * 1.15, (f.h + 300) * k)), x = r.x + (r.w - cw) / 2;
  const c = slug ? aPiece(d, slug) : null;
  g.save();
  g.globalAlpha *= e.alpha;
  turnAbout(g, l, r);
  if (c) { const q = e.still ? 1 : ease((e.t - Math.max(0.2, e.dur * 0.6)) / 0.8); place(g, c, r.x + r.w * 0.17, r.y + ch + 10 * e.u + (1 - q) * 80 * e.u, r.w * 0.66, r.h - ch - 20 * e.u, { alpha: clamp(q) * e.alpha }); }
  g.translate(x + cw / 2, r.y + ch / 2);
  g.rotate(-0.018);
  g.shadowColor = 'rgba(48,45,40,.2)';
  g.shadowBlur = 60 * e.u;
  g.shadowOffsetY = 22 * e.u;
  g.fillStyle = paper;
  g.beginPath();
  g.roundRect(-cw / 2, -ch / 2, cw, ch, 10 * e.u);
  g.fill();
  g.shadowColor = 'transparent';
  g.strokeStyle = rim;
  g.lineWidth = 2 * e.u;
  g.beginPath();
  g.roundRect(-cw / 2 + 26 * e.u, -ch / 2 + 26 * e.u, cw - 52 * e.u, ch - 52 * e.u, 6 * e.u);
  g.stroke();
  g.font = font(f.size * k);
  g.fillStyle = inkC;
  let left = shown;
  f.lines.forEach((ln, i) => { g.fillText(ln.slice(0, Math.max(0, left)), -cw / 2 + 110 * k, (-f.h / 2 + f.size * 0.8 + i * f.lead) * k); left -= ln.length; });
  g.restore();
};

D.shape = (g, l, r, e) => {
  const K = e.art;
  if (K && l.shape === 'rect' && !l.stroke && l.fill !== 'none' && !l.plain && r.w > 120 * e.u && r.h > 100 * e.u) {
    const c = ink(e.doc, e.d, l.fill), tone = K.s.dark && l.fill === 'forest' ? K.C.ground2 : c;
    // A ground of its own is the style's ground again; a tile or a half is the style's plate.
    if (r.w >= e.w * 0.99 && r.h >= e.h * 0.95) { g.save(); g.globalAlpha *= e.alpha; back(g, { ...K, ground: tone, calm: tone, n: K.n + 1 + (hash(l.id) % 3) }); g.restore(); return; }
    const half = !l.radius, m = half ? 16 * e.u : 0;
    g.save();
    g.globalAlpha *= e.alpha / (half ? 1 : Math.max(0.001, l.op ?? 1));
    turnAbout(g, l, r);
    tile(g, { x: r.x + m, y: r.y + m, w: r.w - m * 2, h: r.h - m * 2 }, K.s.shape.kind, { u: e.u, C: K.C, fill: tone, radius: l.radius ?? 26 });
    g.restore();
    return;
  }
  g.save();
  g.globalAlpha *= e.alpha;
  turnAbout(g, l, r);
  g.beginPath();
  if (l.shape === 'ellipse') g.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, 7);
  else if (l.shape === 'line') { g.moveTo(r.x, r.y + r.h / 2); g.lineTo(r.x + r.w, r.y + r.h / 2); } else if (l.radius) g.roundRect(r.x, r.y, r.w, r.h, Math.min(l.radius * e.u, r.w / 2, r.h / 2)); else g.rect(r.x, r.y, r.w, r.h);
  if (l.shape === 'line') {
    g.strokeStyle = ink(e.doc, e.d, l.fill);
    g.lineWidth = Math.max(1, (l.width ?? 3) * e.u);
    g.lineCap = 'round';
    g.stroke();
  } else {
    if (l.fill !== 'none') { g.fillStyle = ink(e.doc, e.d, l.fill); g.fill(); }
    if (l.stroke) { g.strokeStyle = ink(e.doc, e.d, l.stroke); g.lineWidth = Math.max(1, (l.width ?? 3) * e.u); g.stroke(); }
  }
  g.restore();
};

D.text = (g, l, r, e, rects) => {
  const q = rects.get(l.id), f = q.f;
  if (!f) return;
  const { doc, d, u } = e, font = cssFont(doc, d, l), K = e.art;
  let color = ink(doc, d, l.color ?? 'ink'), lines = f.lines;
  const type = l.in?.type ?? 'none';
  if (type === 'guess' && !e.still) {
    const reveal = clamp((e.t - e.dur * (l.in.at ?? 0.42)) / 0.5);
    if (reveal < 1) lines = lines.map((ln) => [...ln].map((ch, i) => (/\d/.test(ch) && reveal < (i + 1) / ln.length ? '?' : ch)).join(''));
  }
  const k = type === 'lines' || type === 'type' ? 1 : e.alpha;
  g.save();
  g.globalAlpha *= clamp(type === 'lines' || type === 'type' ? leave(l, e) * (l.op ?? 1) : k);
  turnAbout(g, l, r);
  const pad = (q.pad ?? 0) * u;
  if (l.back) {
    g.fillStyle = ink(doc, d, l.back);
    g.beginPath();
    g.roundRect(r.x, r.y, r.w, r.h, Math.min(16 * u, r.h / 2));
    g.fill();
  }
  let fx = l.fx && l.fx !== 'none' ? l.fx : null, seen = null;
  if (K) {
    // A style may put anything behind the words: they keep to a colour that reads there.
    const w = Math.min(r.w, inkWidth(g, doc, d, l, f) * u), tx = l.align === 'center' ? r.x + (r.w - w) / 2 : l.align === 'right' ? r.x + r.w - w : r.x;
    const own = ['foil', 'chrome', 'brass', 'retro', 'cut', 'hard', 'wave', 'inflate', 'block', 'glitch', 'neon'].includes(fx);
    seen = readable(g, { x: tx, y: r.y, w, h: r.h }, color, K.C, f.size > 60 ? 3 : 4.2, `${K.id}${doc.style.tone ?? ''}${e.sc.id}${l.id}${K.ground}${color}${Math.round(tx / u)},${Math.round(r.y / u)},${Math.round(w / u)}|${JSON.stringify(e.sc.bg)}`);
    if (!l.back) color = seen.color;
    // Gold on cream can't be read: there it's plain.
    const metal = { foil: '#d8a850', brass: '#d9a441', chrome: '#dfe6f5', retro: K.C.a, neon: K.C.paper }[fx];
    if (metal && contrast(metal, seen.mean) < 2.2) fx = null;
    if (seen.plate && !l.back && !own && l.id !== 'logo') { g.fillStyle = contrast(color, K.C.panel) > contrast(color, K.ground) ? K.C.panel : K.ground; g.globalAlpha *= 0.92; g.beginPath(); g.roundRect(tx - 18 * u, r.y - 10 * u, w + 36 * u, r.h + 18 * u, 14 * u); g.fill(); g.globalAlpha /= 0.92; }
  }
  const pal = K?.C ?? { ink: ink(doc, d, 'ink'), paper: '#fffdf8', a: ink(doc, d, 'forest'), b: ink(doc, d, 'gold'), c: ink(doc, d, 'blush'), d: ink(doc, d, 'muted') };
  // Bold lettering takes a colour of the style that reads on what is really behind it, varied from post to post.
  const under = seen?.mean ?? K?.ground ?? '#f4f0e6', turn = (list, k) => list.map((v, i, a) => a[(i + k) % a.length]);
  const clear = (list, need) => list.find((v) => contrast(v, under) >= need) ?? list.reduce((x, y) => (contrast(y, under) > contrast(x, under) ? y : x));
  const how = fx ? { css: font(f.size * u), size: f.size * u, track: (l.track ?? 0) * u, align: l.align, fx, C: pal, t: e.t, still: e.still, color: fx === 'inflate' || fx === 'block' ? clear(turn([pal.a, pal.c, pal.d, pal.b], K?.n ?? 0), 2.6) : color, bright: clear(turn([pal.paper, pal.b, pal.c, pal.d], (K?.n ?? 0) + 1), 3), accents: [pal.a, pal.c, pal.b, pal.d].filter((v) => contrast(v, '#fffdf6') > 1.4) } : null;
  g.font = font(f.size * u);
  g.letterSpacing = `${(l.track ?? 0) * u}px`;
  g.fillStyle = color;
  g.textBaseline = 'alphabetic';
  g.textAlign = l.align ?? 'left';
  if (l.shadow) { g.shadowColor = `rgba(10,8,6,${l.shadow})`; g.shadowBlur = 26 * u; }
  const x = (l.align === 'center' ? r.x + r.w / 2 + ((l.track ?? 0) * u) / 2 : l.align === 'right' ? r.x + r.w - pad : r.x + pad);
  const grow = type === 'guess' && !e.still ? 1 + 0.05 * Math.max(0, 1 - Math.max(0, e.t - e.dur * (l.in.at ?? 0.42) - 0.5) * 4) * (e.t > e.dur * (l.in.at ?? 0.42) + 0.5 ? 1 : 0) : 1;
  const total = lines.join('').length;
  let left = type === 'type' && !e.still ? Math.floor(clamp((e.t - (l.in.at ?? 0)) / (l.in.dur ?? Math.max(0.8, total * 0.05))) * total) : Infinity;
  const reveal = type === 'lines' && !e.still ? ease((e.t - (l.in.at ?? 0.1)) / (l.in.dur ?? 0.65)) * 1.0001 : 1;
  lines.forEach((ln, i) => {
    const o = type === 'lines' ? clamp(reveal * lines.length - i) : 1;
    if (o <= 0) return;
    const part = left === Infinity ? ln : ln.slice(0, Math.max(0, left));
    left -= ln.length;
    g.save();
    g.globalAlpha *= o;
    const y = r.y + pad + (f.size * 0.8 + i * f.lead) * u + (1 - o) * 26 * u;
    if (grow !== 1) { g.translate(x, y); g.scale(grow, grow); g.translate(-x, -y); }
    if (how && part) letters(g, part, x - (l.align === 'center' ? ((l.track ?? 0) * u) / 2 : 0), y, { ...how, text: part }); else g.fillText(part, x, y);
    g.restore();
  });
  g.restore();
};

D.list = (g, l, r, e) => {
  const { doc, d, u } = e, font = cssFont(doc, d, { font: l.font ?? 'body', weight: l.weight ?? 400, italic: l.italic }), row = (l.row ?? 132) * u;
  (l.items ?? []).forEach((item, i) => {
    const k = (e.still || !l.in || l.in.type === 'none' ? 1 : ease((e.t - (l.in.at ?? 0.25) - i * 0.18) / 0.55)) * e.gone;
    if (k <= 0) return;
    g.save();
    g.globalAlpha *= (l.op ?? 1) * k;
    if (l.rule !== 'none') { g.save(); g.globalAlpha *= 0.5; g.fillStyle = ink(doc, d, l.rule ?? l.color ?? 'ink'); g.fillRect(r.x, r.y + i * row, r.w * k, 2 * u); g.restore(); }
    let size = (l.size ?? 48) * u;
    const t = say(item, doc, d, l);
    g.font = font(size);
    while (size > 14 && g.measureText(t).width > r.w) g.font = font((size -= 1));
    g.fillStyle = e.art ? readable(g, { x: r.x, y: r.y + i * row + row * 0.2, w: Math.min(r.w, g.measureText(t).width), h: row * 0.6 }, ink(doc, d, l.color ?? 'ink'), e.art.C, 4, `${e.art.id}${doc.style.tone ?? ''}${e.sc.id}${l.id}${i}${e.art.ground}${Math.round(r.y / u)}`).color : ink(doc, d, l.color ?? 'ink');
    g.textAlign = l.align ?? 'left';
    g.fillText(t, l.align === 'center' ? r.x + r.w / 2 : l.align === 'right' ? r.x + r.w : r.x, r.y + i * row + row * 0.636);
    g.restore();
  });
};

D.chat = (g, l, r, e, rects) => {
  const { doc, d, u } = e, c = rects.get(l.id).chat;
  const step = e.still ? 0 : (e.dur - 0.9) / Math.max(1, c.rows.length);
  const mine = ink(doc, d, l.mine ?? 'forest'), theirs = ink(doc, d, l.theirs ?? 'white');
  let y = r.y;
  g.save();
  g.globalAlpha *= e.gone * (l.op ?? 1);
  c.rows.forEach((m, i) => {
    const when = i * step, w = m.w * u, h = m.h * u, fill = m.me ? mine : theirs;
    const k = e.still || (e.first && i === 0) ? 1 : ease((e.t - when) / 0.32);
    const x = m.me ? r.x + r.w - w : r.x;
    if (!m.me && !e.still && e.t > when - step * 0.45 && e.t < when) {
      g.fillStyle = theirs;
      g.beginPath();
      g.roundRect(r.x, y, 150 * u, 92 * u, 46 * u);
      g.fill();
      for (let j = 0; j < 3; j++) {
        g.save();
        g.globalAlpha *= 0.35 + 0.5 * Math.max(0, Math.sin(e.t * 9 - j));
        g.fillStyle = ink(doc, d, 'muted');
        g.beginPath();
        g.arc(r.x + (46 + j * 29) * u, y + 46 * u, 9 * u, 0, 7);
        g.fill();
        g.restore();
      }
    }
    if (k > 0) {
      g.save();
      g.globalAlpha *= clamp(k);
      g.translate(0, (1 - k) * 34 * u);
      g.fillStyle = fill;
      g.beginPath();
      g.roundRect(x, y, w, h, Math.min(46 * u, h / 2));
      g.fill();
      g.fillStyle = bright(fill) < 0.5 ? ink(doc, d, 'parchment') : ink(doc, d, 'ink');
      g.font = c.font.replace(/[\d.]+px/, `${c.size * u}px`);
      g.textAlign = 'left';
      g.letterSpacing = '0px';
      m.ls.forEach((ln, j) => g.fillText(ln, x + c.padX * u, y + c.padY * u + c.size * 0.95 * u + j * c.size * 1.22 * u));
      g.restore();
    }
    y += (m.h + c.gap) * u;
  });
  g.restore();
};

D.arrow = (g, l, r, e) => {
  const y = r.y + r.h / 2, x = r.x + r.w, u = e.u;
  g.save();
  g.globalAlpha *= e.alpha;
  turnAbout(g, l, r);
  g.strokeStyle = ink(e.doc, e.d, l.color ?? 'forest');
  g.lineWidth = 3 * u;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(r.x, y);
  g.lineTo(x, y);
  g.moveTo(x - 16 * u, y - 13 * u);
  g.lineTo(x, y);
  g.lineTo(x - 16 * u, y + 13 * u);
  g.stroke();
  g.restore();
};

/**
 * Draws a scene. o: { w, h, d, t, dur, still, first, three, n, clean, skip }.
 * skip: a layer's id to leave out (being typed into). Returns the boxes.
 */
export function drawScene(g, doc, sc, o) {
  const u = o.w / 1080;
  const base = { ...o, doc, sc, u, gone: 1 };
  g.save();
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.filter = 'none';
  g.imageSmoothingQuality = 'high';
  g.textBaseline = 'alphabetic';
  g.letterSpacing = '0px';
  const rects = layout(g, doc, sc, o.d), layers = sc.layers.map((l) => dress(doc, l));
  base.art = artOf(g, doc, sc, o, u, rects, layers);
  if (base.art && sc.art !== false && (sc.bg?.type ?? 'color') !== 'image' && sc.bg?.type !== 'cloth') back(g, base.art); else drawBg(g, sc, base);
  for (const l of layers) {
    if (l.hide || l.id === o.skip) continue;
    const q = rects.get(l.id);
    if (!q || !D[l.type]) continue;
    // Some layers are only there for part of the scene.
    let tl = o.t, dur = o.dur, p = o.still ? 0.5 : clamp(o.t / o.dur);
    if (l.span) {
      const [a, b] = l.span, len = Math.max(0.2, o.dur - OVERLAP);
      if (o.still) { if (a > 0.001 && !o.allSpans) continue; } else {
        const x = o.t / len;
        if (x < a || (x >= b && b < 0.999)) continue;
        tl = o.t - a * len;
        dur = (b - a) * len;
        p = clamp(tl / dur);
      }
    }
    const k = ease(come(l, o)), gone = leave(l, o);
    if (k <= 0 && l.in?.type !== 'lines' && l.in?.type !== 'type' && l.in?.type !== 'guess' && l.type !== 'list') continue;
    const r = at(q, u), kind = o.still ? 'none' : l.in?.type;
    const e = { ...base, p, tl, spanDur: dur, gone, alpha: (kind && !['none', 'lines', 'type', 'guess'].includes(kind) ? clamp(k) : 1) * (l.op ?? 1) * gone };
    g.save();
    if (kind && k < 1) {
      if (kind === 'rise') g.translate(0, (1 - k) * 70 * u);
      if (kind === 'drop') g.translate(0, (k - 1) * 220 * u);
      if (kind === 'left') g.translate((k - 1) * 160 * u, 0);
      if (kind === 'right') g.translate((1 - k) * 160 * u, 0);
      if (kind === 'pop') { g.translate(r.x + r.w / 2, r.y + r.h / 2); g.scale(0.93 + 0.07 * k, 0.93 + 0.07 * k); g.translate(-r.x - r.w / 2, -r.y - r.h / 2); }
    }
    if (!o.still && l.out && gone < 1) {
      if (l.out.type === 'left') g.translate((gone - 1) * 160 * u, 0);
      if (l.out.type === 'right') g.translate((1 - gone) * 160 * u, 0);
      if (l.out.type === 'drop') g.translate(0, (1 - gone) * 220 * u);
    }
    try { D[l.type](g, l, r, e, rects); } catch (err) { console.error(l.type, l.id, err); }
    g.restore();
  }
  if (base.art && sc.art !== false) over(g, base.art);
  g.restore();
  return rects;
}

/** One finished picture. */
export const still = (g, doc, i, { w, h, d, three = null, ...o }) => drawScene(g, doc, doc.scenes[i], { w, h, d, three, still: true, first: i === 0, t: 0, dur: 4, n: i, ...o });

/** Moves the clips in view to where they are at `t`. */
export async function seek(doc, tl, t, d) {
  const jobs = [];
  for (const shot of tl.shots) {
    const now = t - shot.at;
    if (now < 0 || now > shot.dur) continue;
    for (const [src] of clipsOf(doc, shot.s, d)) {
      const el = got.get(`m:${src}`);
      if (!el || !el.duration) continue;
      const to = now % Math.max(0.1, el.duration - 0.05);
      if (Math.abs(el.currentTime - to) > 0.005) jobs.push(new Promise((ok) => { el.onseeked = ok; el.currentTime = to; setTimeout(ok, 1500); }));
    }
  }
  await Promise.all(jobs);
}
const clipsOf = (doc, sc, d) => {
  const out = [];
  if (isClip(sc.bg?.src)) out.push([sc.bg.src]);
  for (const l of sc.layers) {
    if (isClip(l.src)) out.push([l.src]);
    if (l.type === 'piece') for (const m of realOf(d, doc.slots[l.slot])) if (m.clip) out.push([m.src]);
  }
  return out;
};
export const hasClips = (doc, d) => doc.scenes.some((sc) => clipsOf(doc, sc, d).length);

let layer;
/** A reel's frame at `t` seconds. three: the live 3D stage, when there is one. */
export function frame(g, doc, tl, t, { w, h, d, three = null }) {
  const i = Math.max(0, tl.shots.findLastIndex((x) => t >= x.at));
  const one = (n, ctx) => {
    const shot = tl.shots[n];
    return drawScene(ctx, doc, shot.s, { w, h, d, three, t: t - shot.at, dur: shot.dur, first: n === 0, n });
  };
  const st = styleOf(doc), own = tl.shots[i].s.trans ?? 'slide', since = t - tl.shots[i].at, trans = st && own === 'slide' ? st.trans[i % st.trans.length] : own;
  if (i === 0 || since >= OVERLAP || trans === 'cut') return one(i, g);
  one(i - 1, g);
  layer ??= document.createElement('canvas');
  if (layer.width !== w || layer.height !== h) { layer.width = w; layer.height = h; }
  const lg = layer.getContext('2d');
  lg.clearRect(0, 0, w, h);
  one(i, lg);
  const p = inOut(clamp(since / OVERLAP));
  g.save();
  if (trans === 'fade') { g.globalAlpha = p; g.drawImage(layer, 0, 0); } else if (trans === 'zoom') {
    g.globalAlpha = p;
    const s = 1.14 - 0.14 * p;
    g.drawImage(layer, (w - w * s) / 2, (h - h * s) / 2, w * s, h * s);
  } else {
    g.shadowColor = 'rgba(30,26,20,.25)';
    g.shadowBlur = 60 * (w / 1080);
    if (trans === 'left') g.drawImage(layer, Math.round((1 - p) * w), 0); else g.drawImage(layer, 0, Math.round((1 - p) * h));
  }
  g.restore();
  return undefined;
}
/** When a reel's first scene looks finished, for its cover (part of the scene). */
export const coverAt = (sc) => (sc.layers.some((l) => l.span) ? 0.12 : sc.layers.some((l) => l.type === 'card' || l.type === 'group') ? 0.92 : sc.layers.some((l) => l.type === 'chat') ? null : sc.layers.filter((l) => l.type === 'piece').length > 2 ? 0.8 : 0.5);
export { OVERLAP, coverRect };
