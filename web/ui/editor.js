// One post, open. Everything on it can be picked up, moved, changed, swapped or taken away; nothing here is fixed.
import { dayMonth, weekdayName } from '/shared/dates.js';
import { LAYOUTS, SAFE, TRANS, bankLine, bind, layoutScene, newId, removeLayer, say, shown, swap as swapSlot, swapParams, usesModel, words } from '/shared/doc.js';
import { SIZES } from '/shared/formats.js';
import { check, stops } from '/shared/rules.js';
import { coverAt, cutting, drawScene, frame, ink, pictures, prepare, seek, timeline } from '/engine/layers.js';
import { app, btn, docOf, drawInto, h, icon, load3d, post, save, solidSlugs, spec, three, thumb, toast, tryIt, upload, warm } from './core.js';
import { closePop, cover1, pieceGrid, pop, popOpen } from './controls.js';
import { panel } from './panels.js';

export const KIND = { post: 'Post', reel: 'Reel', story: 'Story' };
const sheet = () => document.getElementById('sheet');
export const statusChip = (it) => (it.problems.some((p) => p.stop) ? h('span', { class: 'chip bad' }, 'Check') : it.status === 'posted' ? h('span', { class: 'chip dark' }, 'Posted') : it.status === 'approved' ? approvedChip(it) : it.status === 'skipped' ? h('span', { class: 'chip' }, 'Skipped') : null);
/** With the server connected, whether an approved reel or post will really go out. */
function approvedChip(it) {
  if (!app.state.on.server || it.kind === 'story') return h('span', { class: 'chip ok' }, 'Approved');
  if (it.server) return h('span', { class: 'chip ok' }, 'On the server');
  if (it.held) return h('span', { class: 'chip bad', title: 'Add real photos of the piece in Pieces' }, 'Won’t post: needs real photos');
  return h('span', { class: 'chip' }, app.state.on.server.error ? 'Not on the server' : 'Going to the server');
}
export const when = (it) => `${weekdayName(it.date)} ${dayMonth(it.date)}, ${it.time}`;

/** A phone hand-off: a QR code for the same Wi-Fi, or Telegram when it's connected. */
export async function toPhone(ids, el) {
  await tryIt(async () => {
    if (app.state.on.telegram) {
      toast('Sending…');
      await post('phone', { ids, by: 'telegram' });
      return toast('Sent to Telegram');
    }
    toast('Getting it ready…');
    const r = await post('phone', { ids });
    const d = document.getElementById('small');
    const note = h('span', { class: 'soft' }, 'Open for 10 minutes');
    d.replaceChildren(h('div', { class: 'qr' }, h('h2', {}, 'Scan on the same Wi-Fi'), r.qr ? h('div', { class: 'code', html: r.qr }) : null, h('a', { href: r.url, target: '_blank' }, r.url), note, btn('Close', 'x', () => d.close())));
    clearTimeout(app.phoneTimer);
    app.onPhone = () => { clearTimeout(app.phoneTimer); note.textContent = 'Opened'; };
    app.phoneTimer = setTimeout(() => { note.textContent = 'Not opening? Windows may be blocking it. Use Save file, or connect Telegram.'; }, 25000);
    d.onclose = () => { post('phone-close'); d.onclose = null; if (!sheet().open) app.refresh(); };
    if (!d.open) d.showModal();
  }, el);
}

/* ------------------------------ what is open ------------------------------ */

let E = null;
const sc = () => E.doc.scenes[E.i];
const layerOf = (id) => sc().layers.find((l) => l.id === id);
const picked = () => sc().layers.filter((l) => E.sel.has(l.id));
const one = () => (E.sel.size === 1 ? layerOf([...E.sel][0]) : null);
const reel = () => E.doc.kind === 'reel';
const bpm = () => { const m = E.it.music?.style ?? E.it.made?.music; return app.d.music[m]?.bpm ?? 104; };
const durOf = (n = E.i) => timeline(E.doc, bpm()).shots[n].dur;
/** Where a reel's picture rests while it's being worked on: far enough in for everything to be there. */
const restT = () => durOf() * Math.max(0.6, Math.min(0.92, coverAt(sc()) ?? 0.92));
const now = () => (reel() ? E.t ?? restT() : 0);

/**
 * Changes the document. done: false while something is being dragged or typed, so a whole gesture is one step back.
 * quiet: the panel doesn't need drawing again.
 */
function change(fn, done = true, { quiet = false } = {}) {
  if (E.before === null) E.before = JSON.stringify(E.doc);
  fn(E.doc, sc());
  if (done) {
    const was = E.before;
    E.before = null;
    if (was !== JSON.stringify(E.doc)) {
      E.hist.push({ doc: was, i: E.i });
      if (E.hist.length > 120) E.hist.shift();
      E.fut = [];
      E.edited = true;
      saveSoon();
    }
    if (!quiet) paintSide();
    paintStrip(true);
    paintTop();
  }
  redraw();
}
function step(from, to) {
  const s = from.pop();
  if (!s) return;
  to.push({ doc: JSON.stringify(E.doc), i: E.i });
  E.doc = JSON.parse(s.doc);
  E.i = Math.min(s.i, E.doc.scenes.length - 1);
  E.sel = new Set([...E.sel].filter((id) => layerOf(id)));
  E.edited = true;
  saveSoon();
  paintAll();
}
let saving = null;
function saveSoon() {
  clearTimeout(saving);
  E.dirty = true;
  saving = setTimeout(saveNow, 700);
}
async function saveNow(extra = {}) {
  clearTimeout(saving);
  saving = null;
  if (!E || E.gone) return;
  const e = E, patch = { ...extra };
  if (e.dirty) patch.doc = structuredClone(e.doc);
  if (!Object.keys(patch).length) return;
  e.dirty = false;
  const r = e.ad ? await tryIt(async () => { if (patch.doc !== undefined) await post('ad-doc', { key: e.ad.key, doc: patch.doc }); return e.it; }) : await tryIt(() => post('item', { id: e.id, patch }));
  if (!r) { if (patch.doc) e.dirty = true; return; }
  e.it = { ...r };
  if (E === e) { paintTop(); if (e.tab === 'post' && !document.activeElement?.matches?.('.side input, .side textarea')) paintSide(); }
}
/** Changes to the post itself: its date, its caption and so on. */
async function patch(p, { redo = false } = {}) {
  Object.assign(E.it, p);
  await saveNow(p);
  if (redo) reopen();
}
function reopen() {
  E.doc = structuredClone(docOf(E.it));
  E.edited = Boolean(E.it.doc);
  E.i = Math.min(E.i, E.doc.scenes.length - 1);
  E.sel.clear();
  E.hist = [];
  E.fut = [];
  paintAll();
}

const problemsOf = () => {
  const s = E.ad ? { words: words(E.doc, app.d), slugs: shown(E.doc), ai: usesModel(E.doc), sticker: null } : spec({ ...E.it, doc: E.doc });
  const ctx = { orders: app.state.settings.orders, website: app.state.settings.website || app.d.brand.website, prices: app.prices };
  const out = [...check(s.words, 'image', ctx), ...(E.it.kind === 'story' || E.ad ? [] : check(captionOf(), 'caption', ctx))];
  for (const m of `${s.words}\n${E.ad ? '' : captionOf()}`.matchAll(/under ₹([\d,]+)/gi)) {
    const n = Number(m[1].replace(/,/g, ''));
    for (const p of s.slugs.map(app.d.piece)) if (p && p.price >= n) out.push({ id: 'under', say: `${p.name} isn’t under ₹${m[1]}`, stop: true });
  }
  return { list: out.filter((p, i, a) => a.findIndex((x) => x.say === p.say) === i), ai: s.ai, sticker: s.sticker };
};
const captionOf = () => E.it.ownCaption ? E.it.caption : spec({ ...E.it, caption: null, doc: E.doc }).caption;

