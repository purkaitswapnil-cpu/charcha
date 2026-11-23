// Shared pieces of the app: elements, calls to the server, icons, live pictures.
import { index } from '/shared/data.js';
import { build } from '/shared/formats.js';
import { loadFonts } from '/engine/draw.js';
import { FPS, frame, prepareAll, seek, still, timeline } from '/engine/play.js';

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

const PATHS = {
  today: 'M12 3v2M12 19v2M4.2 6.2l1.4 1.4M18.4 16.4l1.4 1.4M3 12h2M19 12h2M4.2 17.8l1.4-1.4M18.4 7.6l1.4-1.4M12 8a4 4 0 100 8 4 4 0 000-8z',
  gallery: 'M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v6H4zM13 14h7v6h-7z', month: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', make: 'M12 5v14M5 12h14', studio: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 000-7z',
  pieces: 'M7 4h10l4 6-9 10L3 10zM3 10h18M12 20L8.5 10 12 4l3.5 6z', ads: 'M4 10v4l11 5V5zM15 9a3 3 0 010 6M7 14.5V19h3v-3.3', replies: 'M4 5h16v11H11l-5 4v-4H4z', setup: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M8 15v4',
  play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', check: 'M5 12.5l4.5 4.5L19 7.5', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', phone: 'M8 3h8v18H8zM11 18h2',
  down: 'M12 4v11M7 11l5 5 5-5M5 20h14', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', shuffle: 'M4 7h3l9 10h4M4 17h3l2.5-2.8M13.5 9.8L16 7h4M18 5l2 2-2 2M18 15l2 2-2 2',
  x: 'M6 6l12 12M18 6L6 18', send: 'M4 12l16-8-6 16-3-7z', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', reel: 'M5 4h14v16H5zM10 9l5 3-5 3z', post: 'M5 5h14v14H5z', story: 'M8 3h8v18H8z', spark: 'M12 4l1.8 6.2L20 12l-6.2 1.8L12 20l-1.8-6.2L4 12l6.2-1.8z', link: 'M14 5h5v5M19 5l-8 8M17 14v5H5V7h5', sync: 'M5 12a7 7 0 0112-5l2 2M19 5v4h-4M19 12a7 7 0 01-12 5l-2-2M5 19v-4h4',
};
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
  assets.clear();
  pics.clear();
  app.state = await call('GET', 'state');
}
export const spec = (it) => build(it, app.d, app.state.settings);

/* ------------------------------ live pictures ------------------------------ */

const assets = new Map();
async function ready(s) {
  const key = JSON.stringify(s.scenes.map((x) => [x.scene, x.slug, x.a, x.b, x.pieces, x.photo, x.src]));
  if (!assets.has(key)) assets.set(key, prepareAll(s, app.d));
  return assets.get(key);
}
/** Draws one scene of a spec into a canvas at a given width. */
export async function drawInto(canvas, s, i = 0, width = 270) {
  const [w, hh] = s.size;
  canvas.width = width;
  canvas.height = Math.round((width * hh) / w);
  const a = await ready(s);
  still(canvas.getContext('2d'), s, i, { w: canvas.width, h: canvas.height, d: app.d, assets: a });
}

const pics = new Map();
let line = Promise.resolve();
/** A small picture that draws itself when it comes into view. */
export function thumb(getSpec, width = 216, cls = 'pic') {
  const c = h('canvas', { class: cls, width, height: Math.round(width * 1.25) });
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    line = line.then(async () => {
      const s = getSpec();
      const key = `${width}|${JSON.stringify([s.size, s.scenes[0], s.kind])}`;
      if (!pics.has(key)) {
        const tmp = document.createElement('canvas');
        await drawInto(tmp, s, 0, width);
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

let three = null;
/** The live 3D, loaded the first time a reel is played. */
async function live(slugs) {
  three ??= await import('/engine/stage3d.js').catch((e) => { console.error('3D', e); return null; });
  three?.clear();
  for (const s of slugs.filter((x) => !app.d.real?.[x])) { three?.warm([s]); await new Promise((ok) => setTimeout(ok)); }
  return three;
}
/** Plays a reel's drawing (silent) in a canvas. Returns { el, stop, toggle }. */
export function player(s, bpm, width = 432, onState = () => {}) {
  const [w, hh] = s.size;
  const c = h('canvas', { width, height: Math.round((width * hh) / w) });
  const tl = timeline(s, bpm);
  let raf = 0, at = 0, last = 0, playing = true, a = null, dead = false;
  const g = c.getContext('2d');
  let stage = null;
  const step = async (now) => {
    if (dead) return;
    if (playing && a) {
      at = (at + Math.min(0.1, (now - (last || now)) / 1000)) % tl.total;
      await seek(tl, at, a);
      if (dead) return;
      frame(g, s, tl, at, { w: c.width, h: c.height, d: app.d, assets: a, three: stage });
    }
    last = now;
    raf = requestAnimationFrame(step);
  };
  ready(s).then((x) => {
    a = x;
    frame(g, s, tl, 0, { w: c.width, h: c.height, d: app.d, assets: a });
    raf = requestAnimationFrame(step);
    live(s.slugs ?? []).then((x) => { stage = x; });
  });
  return { el: c, total: tl.total, stop: () => { dead = true; cancelAnimationFrame(raf); }, toggle: () => { playing = !playing; onState(playing); return playing; } };
}
export { FPS };
