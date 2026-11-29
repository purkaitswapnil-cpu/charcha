// Small controls the editor and the brand settings share: pop-ups, numbers, colours, fonts, pieces, pictures.
import { inr, photo, priced } from '/shared/data.js';
import { FONTS, PALETTE } from '/shared/doc.js';
import { addFonts, ink } from '/engine/layers.js';
import { build } from '/shared/formats.js';
import { style } from '/shared/styles.js';
import { app, btn, call, h, icon, post, start, thumb, toast, tryIt, upload } from './core.js';
import { ST, studioPanel } from './studio.js';

/* ------------------------------ pop-ups ------------------------------ */

let open = null;
export function closePop() {
  const p = open;
  open = null;
  p?.el.remove();
  p?.after?.();
}
/** Shows something beside a button, inside the open sheet. */
export function pop(anchor, content, { width = 340, after, wide = false } = {}) {
  closePop();
  const el = h('div', { class: `pop ${wide ? 'wide' : ''}`, style: wide ? '' : `width:${width}px`, role: 'dialog' }, content);
  const root = anchor?.closest?.('dialog') ?? document.querySelector('dialog[open]') ?? document.body;
  root.append(el);
  open = { el, after, anchor };
  if (!wide) {
    const a = anchor.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    const w = Math.min(width, W - 16), hh = Math.min(el.offsetHeight, H - 16);
    let x = Math.min(W - w - 8, Math.max(8, a.left + a.width / 2 - w / 2)), y = a.bottom + 8;
    if (y + hh > H - 8) y = Math.max(8, a.top - hh - 8);
    if (y < a.bottom && y + hh > a.top) { x = a.left - w - 10 > 8 ? a.left - w - 10 : Math.min(W - w - 8, a.right + 10); y = Math.max(8, Math.min(H - hh - 8, a.top)); }
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.maxHeight = `${H - y - 8}px`;
  }
  return el;
}
addEventListener('pointerdown', (e) => { if (open && !open.el.contains(e.target) && !open.anchor?.contains?.(e.target)) closePop(); }, true);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && open && !document.querySelector('dialog[open]')) closePop(); });
export const popOpen = () => Boolean(open);

/* ------------------------------ numbers and choices ------------------------------ */

/** A slider and a box. on(value, done): done is false while it's being dragged. */
export function num(label, value, { min = 0, max = 100, step = 1, def } = {}, on) {
  const show = (v) => (step < 1 ? Number(v).toFixed(step < 0.1 ? 2 : 1).replace(/\.?0+$/, '') : String(Math.round(v)));
  const r = h('input', { type: 'range', min, max, step, value, 'aria-label': label, oninput: () => { n.value = show(r.value); on(Number(r.value), false); }, onchange: () => on(Number(r.value), true) });
  const n = h('input', { type: 'number', class: 'n', step, value: show(value), 'aria-label': label, onchange: () => { const v = Number(n.value); if (Number.isFinite(v)) { r.value = v; on(v, true); } } });
  return h('label', { class: 'num', ondblclick: (e) => { if (def !== undefined && e.target === e.currentTarget.firstChild) { r.value = def; n.value = show(def); on(def, true); } } }, h('span', {}, label), r, n);
}
/** Two values: where it starts and where it ends. */
export function two(label, pair, opt, on) {
  return h('div', { class: 'two2' }, num(label, pair[0], opt, (v, done) => on(0, v, done)), num('→', pair[1], opt, (v, done) => on(1, v, done)));
}
export const choose = (label, options, value, on) => h('label', { class: 'f' }, label, h('select', { onchange: (e) => on(e.target.value) }, options.map(([v, l]) => h('option', { value: v, selected: v === value }, l))));
export const chips = (options, value, on) => h('div', { class: 'chips' }, options.map(([v, l]) => h('button', { class: v === value ? 'on' : '', 'aria-pressed': String(v === value), onclick: () => on(v) }, l)));
export const check = (label, value, on) => h('label', { class: 'ck' }, h('input', { type: 'checkbox', checked: value, onchange: (e) => on(e.target.checked) }), label);
export const tools = (list) => h('div', { class: 'tools' }, list.filter(Boolean).map(([ic, name, on, active, off]) => h('button', { class: active ? 'on' : '', title: name, 'aria-label': name, disabled: off, onclick: on }, icon(ic))));
export const part = (title, ...kids) => h('section', { class: 'part' }, title ? h('h3', {}, title) : null, ...kids.flat().filter(Boolean));

/* ------------------------------ colours ------------------------------ */