/* ------------------------------ drawing ------------------------------ */

let raf = 0, drawing = false, again = false;
function redraw() {
  if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); });
}
async function paint() {
  if (!E || E.playing) return;
  if (drawing) { again = true; return; }
  drawing = true;
  const e = E;
  try {
    const s = sc();
    await prepare(e.doc, s, app.d);
    if (E !== e || e.playing) return;
    const need = solidSlugs(e.doc, [s]);
    const any = s.layers.some((l) => !l.hide && (l.type === 'box' || (l.type === 'card' && l.look !== '2d')));
    const m = three();
    if ((need.length || any) && (!m || need.some((x) => m.has(x) && !m.isWarm(x) && !app.d.real?.[x]))) warm(need, redraw).then(() => redraw());
    size();
    const g = e.canvas.getContext('2d');
    const o = { w: e.canvas.width, h: e.canvas.height, d: app.d, three: solidNow(s), first: e.i === 0, n: e.i, skip: e.typing };
    if (reel()) {
      const tl = timeline(e.doc, bpm());
      await seek(e.doc, { shots: [{ ...tl.shots[e.i], at: 0 }] }, now(), app.d);
      e.rects = drawScene(g, e.doc, s, { ...o, t: now(), dur: tl.shots[e.i].dur });
    } else e.rects = drawScene(g, e.doc, s, { ...o, still: true, t: 0, dur: 4 });
    overlay();
    e.wait.hidden = !pictures({ ...e.doc, scenes: [s] }, app.d).some((x) => cutting.now.has(x));
  } catch (err) { console.error(err); } finally {
    drawing = false;
    if (again) { again = false; redraw(); }
  }
}
/** The 3D, if everything this picture needs is built. */
function solidNow(s) {
  const m = three();
  return m && solidSlugs(E.doc, [s]).every((x) => !m.has(x) || m.isWarm(x) || app.d.real?.[x]) ? m : null;
}
/** Fits the canvas to the space there is. */
function size() {
  const [w, hh] = E.doc.size, box = E.stage.getBoundingClientRect();
  const k = Math.min((box.width - 48) / w, (box.height - 40) / hh) * E.zoom;
  const cw = Math.max(120, Math.round(w * k)), ch = Math.round(cw * hh / w);
  const dpr = Math.min(1.6, devicePixelRatio || 1), pw = Math.min(1080, Math.round(cw * dpr)), ph = Math.round(pw * hh / w);
  if (E.canvas.width !== pw || E.canvas.height !== ph) { E.canvas.width = pw; E.canvas.height = ph; }
  E.wrap.style.width = `${cw}px`;
  E.wrap.style.height = `${ch}px`;
  E.k = cw / w;
}

/* ------------------------------ the handles ------------------------------ */

