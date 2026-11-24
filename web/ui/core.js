// Shared pieces of the app: elements, calls to the server, icons, live pictures.
import { index } from '/shared/data.js';
import { build } from '/shared/formats.js';
import { loadFonts } from '/engine/draw.js';
import { FPS, addFonts, cutting, forget, prepare, still } from '/engine/layers.js';
import { PATHS } from './icons.js';

export const app = { state: null, d: null, view: 'today', go: () => {}, refresh: () => {} };

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && k !== 'list' && typeof v !== 'object') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false).map((x) => (x instanceof Node ? x : String(x))));
  return el;
}

export const icon = (n) => h('span', { style: 'line-height:0', html: `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[n]}"/></svg>` });
export const btn = (label, ic, onclick, cls = '', props = {}) => h('button', { class: `btn ${cls} ${label ? '' : 'ic'}`, onclick, title: props.title ?? (label ? null : props.name), 'aria-label': label ? null : props.name, ...props }, ic && icon(ic), label);
export const seg = (options, value, onpick) => h('div', { class: 'seg', role: 'group' }, options.map(([v, l]) => h('button', { class: v === value ? 'on' : '', 'aria-pressed': String(v === value), onclick: () => onpick(v) }, l)));
export const toggle = (on, onpick, name) => h('button', { class: `sw1 ${on ? 'on' : ''}`, role: 'switch', 'aria-checked': String(on), 'aria-label': name, onclick: () => onpick(!on) });

export function toast(text, bad) {
  const t = h('div', { class: bad ? 'bad' : '' }, text);
  document.getElementById('toasts').append(t);
  setTimeout(() => t.remove(), bad ? 6000 : 2600);
}

export async function call(method, path, body) {
  const res = await fetch(`/api/${path}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (res.headers.get('content-type') === 'application/zip') return { blob: await res.blob(), name: res.headers.get('content-disposition')?.match(/"(.+)"/)?.[1] ?? 'winniee.zip' };
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? res.status);
  return json;
}
/** Runs something, says what went wrong if it does. */
export async function tryIt(fn, el) {
  if (el) el.disabled = true;
  try {
    return await fn();
  } catch (e) {
    toast(e.message, true);
  } finally {
    if (el) el.disabled = false;
  }
}
export const post = (path, body) => call('POST', path, body ?? {});
/** A picture's cut-out, made if it isn't yet. */
export const cutOut = (src) => call('GET', `cut?src=${encodeURIComponent(src)}`);
cutting.ask = cutOut;
export function save({ blob, name }) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
export async function copy(text) {
  await navigator.clipboard.writeText(text);
  toast('Copied');
}

/* ------------------------------ data ------------------------------ */

export async function start() {
  const [w] = await Promise.all([call('GET', 'winniee'), loadFonts()]);
  app.d = index(w);
  addFonts(app.d.fonts);
  forget();
  pics.clear();
  mod?.clear();
  app.state = await call('GET', 'state');
}
export const spec = (it) => build(it, app.d, app.state.settings);
export const docOf = (it) => it.doc ?? spec(it).doc;

/* ------------------------------ live pictures ------------------------------ */

let mod = null, loading = null;
/** The live 3D, loaded the first time it's wanted. */
export function load3d() {
  loading ??= import('/engine/stage3d.js').then((m) => (mod = m)).catch((e) => { console.error('3D', e); return null; });
  return loading;
}
export const three = () => mod;
/** Builds pieces one at a time, so the page never stops for long. */
export async function warm(slugs, after = () => {}) {
  const m = await load3d();
  for (const s of slugs) {
    if (!m || !m.has(s) || m.isWarm(s) || app.d.real?.[s]) continue;
    await new Promise((ok) => setTimeout(ok, 10));
    m.warm([s]);
    after();
  }
  return m;
}
export const isSolid = (l) => !l.hide && (l.type === 'box' || (l.type === 'piece' && l.look === '3d') || (l.type === 'group' && l.look !== 'cut') || (l.type === 'card' && l.look !== '2d'));
export const solidSlugs = (doc, scenes = doc.scenes) => [...new Set(scenes.flatMap((sc) => sc.layers.filter(isSolid).flatMap((l) => (l.type === 'group' ? l.slots : Number.isInteger(l.slot) ? [l.slot] : []))).map((i) => doc.slots[i]))].filter(Boolean);

/** Draws one scene of a document into a canvas at a given width. */
export async function drawInto(canvas, doc, i = 0, width = 270, o = {}) {
  const [w, hh] = doc.size;
  canvas.width = width;
  canvas.height = Math.round((width * hh) / w);
  await prepare(doc, doc.scenes[i], app.d);
  still(canvas.getContext('2d'), doc, i, { w: canvas.width, h: canvas.height, d: app.d, clean: true, ...o });
}

const pics = new Map();
let line = Promise.resolve();
/** A small picture that draws itself when it comes into view. get: a document, and which of its pictures. */
export function thumb(get, width = 216, cls = 'pic', i = 0) {
  const c = h('canvas', { class: cls, width, height: Math.round(width * 1.25) });
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    line = line.then(async () => {
      const doc = get();
      if (!doc?.scenes?.[i]) return;
      const key = `${width}|${JSON.stringify([doc.size, doc.slots, doc.style, doc.scenes[i], app.d.look])}`;
      if (!pics.has(key)) {
        const tmp = document.createElement('canvas');
        await drawInto(tmp, doc, i, width);
        if (pics.size > 400) pics.clear();
        pics.set(key, tmp);
      }
      const p = pics.get(key);
      c.width = p.width;
      c.height = p.height;
      c.getContext('2d').drawImage(p, 0, 0);
      await new Promise((ok) => setTimeout(ok));
    }).catch((e) => console.error(e));
  }, { rootMargin: '300px' });
  io.observe(c);
  return c;
}

/** Sends files to the server as they are. where: 'media', 'font' or 'real'. */
export async function upload(where, file, extra = {}) {
  const q = new URLSearchParams({ name: file.name, ...extra });
  const r = await fetch(`/api/${where}?${q}`, { method: 'POST', body: file });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(json.error ?? r.status);
  return json;
}
export { FPS };