/** The brand's colours and any other. */
export function colours(label, doc, value, on, { none = false } = {}) {
  const hex = value && value !== 'none' ? ink(doc, app.d, value).slice(0, 7) : '#000000';
  const own = h('input', { type: 'color', value: hex, 'aria-label': `${label}: any colour`, oninput: (e) => on(e.target.value, false), onchange: (e) => on(e.target.value, true) });
  return h('div', { class: 'f' }, label ? h('span', {}, label) : null, h('div', { class: 'cols' },
    none ? h('button', { class: `no ${!value || value === 'none' ? 'on' : ''}`, title: 'None', 'aria-label': 'None', onclick: () => on('none', true) }, icon('x')) : null,
    Object.keys(PALETTE).map((k) => h('button', { class: value === k ? 'on' : '', style: `background:${ink(doc, app.d, k)}`, title: k, 'aria-label': k, onclick: () => on(k, true) })),
    h('span', { class: `any ${value && value[0] === '#' ? 'on' : ''}`, style: value && value[0] === '#' ? `background:${hex}` : '', title: 'Any colour' }, own)));
}

/* ------------------------------ fonts ------------------------------ */

const WINDOWS = ['Aptos', 'Arial', 'Arial Narrow', 'Bahnschrift', 'Baskerville Old Face', 'Bell MT', 'Bodoni MT', 'Book Antiqua', 'Bookman Old Style', 'Bradley Hand ITC', 'Brush Script MT', 'Calibri', 'Calibri Light', 'Californian FB', 'Cambria', 'Candara', 'Centaur', 'Century', 'Century Gothic', 'Century Schoolbook', 'Cochin', 'Comic Sans MS', 'Consolas', 'Constantia', 'Cooper Black', 'Copperplate Gothic Light', 'Corbel', 'Courier New', 'Didot', 'Edwardian Script ITC', 'Elephant', 'Footlight MT Light', 'Franklin Gothic Medium', 'French Script MT', 'Gabriola', 'Garamond', 'Georgia', 'Gill Sans MT', 'Gloucester MT Extra Condensed', 'Goudy Old Style', 'High Tower Text', 'Impact', 'Ink Free', 'Kristen ITC', 'Kunstler Script', 'Lucida Bright', 'Lucida Calligraphy', 'Lucida Fax', 'Lucida Handwriting', 'Lucida Sans', 'Maiandra GD', 'Mistral', 'Modern No. 20', 'Monotype Corsiva', 'Nirmala UI', 'Palatino Linotype', 'Papyrus', 'Perpetua', 'Poor Richard', 'Pristina', 'Rage Italic', 'Rockwell', 'Segoe Print', 'Segoe Script', 'Segoe UI', 'Segoe UI Light', 'Segoe UI Semibold', 'Sitka Banner', 'Sitka Text', 'Tahoma', 'Tempus Sans ITC', 'Times New Roman', 'Trebuchet MS', 'Tw Cen MT', 'Verdana', 'Vivaldi', 'Vladimir Script', 'Yu Gothic', 'Yu Mincho'];
let found = null;
/** Fonts this laptop has, the owner's own first. */
export function fontList() {
  if (!found) {
    const g = document.createElement('canvas').getContext('2d'), T = 'mmMWwil1IO0₹gjQ@&';
    const wide = (f) => { g.font = `72px ${f}`; return g.measureText(T).width; };
    const base = { monospace: wide('monospace'), serif: wide('serif'), 'sans-serif': wide('sans-serif') };
    found = WINDOWS.filter((f) => Object.entries(base).some(([b, w]) => Math.abs(wide(`"${f}", ${b}`) - w) > 0.5));
  }
  return [...(app.d.fonts ?? []).map((f) => f.family), FONTS.head, FONTS.body, ...found].filter((f, i, a) => a.indexOf(f) === i);
}
/** A font's name, set in itself; opens the list. brand: offer the brand's two as themselves. */
export function fonts(label, value, on, { brand = true, shown } = {}) {
  const name = value === 'head' ? `Headings · ${shown('head')}` : value === 'body' ? `Text · ${shown('body')}` : value;
  const css = value === 'head' || value === 'body' ? shown(value) : value;
  const b = h('button', { class: 'fontb', style: `font-family:"${css}"`, onclick: () => {
    const own = new Set((app.d.fonts ?? []).map((f) => f.family));
    const row = (v, l, f) => h('button', { class: `fontr ${v === value ? 'on' : ''}`, style: `font-family:"${f}"`, onclick: () => { closePop(); on(v); } }, l, own.has(v) ? h('span', { class: 'del', title: 'Remove font', onclick: async (e) => { e.stopPropagation(); if (confirm(`Remove ${v}?`)) { await tryIt(() => post('font-delete', { family: v })); await start(); closePop(); } } }, icon('x')) : null);
    const file = h('input', { type: 'file', accept: '.ttf,.otf,.woff,.woff2', hidden: true, multiple: true, onchange: async (e) => {
      let last = null;
      for (const f of e.target.files) { const r = await tryIt(() => upload('font', f)); if (r) { last = r.family; app.d.fonts = r.fonts; addFonts(r.fonts); } }
      if (last) { closePop(); on(last); }
    } });
    const list = h('div', { class: 'fontl' });
    const paint = (q = '') => list.replaceChildren(
      ...(brand && !q ? [row('head', `Headings · ${shown('head')}`, shown('head')), row('body', `Text · ${shown('body')}`, shown('body')), h('hr')] : []),
      ...fontList().filter((f) => f.toLowerCase().includes(q)).map((f) => row(f, f, f)));
    paint();
    pop(b, h('div', { class: 'col' }, h('div', { class: 'row', style: 'flex-wrap:nowrap' }, h('input', { type: 'text', placeholder: 'Find', 'aria-label': 'Find a font', oninput: (e) => paint(e.target.value.trim().toLowerCase()) }), btn('', 'plus', () => file.click(), '', { name: 'Add a font file' })), list, file), { width: 300 });
  } }, name);
  return h('div', { class: 'f' }, label ? h('span', {}, label) : null, b);
}