const css = (r, k = E.k) => `left:${r.x * k}px;top:${r.y * k}px;width:${Math.max(2, r.w * k)}px;height:${Math.max(2, r.h * k)}px`;
function overlay() {
  if (!E?.over) return;
  const kids = [];
  const S = SAFE[E.doc.kind];
  if (E.safe) kids.push(h('div', { class: 'safe', style: `top:0;height:${S.t * E.k}px` }), h('div', { class: 'safe', style: `bottom:0;height:${S.b * E.k}px` }));
  for (const [axis, v] of E.guides ?? []) kids.push(h('i', { class: `guide ${axis}`, style: axis === 'x' ? `left:${v * E.k}px` : `top:${v * E.k}px` }));
  for (const l of picked()) {
    const r = E.rects?.get(l.id);
    if (!r || l.hide) continue;
    const only = E.sel.size === 1 && !l.lock, thin = r.h * E.k < 30;
    kids.push(h('div', { class: `selbox ${l.lock ? 'locked' : ''} ${E.orbit ? 'orbit' : ''}`, 'data-id': l.id, style: `${css({ ...r, h: Math.max(r.h, 8) })};transform:rotate(${l.rot ?? 0}deg)` },
      only && !E.orbit ? [...['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].filter((x) => (thin ? ['e', 'w', 'se'].includes(x) : (l.type !== 'text' && l.type !== 'chat' && l.type !== 'list') || !['n', 's'].includes(x))).map((x) => h('b', { class: `hd ${x}`, 'data-h': x })), ...(['arrow', 'chat', 'list'].includes(l.type) ? [] : [h('b', { class: 'hd rot', 'data-h': 'rot', title: 'Turn' })])] : null));
  }
  E.over.replaceChildren(...kids);
}
const point = (ev) => { const b = E.wrap.getBoundingClientRect(); return { x: (ev.clientX - b.left) / E.k, y: (ev.clientY - b.top) / E.k }; };
const inside = (p, r, rot = 0) => {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, a = (-rot * Math.PI) / 180, dx = p.x - cx, dy = p.y - cy;
  const x = Math.cos(a) * dx - Math.sin(a) * dy, y = Math.sin(a) * dx + Math.cos(a) * dy, m = 6;
  return Math.abs(x) <= r.w / 2 + m && Math.abs(y) <= r.h / 2 + m;
};
/** Is it on show at this moment? */
const onShow = (l) => {
  if (l.hide) return false;
  if (!l.span || !reel()) return true;
  const len = Math.max(0.2, durOf() - 0.28), x = now() / len;
  return x >= l.span[0] && (x < l.span[1] || l.span[1] > 0.999);
};
function hit(p) {
  const [W, H] = E.doc.size, list = [...sc().layers].reverse().filter((l) => !l.lock && onShow(l));
  const big = (r) => r.w * r.h > W * H * 0.9;
  const under = list.filter((l) => { const r = E.rects?.get(l.id); return r && inside(p, r, l.rot); });
  return under.find((l) => !big(E.rects.get(l.id))) ?? under[0] ?? null;
}
const SOLID = (l) => l && (l.type === 'box' || (l.type === 'piece' && l.look === '3d') || (l.type === 'group' && l.look !== 'cut') || (l.type === 'card' && l.look !== '2d'));

/** Lines other things line up with. */
function lines(skip) {
  const [W, H] = E.doc.size, S = SAFE[E.doc.kind];
  const xs = [0, W / 2, W, S.x, W - S.x], ys = [0, H / 2, H, S.t, H - S.b];
  for (const l of sc().layers) {
    if (skip.has(l.id) || !onShow(l)) continue;
    const r = E.rects?.get(l.id);
    if (!r || r.w * r.h > W * H * 0.9) continue;
    xs.push(r.x, r.x + r.w / 2, r.x + r.w);
    ys.push(r.y, r.y + r.h / 2, r.y + r.h);
  }
  return { xs, ys };
}
function snap(r, L, free) {
  if (free) return { dx: 0, dy: 0, guides: [] };
  const near = (vals, list) => { let best = null; for (const v of vals) for (const t of list) { const d = t - v; if (Math.abs(d) < 10 && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t }; } return best; };
  const x = near([r.x, r.x + r.w / 2, r.x + r.w], L.xs), y = near([r.y, r.y + r.h / 2, r.y + r.h], L.ys);
  return { dx: x?.d ?? 0, dy: y?.d ?? 0, guides: [...(x ? [['x', x.t]] : []), ...(y ? [['y', y.t]] : [])] };
}
/** From where the words put it to where the owner wants it. */
function free(l, box) {
  if (l.flow) { l.flow0 ??= l.flow; delete l.flow; }
  if (l.scene) delete l.scene;
  l.box = box.map((v) => Math.round(v * 10) / 10);
}

function down(ev) {
  if (ev.button !== 0 || E.playing) return;
  closePop();
  if (E.typing) endTyping();
  const p = point(ev), handle = ev.target.dataset?.h;
  if (E.orbit && SOLID(one())) return orbitStart(ev);
  if (handle) return resizeStart(ev, p, handle);
  const l = hit(p);
  if (!l) {
    if (E.sel.size) { E.sel.clear(); E.tab = E.tab === 'layer' ? 'picture' : E.tab; paintSide(); overlay(); }
    return;
  }
  if (ev.shiftKey) { if (E.sel.has(l.id)) E.sel.delete(l.id); else E.sel.add(l.id); } else if (!E.sel.has(l.id)) E.sel = new Set([l.id]);
  E.tab = 'layer';
  paintSide();
  overlay();
  moveStart(ev, p);
}
function drag(ev, move, up) {
  E.wrap.setPointerCapture(ev.pointerId);
  const m = (e) => move(e), u = (e) => { E.wrap.removeEventListener('pointermove', m); E.wrap.removeEventListener('pointerup', u); E.wrap.removeEventListener('pointercancel', u); E.guides = []; up(e); overlay(); };
  E.wrap.addEventListener('pointermove', m);
  E.wrap.addEventListener('pointerup', u);
  E.wrap.addEventListener('pointercancel', u);
}
function moveStart(ev, p0) {
  const list = picked().filter((l) => !l.lock).map((l) => ({ l, r: { ...E.rects.get(l.id) } })).filter((x) => x.r.w);
  if (!list.length) return;
  const L = lines(E.sel), main = list[list.length - 1];
  let moved = false;
  drag(ev, (e) => {
    const p = point(e);
    let dx = p.x - p0.x, dy = p.y - p0.y;
    if (!moved && Math.hypot(dx, dy) * E.k < 4) return;
    moved = true;
    if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    const s = snap({ x: main.r.x + dx, y: main.r.y + dy, w: main.r.w, h: main.r.h }, L, e.altKey);
    E.guides = s.guides;
    change((d, scene) => {
      for (const { l, r } of list) { const x = scene.layers.find((q) => q.id === l.id); free(x, [r.x + dx + s.dx, r.y + dy + s.dy, r.w, Math.max(r.h, x.type === 'text' ? x.box[3] : 1)]); }
    }, false);
  }, () => { if (moved) change(() => {}, true); });
}
function resizeStart(ev, p0, hd) {
  const id = ev.target.closest('.selbox').dataset.id, l = layerOf(id), r = { ...E.rects.get(id) }, rot = l.rot ?? 0;
  const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  if (hd === 'rot') {
    const a0 = Math.atan2(p0.y - c.y, p0.x - c.x);
    return drag(ev, (e) => {
      const p = point(e);
      let a = rot + ((Math.atan2(p.y - c.y, p.x - c.x) - a0) * 180) / Math.PI;
      a = ((a % 360) + 540) % 360 - 180;
      for (const s of [-180, -135, -90, -45, 0, 45, 90, 135, 180]) if (Math.abs(a - s) < 4 && !e.altKey) a = s;
      change((d, s) => { const x = s.layers.find((q) => q.id === id); x.rot = Math.round(a * 10) / 10; if (!x.rot) delete x.rot; }, false);
    }, () => change(() => {}, true));
  }
  const size0 = l.size, corner = hd.length === 2, words = l.type === 'text' || l.type === 'chat';
  const L = lines(new Set([id]));
  drag(ev, (e) => {
    const p = point(e), a = (-rot * Math.PI) / 180;
    const dx0 = p.x - p0.x, dy0 = p.y - p0.y;
    let dx = Math.cos(a) * dx0 - Math.sin(a) * dy0, dy = Math.sin(a) * dx0 + Math.cos(a) * dy0;
    if (!rot && !e.altKey && !(words && corner)) {
      const near = (v, list) => list.reduce((b, t) => (Math.abs(t - v) < Math.abs(b) ? t - v : b), 10);
      const gx = hd.includes('e') ? near(r.x + r.w + dx, L.xs) : hd.includes('w') ? near(r.x + dx, L.xs) : 10, gy = hd.includes('s') ? near(r.y + r.h + dy, L.ys) : hd.includes('n') ? near(r.y + dy, L.ys) : 10;
      if (gx !== 10) dx += gx;
      if (gy !== 10) dy += gy;
      E.guides = [...(gx !== 10 ? [['x', hd.includes('e') ? r.x + r.w + dx : r.x + dx]] : []), ...(gy !== 10 ? [['y', hd.includes('s') ? r.y + r.h + dy : r.y + dy]] : [])];
    }
    change((d, s) => {
      const x = s.layers.find((q) => q.id === id);
      let { x: X, y: Y, w, h: hh } = r;
      if (hd.includes('e')) w = r.w + dx;
      if (hd.includes('w')) { w = r.w - dx; X = r.x + dx; }
      if (hd.includes('s')) hh = r.h + dy;
      if (hd.includes('n')) { hh = r.h - dy; Y = r.y + dy; }
      if (corner && (words || e.shiftKey)) {
        const k = Math.max(0.08, w / r.w);
        hh = r.h * k;
        if (hd.includes('n')) Y = r.y + r.h - hh;
        if (words) { x.size = Math.max(8, Math.round((size0 ?? 50) * k * 10) / 10); if (x.maxH) x.maxH = Math.round(x.maxH * k); if (x.min > x.size) x.min = x.size; }
      }
      free(x, [X, Y, Math.max(16, w), Math.max(8, hh)]);
    }, false);
  }, () => change(() => {}, true));
}
/** Turning a 3D thing by dragging it: across turns the camera round it, up and down raises it. */
function orbitStart(ev) {
  const l = one(), from = { x: ev.clientX, y: ev.clientY }, o = E.poseOf(l), start = structuredClone(o), which = E.which;
  const ends = which === 'start' ? [0] : which === 'end' ? [1] : [0, 1];
  drag(ev, (e) => {
    const dx = (e.clientX - from.x) * 0.4, dy = (e.clientY - from.y) * 0.3;
    change((d, s) => {
      const x = s.layers.find((q) => q.id === l.id), el = [...start.el], az = [...start.az];
      for (const i of ends) { el[i] = Math.max(3, Math.min(89, start.el[i] + dy)); az[i] = start.az[i] - dx; }
      x.pose = { ...(x.pose ?? {}), el: el.map((v) => Math.round(v)), az: az.map((v) => Math.round(v)) };
    }, false);
  }, () => change(() => {}, true));
}
function wheel(ev) {
  const l = one();
  if (E.orbit && SOLID(l)) {
    ev.preventDefault();
    const o = E.poseOf(l), k = ev.deltaY < 0 ? 1.04 : 1 / 1.04, ends = E.which === 'start' ? [0] : E.which === 'end' ? [1] : [0, 1];
    change((d, s) => { const x = s.layers.find((q) => q.id === l.id); x.pose = { ...(x.pose ?? {}), k: o.k.map((v, i) => (ends.includes(i) ? Math.round(Math.max(0.15, Math.min(3.5, v * k)) * 100) / 100 : v)) }; }, false);
    clearTimeout(E.wheelT);
    E.wheelT = setTimeout(() => change(() => {}, true), 350);
  } else if (ev.ctrlKey) {
    ev.preventDefault();
    E.zoom = Math.max(0.4, Math.min(4, E.zoom * (ev.deltaY < 0 ? 1.1 : 1 / 1.1)));
    redraw();
  }
}

/* ------------------------------ typing on the picture ------------------------------ */

function startTyping(l) {
  if (!l || l.lock || !['text', 'card'].includes(l.type)) return;
  const r = E.rects.get(l.id);
  if (!r) return;
  if (l.type === 'card') { E.tab = 'layer'; paintSide(); return setTimeout(() => E.side.querySelector('textarea')?.focus()); }
  E.typing = l.id;
  E.sel = new Set([l.id]);
  const f = r.f, k = E.k;
  const ta = h('textarea', { class: 'type', spellcheck: false, value: say(l.text, E.doc, app.d, l), 'aria-label': 'Words' });
  const fit = () => {
    const q = E.rects.get(l.id), s = (q?.f?.size ?? f?.size ?? l.size ?? 60) * k, cur = layerOf(l.id);
    if (!cur) return;
    Object.assign(ta.style, {
      left: `${r.x * k}px`, top: `${(q?.y ?? r.y) * k}px`, width: `${r.w * k}px`, height: `${Math.max((q?.h ?? r.h) * k, s * 1.2)}px`, fontFamily: E.css(cur), fontSize: `${s}px`, fontWeight: cur.weight ?? 400, fontStyle: cur.italic ? 'italic' : 'normal',
      lineHeight: String(cur.lead ?? 1), letterSpacing: `${(cur.track ?? 0) * k}px`, textAlign: cur.align ?? 'left', color: ink(E.doc, app.d, cur.color ?? 'ink'), textTransform: cur.upper ? 'uppercase' : 'none', padding: cur.back ? `${(cur.backPad ?? 24) * k}px` : 0, transform: cur.rot ? `rotate(${cur.rot}deg)` : '',
    });
  };
  fit();
  ta.addEventListener('input', () => { change((d, s) => { s.layers.find((x) => x.id === l.id).text = ta.value; }, false); setTimeout(fit, 30); });
  ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) endTyping(); });
  ta.addEventListener('blur', () => endTyping());
  ta.addEventListener('pointerdown', (e) => e.stopPropagation());
  E.ta = ta;
  E.wrap.append(ta);
  ta.focus();
  ta.select();
  redraw();
}
function endTyping() {
  if (!E?.typing) return;
  const id = E.typing;
  E.typing = null;
  E.ta?.remove();
  E.ta = null;
  // A piece's own name or price typed out goes on following the piece.
  change((d, s) => { const x = s.layers.find((q) => q.id === id); if (x) x.text = bind(x.text, d.slots, app.d); }, true);
}

/* ------------------------------ adding and arranging ------------------------------ */

const ADD = {
  text: (d) => ({ type: 'text', text: 'Your words', font: 'head', weight: 600, size: 90, min: 24, color: darkBg() ? 'parchment' : 'ink', lines: 6, lead: 1, box: [d.x, d.cy - 60, d.W, 100] }),
  piece: (d) => ({ type: 'piece', slot: 0, look: '3d', move: 'sweep', box: [140, d.cy - 400, 800, 800] }),
  photo: (d) => ({ type: 'photo', fit: 'cover', box: [190, d.cy - 350, 700, 700] }),
  shape: (d) => ({ type: 'shape', shape: 'rect', fill: 'gold', radius: 0, box: [240, d.cy - 300, 600, 600] }),
  group: (d) => ({ type: 'group', slots: E.doc.slots.map((_, i) => i).slice(0, 4), look: '3d', gap: 0.5, box: [60, d.cy - 480, 960, 960] }),
  box: (d) => ({ type: 'box', slot: 0, open: true, box: [80, d.cy - 480, 920, 960] }),
  card: (d) => ({ type: 'card', text: 'Your words', look: '3d', font: 'head', color: 'forest', paper: 'white', edge: 'gold', size: 168, box: [80, d.cy - 400, 920, 800] }),
  list: (d) => ({ type: 'list', items: ['One', 'Two', 'Three'], font: 'body', size: 48, row: 120, color: darkBg() ? 'parchment' : 'ink', rule: darkBg() ? 'gold' : 'forest', box: [d.x, d.cy - 180, d.W, 360] }),
  chat: (d) => ({ type: 'chat', messages: [{ me: true, text: 'Hi' }, { me: false, text: 'Hello' }], mine: 'forest', theirs: 'white', size: 48, box: [d.x, d.cy - 150, d.W, 300] }),
  arrow: (d) => ({ type: 'arrow', color: darkBg() ? 'parchment' : 'forest', box: [1080 - d.x - 74, d.H - d.S.b - 40, 74, 32] }),
};
const darkBg = () => { const b = sc().bg; if (b.type !== 'color') return false; const n = parseInt(ink(E.doc, app.d, b.color).slice(1, 7), 16); return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) < 120; };
function add(type, more = {}) {
  const S = SAFE[E.doc.kind], H = E.doc.size[1], d = { S, H, x: S.x, W: 1080 - S.x * 2, cy: Math.round((S.t + H - S.b) / 2) };
  const l = { id: newId(), ...ADD[type](d), ...more };
  change((doc, s) => s.layers.push(l));
  E.sel = new Set([l.id]);
  E.tab = 'layer';
  paintAll();
  return l;
}
function remove() {
  const ids = picked().filter((l) => !l.lock).map((l) => l.id);
  if (!ids.length) return;
  change((d, s) => ids.forEach((id) => removeLayer(s, id)));
  E.sel.clear();
  E.tab = 'picture';
  paintAll();
}
/** A layer as it stands, freed from what it was laid out from. */
const loose = (l) => { const r = E.rects?.get(l.id), x = structuredClone(l); if (r) free(x, [r.x, r.y, r.w, Math.max(r.h, l.box[3] && l.type !== 'text' ? r.h : l.box[3])]); delete x.flow0; delete x.tile; return x; };
function duplicate() {
  const list = picked().map(loose);
  if (!list.length) return;
  const fresh = list.map((l) => ({ ...l, id: newId(), box: [l.box[0] + 36, l.box[1] + 36, l.box[2], l.box[3]] }));
  change((d, s) => s.layers.push(...fresh));
  E.sel = new Set(fresh.map((l) => l.id));
  paintAll();
}
const CLIP = 'charcha-clip';
function copyLayers() {
  const list = picked().map(loose);
  if (!list.length) return;
  try { localStorage.setItem(CLIP, JSON.stringify({ layers: list, slots: E.doc.slots })); } catch { /* private window */ }
  toast('Copied');
}
function pasteLayers() {
  let c = null;
  try { c = JSON.parse(localStorage.getItem(CLIP)); } catch { /* nothing there */ }
  if (!c?.layers?.length) return;
  const fresh = c.layers.map((l) => ({ ...l, id: newId(), box: [l.box[0] + 24, l.box[1] + 24, l.box[2], l.box[3]] }));
  change((d, s) => {
    // Pieces come along: each goes to its own slot here.
    const to = (i) => { const slug = c.slots[i]; let n = d.slots.indexOf(slug); if (n < 0) n = d.slots.push(slug) - 1; return n; };
    for (const l of fresh) {
      if (Number.isInteger(l.slot)) l.slot = to(l.slot);
      if (l.slots) l.slots = l.slots.map(to);
      if (typeof l.text === 'string') l.text = l.text.replace(/\{(\d+)\./g, (_, i) => `{${to(Number(i))}.`);
    }
    s.layers.push(...fresh);
  });
  E.sel = new Set(fresh.map((l) => l.id));
  paintAll();
}
/** Towards the front or the back. by: 1, -1, or 'top', 'bottom'. */
function order(by) {
  const ids = new Set(E.sel);
  change((d, s) => {
    const list = s.layers;
    if (by === 'top') s.layers = [...list.filter((l) => !ids.has(l.id)), ...list.filter((l) => ids.has(l.id))];
    else if (by === 'bottom') s.layers = [...list.filter((l) => ids.has(l.id)), ...list.filter((l) => !ids.has(l.id))];
    else for (const id of by > 0 ? [...ids].reverse() : [...ids]) { const i = list.findIndex((l) => l.id === id), j = i + by; if (i >= 0 && j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]]; }
  });
}
function align(how) {
  const [W, H] = E.doc.size, S = SAFE[E.doc.kind], list = picked().filter((l) => !l.lock);
  const rs = list.map((l) => E.rects.get(l.id));
  const many = list.length > 1;
  const X0 = many ? Math.min(...rs.map((r) => r.x)) : how === 'ac' ? 0 : S.x, X1 = many ? Math.max(...rs.map((r) => r.x + r.w)) : how === 'ac' ? W : W - S.x;
  const Y0 = many ? Math.min(...rs.map((r) => r.y)) : how === 'am' ? 0 : S.t, Y1 = many ? Math.max(...rs.map((r) => r.y + r.h)) : how === 'am' ? H : H - S.b;
  change((d, s) => list.forEach((l, i) => {
    const r = rs[i], x = s.layers.find((q) => q.id === l.id);
    const nx = how === 'al' ? X0 : how === 'ac' ? (X0 + X1) / 2 - r.w / 2 : how === 'ar' ? X1 - r.w : r.x;
    const ny = how === 'at' ? Y0 : how === 'am' ? (Y0 + Y1) / 2 - r.h / 2 : how === 'ab' ? Y1 - r.h : r.y;
    free(x, [nx, ny, r.w, x.type === 'text' ? x.box[3] : r.h]);
  }));
}
/** Puts a different piece in a slot: every picture, name, price and move that uses it follows. */
function swap(i, slug) {
  const was = app.d.piece(E.doc.slots[i]);
  // A line from the hook bank about the old piece gives way to one about the new.
  const ctx = { orders: app.state.settings.orders, website: app.state.settings.website, prices: null };
  const pick = (t, from, to) => bankLine(app.d.hooks, t, from, to, (x) => !stops(check(x, 'caption', ctx)).length);
  let left = [], again = [];
  change((d) => { const r = swapSlot(d, i, slug, app.d, pick); left = r.left; again = r.again; Object.assign(d, r.doc); });
  retake(again, slug);
  if (was && slug !== was.slug && !E.ad) {
    const params = swapParams(E.it.params, was.slug, slug);
    // Its hook was about the old piece.
    if (app.d.hooks.find((x) => x.id === params.hook)?.product === was.slug) delete params.hook;
    if (JSON.stringify(params) !== JSON.stringify(E.it.params)) patch({ params });
  }
  if (left.length && was) toast(`Still says ${was.name.split(' ')[0]}`, true);
  paintAll();
}
/** Studio photos of the old piece, taken again of the new one: same angle, same light, same cloth. */
async function retake(list, slug) {
  if (!list.length) return;
  const e = E;
  toast('Shooting the new piece…');
  for (const src of new Set(list.map((x) => x.src))) {
    const r = await tryIt(() => post('shoot-like', { src, slug }));
    if (!r || E !== e) return;
    change((d) => { for (const sc of d.scenes) for (const l of [...sc.layers, sc.bg]) if (l?.src === src && list.some((x) => x.src === src && x.scene === sc.id)) l.src = r.src; });
  }
}
function addSlot(slug) {
  let n = -1;
  change((d) => { n = d.slots.indexOf(slug); if (n < 0) n = d.slots.push(slug) - 1; }, true, { quiet: true });
  return n;
}

/* ------------------------------ pictures in the post ------------------------------ */

function goto(i) {
  if (E.typing) endTyping();
  E.i = Math.max(0, Math.min(E.doc.scenes.length - 1, i));
  E.sel.clear();
  E.t = null;
  E.orbit = false;
  if (E.tab === 'layer') E.tab = 'picture';
  paintAll();
}
function addScene(layout) {
  const r = layoutScene(layout, E.doc, app.d, { theme: sc().bg?.type === 'color' && sc().bg.color in app.palette ? sc().bg.color : 'parchment' });
  change((d) => { d.slots = r.slots; d.scenes.splice(E.i + 1, 0, { ...r.scene, id: newId('s'), beats: 4, trans: 'slide' }); });
  goto(E.i + 1);
}
function copyScene(i) {
  change((d) => { const s = structuredClone(d.scenes[i]); s.id = newId('s'); d.scenes.splice(i + 1, 0, s); });
  goto(i + 1);
}
function removeScene(i) {
  if (E.doc.scenes.length < 2) return toast('It needs one picture');
  change((d) => d.scenes.splice(i, 1));
  goto(Math.min(i, E.doc.scenes.length - 1));
}
function moveScene(from, to) {
  if (from === to) return;
  change((d) => { const [s] = d.scenes.splice(from, 1); d.scenes.splice(to, 0, s); });
  goto(to);
}