/** A sample of a style, on a piece. */
export const styleThumb = (id, { slug, tone, w = 104 } = {}) => thumb(() => build({ id: 'style-sample', kind: 'post', format: 'macro', date: app.state.today, params: { slug: slug ?? 'amber-sandhya-hoops' }, texts: { title: style(id)?.name ?? 'Winniee' }, caption: null, look: id === 'brand' ? undefined : id, tone }, app.d, app.state.settings).doc, w);

/* ------------------------------ pieces ------------------------------ */

/** All pieces; picking one hands back its name. */
export function pieceGrid(value, on) {
  return h('div', { class: 'pgrid' }, app.d.live.map((p) => h('button', { class: p.slug === value ? 'on' : '', title: priced(p), onclick: () => on(p.slug) }, h('img', { src: cover1(p.slug), alt: '', loading: 'lazy' }), h('span', {}, p.name), h('span', { class: 'soft' }, p.design ? (p.pictures === 'reference' ? 'Reference' : 'Design') : inr(p.price)))));
}
export const cover1 = (slug) => { const r = app.d.real?.[slug]?.[0]; return r ? (r.clip ? r.poster : r.cut?.png ?? r.src) : photo.thumb(slug); };

/* ------------------------------ pictures ------------------------------ */

const isClip = (s) => /\.(mp4|webm)$/i.test(s ?? '');
const face = (m) => (typeof m === 'string' ? m : m.poster ?? m.src);
/** Every picture there is, for a piece or at large. on({ src, clip }). */
export async function library(anchor, { slug = null, value = null, on, clips = true }) {
  const [shots, media] = await Promise.all([call('GET', 'shots'), call('GET', 'media')]);
  const body = h('div', { class: 'col' });
  const take = (m) => { closePop(); on(typeof m === 'string' ? { src: m, clip: isClip(m) } : m); };
  const tile = (m, del) => h('div', { class: 'lt' }, h('button', { class: (typeof m === 'string' ? m : m.src) === value ? 'on' : '', onclick: () => take(m) }, h('img', { src: face(m), alt: '', loading: 'lazy' }), m.clip ? h('span', { class: 'k' }, icon('play')) : null), del ? h('button', { class: 'x', 'aria-label': 'Delete', onclick: async () => { if (confirm('Delete it?')) { const r = await tryIt(() => post('media-delete', { src: m.src })); if (r) { closePop(); library(anchor, { slug, value, on, clips }); } } } }, icon('x')) : null);
  const group = (title, list, del) => (list.length ? part(title, h('div', { class: 'lib' }, list.map((m) => tile(m, del)))) : null);
  const file = h('input', { type: 'file', hidden: true, multiple: true, accept: clips ? 'image/*,video/*' : 'image/*', onchange: async (e) => {
    let last = null;
    for (const f of e.target.files) { toast('Adding…'); last = (await tryIt(() => upload('media', f))) ?? last; }
    if (last) take(last);
  } });
  const shot = (n) => `/shots/${n}`;
  const p = slug ? app.d.piece(slug) : null;
  const mine = slug ? shots.filter((n) => n.startsWith(`${slug}-`)) : [];
  body.append(...[
    h('div', { class: 'row' }, btn('Upload', 'plus', () => file.click(), 'go'), slug ? btn('Shoot one', 'studio', () => shootFor(slug, take)) : null, file),
    p ? group(p.name, [...mine.map(shot), ...(app.d.real?.[slug] ?? []), ...(p.design ? photo.all(slug) : [...['detail', 'styled'].map((k) => `/w/images/products/${slug}/${k}.webp`), ...(p.worn ? [`/w/images/model/on-her/${slug}.webp`] : [])])]) : null,
    group('My pictures', media, true),
    group('Studio', shots.filter((n) => !mine.includes(n)).map(shot)),
    group('Real', Object.entries(app.d.real ?? {}).filter(([s]) => s !== slug).flatMap(([, l]) => l)),
  ].filter(Boolean));
  pop(anchor, body, { width: 460 });
}
/** The studio, for one piece, in a window of its own. */
export function shootFor(slug, on) {
  ST.slug = slug;
  pop(document.querySelector('dialog[open]') ?? document.body, h('div', { class: 'col' }, h('div', { class: 'row' }, h('h2', { style: 'margin-right:auto' }, 'Studio'), btn('', 'x', closePop, '', { name: 'Close' })), studioPanel({ pick: false, label: 'Shoot and use', onShot: (src) => { closePop(); on({ src, clip: false, keep: ST.backdrop !== 'none' }); } })), { wide: true });
}