/* ------------------------------ playing ------------------------------ */

async function play() {
  if (E.playing) return stop();
  if (E.typing) endTyping();
  const e = E;
  e.playing = true;
  e.sel.clear();
  overlay();
  paintStrip();
  const tl = timeline(e.doc, bpm());
  await Promise.all(e.doc.scenes.map((s) => prepare(e.doc, s, app.d)));
  await warm(solidSlugs(e.doc));
  const from = tl.shots[e.i].at, g = e.canvas.getContext('2d');
  let t0 = null;
  const tick = async (n) => {
    if (E !== e || !e.playing) return;
    t0 ??= n - from * 1000;
    const t = (n - t0) / 1000;
    if (t >= tl.total) return stop();
    await seek(e.doc, tl, t, app.d);
    if (E !== e || !e.playing) return;
    frame(g, e.doc, tl, t, { w: e.canvas.width, h: e.canvas.height, d: app.d, three: three(), clean: true });
    const i = Math.max(0, tl.shots.findLastIndex((x) => t >= x.at));
    if (i !== e.i) { e.i = i; paintStrip(true); }
    if (e.head) e.head.value = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function stop() {
  if (!E) return;
  E.playing = false;
  E.t = null;
  paintAll();
}

/* ------------------------------ the parts of the screen ------------------------------ */

const NAMES = { text: 'Text', piece: 'Piece', group: 'Together', box: 'Gift box', card: 'Card', photo: 'Photo', shape: 'Shape', list: 'List', chat: 'Chat', arrow: 'Arrow' };
export const nameOf = (l) => l.label ?? (l.type === 'text' ? say(l.text, E.doc, app.d, l).replace(/\s+/g, ' ').slice(0, 26) || 'Text' : l.type === 'piece' ? app.d.piece(E.doc.slots[l.slot])?.name ?? 'Piece' : NAMES[l.type]);

function paintTop() {
  if (!E?.top) return;
  const { list, ai, sticker } = problemsOf(), bad = list.some((p) => p.stop), on = app.state.on;
  const status = async (s) => { await patch({ status: s }); paintTop(); app.refresh(); };
  const slots = h('div', { class: 'slots' }, E.doc.slots.map((s, i) => h('button', { title: app.d.piece(s)?.name ?? '', 'aria-label': `Change ${app.d.piece(s)?.name}`, onclick: (e) => pop(e.currentTarget, pieceGrid(s, (x) => { closePop(); swap(i, x); }), { width: 460 }) }, h('img', { src: cover1(s), alt: '' }))),
    h('button', { class: 'plus', title: 'Another piece', 'aria-label': 'Another piece', onclick: (e) => pop(e.currentTarget, pieceGrid(null, (x) => { closePop(); const n = addSlot(x); add('piece', { slot: n }); }), { width: 460 }) }, icon('plus')));
  E.top.replaceChildren(...[
    btn('', 'x', () => sheet().close(), '', { name: 'Close' }),
    h('div', { class: 'tools' }, h('button', { title: 'Undo', 'aria-label': 'Undo', disabled: !E.hist.length, onclick: () => step(E.hist, E.fut) }, icon('undo')), h('button', { title: 'Redo', 'aria-label': 'Redo', disabled: !E.fut.length, onclick: () => step(E.fut, E.hist) }, icon('redo'))),
    slots,
    h('span', { class: 'grow' }),
    h('div', { class: 'warns' }, list.slice(0, 2).map((p) => h('span', { class: p.stop ? 'chip bad' : 'chip', title: p.say }, p.say)), ai ? h('span', { class: 'chip', title: 'Switch the AI label on when you post' }, 'AI label') : null, sticker ? h('span', { class: 'chip', title: `${sticker.type}: ${sticker.text}` }, `${sticker.type} sticker`) : null),
    ...(E.ad ? [E.edited ? btn('Start over', 'undo', async () => { if (!confirm('Drop every change to this ad?')) return; E.dirty = false; await tryIt(() => post('ad-doc', { key: E.ad.key, doc: null })); E.edited = false; E.doc = E.ad.fresh(); E.hist = []; E.fut = []; E.sel.clear(); paintAll(); }) : null, btn('Done', 'check', () => sheet().close(), 'go')].filter(Boolean) : []),
    ...(E.ad ? [] : [reel() ? btn(E.making ? 'Making…' : E.it.ready && !E.dirty ? 'Made' : 'Make', 'spark', async () => { E.making = true; paintTop(); await saveNow(); const r = await tryIt(() => post('make', { id: E.id })); if (E) { E.making = false; if (r) E.it = r; paintTop(); if (r) watch(); } }, '', { disabled: E.making || bad }) : null,
    btn('', 'down', async (e) => { const el = e.currentTarget; await saveNow(); await tryIt(async () => { toast('Making it…'); save(await post('zip', { ids: [E.id] })); }, el); }, '', { name: 'Save file' }),
    btn('', 'phone', async (e) => { const el = e.currentTarget; await saveNow(); toPhone([E.id], el); }, '', { name: 'Phone', disabled: bad }),
    on.publish && E.it.status !== 'posted' ? btn('Post now', 'send', async (e) => { const el = e.currentTarget; await saveNow(); if (confirm('Post this to Instagram now?')) { const r = await tryIt(() => post('publish', { id: E.id }), el); if (r) { E.it = r; toast('Posted'); paintAll(); } } }, '', { disabled: bad || E.it.held, title: E.it.held ? 'It needs real photos of the piece first' : null }) : null,
    E.it.status === 'posted' ? btn('Not posted', null, () => status('approved')) : btn('Posted', null, () => status('posted'), '', { title: 'I posted it myself' }),
    E.it.status === 'posted' ? null : btn(E.it.status === 'approved' ? 'Approved' : 'Approve', 'check', () => status(E.it.status === 'approved' ? 'idea' : 'approved'), 'go', { disabled: bad && E.it.status !== 'approved' })]),
  ].filter(Boolean));
}
/** The finished reel, with its music. */
function watch() {
  const d = document.getElementById('small'), src = `/out/${E.id.replace(/[^a-z0-9-]/gi, '_')}/reel.mp4?${E.it.made.stamp}`;
  const name = `winniee-${E.it.date}-${E.it.format}.mp4`;
  d.replaceChildren(h('div', { class: 'watch' },
    h('video', { src, controls: true, autoplay: true, loop: true, playsInline: true }),
    h('div', { class: 'row' },
      h('a', { class: 'btn go', href: `${src}&save=${name}`, download: name }, icon('down'), 'Download MP4'),
      btn('Delete', 'trash', async (e) => {
        if (!confirm('Delete this reel?')) return;
        const ok = await tryIt(async () => { E.dirty = false; await post('delete', { id: E.id }); return true; }, e.currentTarget);
        if (ok) { E.gone = true; d.close(); api.close(); }
      }, 'warn'),
      btn('Close', 'x', () => d.close()))));
  d.onclose = () => { d.replaceChildren(); d.onclose = null; };
  if (!d.open) d.showModal();
}

function paintLeft() {
  const adds = ['text', 'piece', 'photo', 'shape', 'group', 'box', 'card', 'list', 'chat', 'arrow'];
  const rows = [...sc().layers].reverse().map((l) => {
    const row = h('div', { class: `lay ${E.sel.has(l.id) ? 'on' : ''} ${l.hide ? 'off' : ''}`, draggable: true, onclick: (e) => { pickLayer(l, e.shiftKey); }, ondblclick: () => startTyping(l),
      ondragstart: (e) => e.dataTransfer.setData('text/lay', l.id), ondragover: (e) => { e.preventDefault(); row.classList.add('drop'); }, ondragleave: () => row.classList.remove('drop'),
      ondrop: (e) => { e.preventDefault(); row.classList.remove('drop'); const id = e.dataTransfer.getData('text/lay'); if (id && id !== l.id) change((d, s) => { const i = s.layers.findIndex((x) => x.id === id), [m] = s.layers.splice(i, 1); s.layers.splice(s.layers.findIndex((x) => x.id === l.id) + 1, 0, m); }); } },
    icon(l.type === 'piece' ? 'piece' : l.type), h('span', {}, nameOf(l)),
    h('button', { title: l.lock ? 'Unlock' : 'Lock', 'aria-label': 'Lock', class: l.lock ? 'set' : '', onclick: (e) => { e.stopPropagation(); change((d, s) => { const x = s.layers.find((q) => q.id === l.id); if (x.lock) delete x.lock; else x.lock = true; }); } }, icon(l.lock ? 'lock' : 'unlock')),
    h('button', { title: l.hide ? 'Show' : 'Hide', 'aria-label': 'Hide', class: l.hide ? 'set' : '', onclick: (e) => { e.stopPropagation(); change((d, s) => { const x = s.layers.find((q) => q.id === l.id); if (x.hide) delete x.hide; else x.hide = true; }); } }, icon(l.hide ? 'shut' : 'eye')));
    return row;
  });
  const y = E.left.querySelector('.lays')?.scrollTop ?? 0;
  E.left.replaceChildren(h('div', { class: 'adds' }, adds.map((t) => h('button', { onclick: () => add(t) }, icon(t), NAMES[t]))), h('div', { class: 'lays' }, rows));
  E.left.querySelector('.lays').scrollTop = y;
}
function pickLayer(l, more) {
  if (E.typing && E.typing !== l.id) endTyping();
  if (more) { if (E.sel.has(l.id)) E.sel.delete(l.id); else E.sel.add(l.id); } else E.sel = new Set([l.id]);
  E.tab = 'layer';
  // Something that is only there for a moment: go to that moment.
  if (l.span && reel() && !onShow(l)) E.t = (durOf() - 0.28) * (l.span[0] + (l.span[1] - l.span[0]) * 0.55);
  paintSide();
  redraw();
}
function paintSide() {
  paintLeft();
  const side = E.side, y = side.scrollTop;
  const tabs = h('div', { class: 'tabs' }, [['layer', E.sel.size > 1 ? `${E.sel.size} picked` : one() ? NAMES[one().type] : 'Layer'], ['picture', 'Picture'], ['style', 'Style'], ['post', 'Post']].map(([k, l]) => h('button', { class: E.tab === k ? 'on' : '', disabled: k === 'layer' && !E.sel.size, onclick: () => { E.tab = k; paintSide(); } }, l)));
  side.replaceChildren(tabs, h('div', { class: 'body' }, panel(E, api)));
  side.scrollTop = y;
}
function paintStrip(light = false) {
  if (!E?.strip) return;
  const total = timeline(E.doc, bpm()).total;
  if (light && E.strip.children.length) {
    // Only what changed: the picture being worked on.
    E.strip.querySelectorAll('.sl1').forEach((el, i) => el.classList.toggle('on', i === E.i));
    if (E.strip.querySelectorAll('.sl1').length === E.doc.scenes.length) {
      clearTimeout(E.thumbT);
      E.thumbT = setTimeout(() => { if (E) { const c = E.strip.querySelectorAll('.sl1 canvas')[E.i]; if (c) drawInto(c, E.doc, E.i, 120, { three: solidNow(sc()) }).catch(() => {}); const s = E.strip.querySelector('.secs'); if (s) s.textContent = `${total.toFixed(1)} s`; } }, 250);
      return;
    }
  }
  const tiles = E.doc.scenes.map((s, i) => h('div', { class: `sl1 ${i === E.i ? 'on' : ''}`, draggable: true, onclick: () => goto(i), ondragstart: (e) => e.dataTransfer.setData('text/scene', String(i)), ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); const f = e.dataTransfer.getData('text/scene'); if (f !== '') moveScene(Number(f), i); } },
    (() => { const c = h('canvas', { width: 120, height: 150 }); drawInto(c, E.doc, i, 120, { three: solidNow(s) }).catch(() => {}); return c; })(),
    h('span', { class: 'no' }, i + 1),
    h('div', { class: 'acts' }, h('button', { title: 'Copy', 'aria-label': 'Copy picture', onclick: (e) => { e.stopPropagation(); copyScene(i); } }, icon('dup')), h('button', { title: 'Delete', 'aria-label': 'Delete picture', onclick: (e) => { e.stopPropagation(); removeScene(i); } }, icon('trash')))));
  const plus = h('button', { class: 'sl1 add', title: 'Add a picture', 'aria-label': 'Add a picture', onclick: (e) => pop(e.currentTarget, h('div', { class: 'lays2' }, LAYOUTS.map(([k, l]) => h('button', { onclick: () => { closePop(); addScene(k); } }, (() => { const r = layoutScene(k, E.doc, app.d); return thumb(() => ({ ...E.doc, slots: r.slots, scenes: [r.scene] }), 96); })(), h('span', {}, l)))), { width: 470 }) }, icon('plus'));
  E.head = reel() ? h('input', { type: 'range', class: 'head', min: 0, max: total, step: 0.02, value: timeline(E.doc, bpm()).shots[E.i].at + now(), 'aria-label': 'Time', oninput: (e) => {
    const tl = timeline(E.doc, bpm()), t = Number(e.target.value), i = Math.max(0, tl.shots.findLastIndex((x) => t >= x.at));
    if (E.playing) stop();
    if (i !== E.i) { E.i = i; E.sel.clear(); paintSide(); E.strip.querySelectorAll('.sl1').forEach((el, n) => el.classList.toggle('on', n === i)); }
    E.t = Math.max(0.01, t - tl.shots[i].at);
    redraw();
  } }) : null;
  E.strip.replaceChildren(...[
    reel() ? btn('', E.playing ? 'pause' : 'play', play, 'go', { name: 'Play' }) : null,
    h('div', { class: 'sls' }, tiles, plus),
    reel() ? h('div', { class: 'scrub' }, E.head, h('span', { class: 'secs soft' }, `${total.toFixed(1)} s`)) : null,
    h('div', { class: 'tools' }, h('button', { class: E.safe ? 'on' : '', title: 'Instagram’s edges', 'aria-label': 'Instagram’s edges', onclick: (e) => { E.safe = !E.safe; e.currentTarget.classList.toggle('on', E.safe); overlay(); } }, icon('safe')), h('button', { title: 'Smaller', 'aria-label': 'Smaller', onclick: () => { E.zoom = Math.max(0.4, E.zoom / 1.2); redraw(); } }, '–'), h('button', { title: 'Fit', 'aria-label': 'Fit', onclick: () => { E.zoom = 1; redraw(); } }, 'Fit'), h('button', { title: 'Bigger', 'aria-label': 'Bigger', onclick: () => { E.zoom = Math.min(4, E.zoom * 1.2); redraw(); } }, '+')),
  ].filter(Boolean));
}
function paintAll() {
  if (!E) return;
  paintTop();
  paintSide();
  paintStrip();
  redraw();
}

/* ------------------------------ keys and dropping ------------------------------ */

function keys(e) {
  if (!E || !sheet().open || document.getElementById('small').open) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '') && document.activeElement.type !== 'range' && document.activeElement.type !== 'checkbox' && document.activeElement.type !== 'color';
  if (e.key === 'Escape') {
    if (popOpen()) { e.preventDefault(); return closePop(); }
    if (E.typing) { e.preventDefault(); return endTyping(); }
    if (E.orbit) { e.preventDefault(); E.orbit = false; paintSide(); return overlay(); }
    if (E.sel.size) { e.preventDefault(); E.sel.clear(); E.tab = 'picture'; paintSide(); return overlay(); }
    return;
  }
  if (typing) return;
  const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  const go = (fn) => { e.preventDefault(); fn(); };
  if (ctrl && k === 'z') return go(() => (e.shiftKey ? step(E.fut, E.hist) : step(E.hist, E.fut)));
  if (ctrl && k === 'y') return go(() => step(E.fut, E.hist));
  if (ctrl && k === 'c') return go(copyLayers);
  if (ctrl && k === 'v') return go(pasteLayers);
  if (ctrl && k === 'x') return go(() => { copyLayers(); remove(); });
  if (ctrl && k === 'd') return go(duplicate);
  if (ctrl && k === 'a') return go(() => { E.sel = new Set(sc().layers.filter((l) => !l.lock && !l.hide).map((l) => l.id)); E.tab = 'layer'; paintSide(); overlay(); });
  if (ctrl && k === 's') return go(() => saveNow());
  if (k === 'delete' || k === 'backspace') return go(remove);
  if (k === ' ' && reel()) return go(play);
  if (k === 'enter' && one()) return go(() => startTyping(one()));
  if (k === '[' || k === ']') return go(() => order(k === ']' ? 1 : -1));
  if (k === 'pagedown' || k === 'pageup') return go(() => goto(E.i + (k === 'pagedown' ? 1 : -1)));
  if (k.startsWith('arrow') && E.sel.size) {
    const n = e.shiftKey ? 20 : 2, dx = k === 'arrowleft' ? -n : k === 'arrowright' ? n : 0, dy = k === 'arrowup' ? -n : k === 'arrowdown' ? n : 0;
    return go(() => {
      const rs = picked().filter((l) => !l.lock).map((l) => [l.id, E.rects.get(l.id)]);
      change((d, s) => rs.forEach(([id, r]) => { const x = s.layers.find((q) => q.id === id); free(x, [r.x + dx, r.y + dy, r.w, x.type === 'text' ? x.box[3] : r.h]); }));
    });
  }
}
async function dropFiles(files, p) {
  for (const f of [...files].filter((x) => /^(image|video)\//.test(x.type))) {
    toast('Adding…');
    const m = await tryIt(() => upload('media', f));
    if (!m || !E) continue;
    const l = p ? hit(p) : one();
    if (l && (l.type === 'piece' || l.type === 'photo')) change((d, s) => { const x = s.layers.find((q) => q.id === l.id); x.src = m.src; if (x.type === 'piece') { x.look = 'file'; x.move = m.clip ? 'still' : 'zoom'; } });
    else add('photo', { src: m.src, ...(p ? { box: [p.x - 300, p.y - 300, 600, 600] } : {}) });
  }
}

/* ------------------------------ opening ------------------------------ */

const FLIP = { ink: 'parchment', muted: 'mist', forest: 'gold' }, BACK = { parchment: 'ink', white: 'ink', mist: 'muted', gold: 'forest' };
const isDark = (c) => { const n = parseInt(ink(E.doc, app.d, c).slice(1, 7), 16); return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) < 120; };
/** A ground gone from light to dark, or back: the brand's own inks on it follow, so the words still read. */
function reink(scene, from, to) {
  if (isDark(from) === isDark(to)) return;
  const map = isDark(to) ? FLIP : BACK;
  const boxes = scene.layers.filter((l) => l.type === 'shape' && l.shape !== 'line' && l.fill !== 'none' && !l.hide).map((l) => E.rects?.get(l.id)).filter(Boolean);
  for (const l of scene.layers) {
    if (!['text', 'list', 'arrow'].includes(l.type) || l.back) continue;
    const r = E.rects?.get(l.id);
    if (r && boxes.some((b) => r.x + 4 >= b.x && r.y + 4 >= b.y && r.x < b.x + b.w && r.y + r.h / 2 < b.y + b.h)) continue;
    if (map[l.color ?? 'ink']) l.color = map[l.color ?? 'ink'];
    if (l.rule && map[l.rule]) l.rule = map[l.rule];
  }
}
/** A group as pieces of their own, each to be moved as it likes. */
function apart(l) {
  const r = E.rects.get(l.id), n = l.slots.length;
  if (!r || !n) return;
  const cells = n === 1 ? [[0, 0, 1, 1]] : n === 2 ? [[0, 0, 0.55, 0.5], [0.45, 0.5, 0.55, 0.5]] : n === 3 ? [[0, 0, 0.5, 0.5], [0.5, 0.02, 0.5, 0.5], [0.2, 0.5, 0.6, 0.5]] : l.slots.map((_, i) => [(i % 2) * 0.5, Math.floor(i / 2) / Math.ceil(n / 2), 0.5, 1 / Math.ceil(n / 2)]);
  const made = l.slots.map((slot, i) => ({ id: newId(), type: 'piece', slot, look: l.look ?? '3d', move: l.look === 'cut' ? 'drift' : 'sweep', box: [r.x + cells[i][0] * r.w, r.y + cells[i][1] * r.h, cells[i][2] * r.w, cells[i][3] * r.h].map(Math.round), ...(reel() ? { in: { type: 'pop', at: i * (l.gap ?? 0.5) } } : {}) }));
  change((d, s) => { const at = s.layers.findIndex((x) => x.id === l.id); s.layers.splice(at, 1, ...made); });
  E.sel = new Set([made[0].id]);
  paintAll();
}
const STYLE = 'charcha-style';
/** Everything about how a layer looks and moves, without what it says or shows. */
function copyStyle() {
  const l = one();
  if (!l) return;
  const { id, box, flow, flow0, text, slot, slots, src, items, messages, label, tile, full, scene, lock, hide, name, ...look } = l;
  void [id, box, flow, flow0, text, slot, slots, src, items, messages, label, tile, full, scene, lock, hide, name];
  try { localStorage.setItem(STYLE, JSON.stringify(look)); } catch { /* private window */ }
  toast('Style copied');
}
function pasteStyle() {
  let c = null;
  try { c = JSON.parse(localStorage.getItem(STYLE)); } catch { /* nothing there */ }
  if (!c) return;
  change((d, s) => {
    for (const l of s.layers) {
      if (!E.sel.has(l.id)) continue;
      const { type, look, ...rest } = c;
      if (l.type === type) Object.assign(l, rest, look && (look !== 'file' && look !== 'real') ? { look } : {});
      // A camera move fits anything in 3D; a font fits anything with words.
      else for (const k of ['pose', 'move', 'shadow', 'font', 'weight', 'italic', 'color', 'in', 'out', 'op', 'rot']) if (k in rest && (k === 'move' ? l.type === 'piece' : true)) l[k] = structuredClone(rest[k]);
    }
  });
}
const api = {
  change, patch, paintSide, paintTop, redraw, overlay, add, remove, duplicate, order, align, swap, addSlot, goto, copyLayers, pasteLayers, copyStyle, pasteStyle, apart, reink, startTyping, saveNow, reopen, durOf, reel, sc, one, picked, captionOf, problemsOf, free,
  get which() { return E.which; },
  set which(v) { E.which = v; E.t = !reel() || v === 'both' ? null : v === 'start' ? 0.02 : Math.max(0.1, durOf() - 0.3); redraw(); },
  orbit: (on) => { E.orbit = on; paintSide(); overlay(); },
  bpm, SIZES, TRANS,
  close: () => sheet().close(),
};

/** An ad's picture, in the same editor. ad: { key, name, doc, edited, fresh, done } */
export const openAd = (ad) => open({ id: ad.key, kind: ad.doc.kind, status: 'idea', params: {}, problems: [], doc: ad.edited ? ad.doc : undefined }, { ad });
export const openEditor = (id, o = {}) => { const it = structuredClone(app.state.items.find((x) => x.id === id)); if (it) return open(it, o); };
async function open(it, { scene = 0, ad = null } = {}) {
  const d = sheet();
  if (d.open) d.close();
  const { poseFor } = await import('/shared/poses.js');
  const { family } = await import('/engine/layers.js');
  E = {
    id: it.id, it, ad, doc: structuredClone(ad ? ad.doc : docOf(it)), edited: Boolean(it.doc), i: 0, sel: new Set(), tab: 'picture', t: null, playing: false, hist: [], fut: [], before: null, which: 'both', orbit: false, safe: false, zoom: 1, dirty: false, typing: null, guides: [], k: 0.4, rects: new Map(),
    poseOf: (l) => poseFor(l, Number.isInteger(l.slot) && Boolean(app.d.real?.[E.doc.slots[l.slot]]?.some((m) => m.cut))),
    css: (l) => `"${family(E.doc, app.d, l.font)}", ${l.font === 'body' ? '"Jost", sans-serif' : '"Cormorant", Georgia, serif'}`,
    family: (f) => family(E.doc, app.d, f),
  };
  E.i = Math.min(scene, E.doc.scenes.length - 1);
  E.canvas = h('canvas', { width: 540, height: 675 });
  E.over = h('div', { class: 'over' });
  E.wait = h('div', { class: 'cutting', hidden: true }, 'Cutting out…');
  E.wrap = h('div', { class: 'wrap' }, E.canvas, E.over, E.wait);
  cutting.late = () => { if (E) { redraw(); paintStrip(true); if (E.tab === 'layer' && !document.activeElement?.matches?.('.side input, .side textarea')) paintSide(); } };
  E.stage = h('div', { class: 'stage2' }, E.wrap);
  E.top = h('div', { class: 'top2' });
  E.left = h('div', { class: 'left2' });
  E.side = h('div', { class: 'side' });
  E.strip = h('div', { class: 'strip2' });
  d.className = 'full';
  d.replaceChildren(h('div', { class: 'ed2' }, E.top, E.left, E.stage, E.side, E.strip));
  E.wrap.addEventListener('pointerdown', down);
  E.wrap.addEventListener('dblclick', (e) => { const l = hit(point(e)); if (!l) return; if (l.type === 'piece') { const b = E.top.querySelectorAll('.slots button')[l.slot]; pop(b ?? E.wrap, pieceGrid(E.doc.slots[l.slot], (x) => { closePop(); swap(l.slot, x); }), { width: 460 }); } else startTyping(l); });
  E.stage.addEventListener('pointerdown', (e) => { if (e.target === E.stage && E.sel.size) { E.sel.clear(); E.tab = 'picture'; paintSide(); overlay(); } });
  E.stage.addEventListener('wheel', wheel, { passive: false });
  E.stage.addEventListener('dragover', (e) => e.preventDefault());
  E.stage.addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer.files.length) dropFiles(e.dataTransfer.files, point(e)); });
  const ro = new ResizeObserver(() => redraw());
  ro.observe(E.stage);
  const onkey = (e) => keys(e);
  addEventListener('keydown', onkey);
  const onpaste = (e) => { if (E && e.clipboardData?.files?.length && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '')) { e.preventDefault(); dropFiles(e.clipboardData.files); } };
  addEventListener('paste', onpaste);
  d.oncancel = (e) => { if (popOpen() || E.typing || E.sel.size || E.orbit) e.preventDefault(); };
  d.onclose = async () => {
    closePop();
    if (E?.typing) endTyping();
    E.playing = false;
    ro.disconnect();
    removeEventListener('keydown', onkey);
    removeEventListener('paste', onpaste);
    await saveNow();
    const was = E?.ad;
    E = null;
    d.replaceChildren();
    d.className = '';
    d.onclose = null;
    if (was) was.done(); else app.refresh();
  };
  d.showModal();
  paintAll();
  // The 3D starts loading at once, so the first swap is quick.
  load3d().then(() => redraw());
}
