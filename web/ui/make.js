// Make: choose the kind, the type, the style and the piece, or leave any of them to be suggested. Suggestions are drawn
// here and kept only when one is taken.
import { inr } from '/shared/data.js';
import { FORMATS, build, format } from '/shared/formats.js';
import { STYLES, style } from '/shared/styles.js';
import { FPS, frame, prepare, timeline } from '/engine/layers.js';
import { app, btn, call, h, icon, load3d, post, seg, solidSlugs, three, thumb, toast, tryIt, warm } from './core.js';
import { styleThumb } from './controls.js';
import { KIND, openEditor } from './editor.js';

const S = () => app.state.settings;
export const M = { kind: null, format: null, look: null, tone: null, slug: null, date: null, seed: 1, n: 4, ideas: null, taken: new Map() };
/** Opens Make with some of it chosen. */
export function makeMore(p = {}) {
  Object.assign(M, { kind: null, format: null, look: null, slug: null, ideas: null, taken: new Map(), seed: M.seed + 1 }, p);
  app.go('make');
}
export const docFor = (x) => build({ texts: {}, caption: null, ...x }, app.d, S()).doc;
const styleName = (x) => (x.look ? style(x.look)?.name : 'Winniee');
/** A sample of a style, on a piece. */
const sample = (id) => styleThumb(id, { slug: M.slug, tone: M.tone ?? S().designs?.tone });

/** Plays a reel's suggestion while it's pointed at. */
function player(canvas, x) {
  let on = false, t0 = 0;
  const doc = docFor(x), tl = timeline(doc, 104);
  const step = (now) => {
    if (!on) return;
    const t = ((now - t0) / 1000) % tl.total, m = three();
    const ok = m && solidSlugs(doc).every((s) => !m.has(s) || m.isWarm(s) || app.d.real?.[s]);
    try { frame(canvas.getContext('2d'), doc, tl, Math.floor(t * FPS) / FPS, { w: canvas.width, h: canvas.height, d: app.d, three: ok ? m : null }); } catch { on = false; }
    setTimeout(() => requestAnimationFrame(step), 30);
  };
  return {
    start: async () => { if (on) return; on = true; await Promise.all(doc.scenes.map((sc) => prepare(doc, sc, app.d))); load3d().then(() => warm(solidSlugs(doc))); t0 = performance.now(); requestAnimationFrame(step); },
    stop: () => { on = false; },
  };
}

/** Adds a suggestion to the plan. */
async function take(x, { next = false } = {}) {
  const it = await post('new', { idea: x, date: M.date, next });
  M.taken.set(x.id, it.id);
  return it;
}
function card(x) {
  const f = format(x.format), done = M.taken.get(x.id);
  const c = thumb(() => docFor(x), 300);
  const pv = h('button', { class: 'pv2', 'aria-label': `Edit ${f.name}, ${styleName(x)}`, onclick: async (e) => { const id = M.taken.get(x.id) ?? (await tryIt(() => take(x), e.currentTarget))?.id; if (id) { await app.refresh(); openEditor(id); } } }, c, x.kind === 'reel' ? h('span', { class: 'play' }, icon('play')) : null, h('span', { class: 'ed1' }, icon('edit'), 'Edit'));
  if (x.kind === 'reel') { const p = player(c, x); pv.addEventListener('pointerenter', p.start); pv.addEventListener('pointerleave', p.stop); pv.addEventListener('click', p.stop); }
  const add = done ? h('span', { class: 'chip ok' }, 'Added') : btn('', 'plus', async (e) => { const it = await tryIt(() => take(x, { next: true }), e.currentTarget); if (it) { toast(`Added to ${it.date.slice(8)}/${it.date.slice(5, 7)}`); await app.refresh(); } }, '', { name: 'Add to the plan' });
  return h('article', { class: `idea2 ${x.kind}` }, pv, h('div', { class: 'row', style: 'flex-wrap:nowrap' }, h('div', { style: 'flex:1;min-width:0' }, h('b', {}, styleName(x)), h('div', { class: 'soft' }, `${KIND[x.kind]} · ${f.name}`)), add));
}

let asking = 0;
async function ask(grid, more = false) {
  const me = ++asking;
  if (!more) M.ideas = null;
  const n = 8, list = await tryIt(() => post('ideas', { n, kind: M.kind, format: M.format, look: M.look, tone: M.tone, slug: M.slug, date: M.date, seed: M.seed + (M.ideas?.length ?? 0) * 131 }));
  if (me !== asking || !list) return;
  M.ideas = [...(M.ideas ?? []), ...list];
  paint(grid);
}
function paint(grid) {
  grid.replaceChildren(...(M.ideas ?? []).map(card), M.ideas ? h('button', { class: 'moreb', onclick: (e) => { e.currentTarget.disabled = true; M.seed += 17; ask(grid, true); } }, icon('spark'), 'More') : h('p', { class: 'soft' }, '…'));
  if (M.ideas && !M.ideas.length) grid.replaceChildren(h('p', { class: 'soft' }, 'Nothing fits. Change a choice.'));
}

export function make(top) {
  M.date ??= app.state.today;
  const grid = h('div', { class: 'ideas2' });
  const set = (p) => { Object.assign(M, p, { ideas: null, taken: new Map(), seed: M.seed + 1 }); app.draw(); };
  const kinds = FORMATS.filter((f) => !M.kind || f.kinds.includes(M.kind));
  if (M.format && !kinds.some((f) => f.id === M.format)) M.format = null;
  const skip = new Set(S().designs?.skip ?? []);
  const strip = h('div', { class: 'strip3' },
    h('button', { class: M.look === null ? 'on sug' : 'sug', onclick: () => set({ look: null }) }, h('span', { class: 'big' }, icon('spark')), h('span', {}, 'Suggest')),
    h('button', { class: M.look === 'brand' ? 'on' : '', onclick: () => set({ look: 'brand' }) }, sample('brand'), h('span', {}, 'Winniee')),
    STYLES.map((s) => h('button', { class: `${M.look === s.id ? 'on' : ''} ${skip.has(s.id) ? 'off' : ''}`, title: s.name, onclick: () => set({ look: s.id }) }, sample(s.id), h('span', {}, s.name))));
  const pick = h('select', { style: 'width:220px', 'aria-label': 'Piece', onchange: (e) => set({ slug: e.target.value || null }) }, h('option', { value: '' }, 'Any piece'), app.d.live.map((p) => h('option', { value: p.slug, selected: p.slug === M.slug }, `${p.name}, ${inr(p.price)}`)));
  const count = h('select', { style: 'width:72px', 'aria-label': 'How many', onchange: (e) => { M.n = Number(e.target.value); go.lastChild.textContent = `Make ${M.n}`; } }, [1, 2, 3, 4, 6, 8, 10, 12].map((n) => h('option', { value: n, selected: n === M.n }, n)));
  // Takes as many as asked for, puts them on the next free days and makes their files.
  const go = btn(`Make ${M.n}`, 'spark', (e) => tryIt(async () => {
    while ((M.ideas?.filter((x) => !M.taken.has(x.id)).length ?? 0) < M.n) { const had = M.ideas?.length ?? 0; M.seed += 17; await ask(grid, true); if ((M.ideas?.length ?? 0) === had) break; }
    const list = M.ideas.filter((x) => !M.taken.has(x.id)).slice(0, M.n), ids = [];
    for (const x of list) ids.push((await take(x, { next: true })).id);
    toast(`${ids.length} added, making them…`);
    await app.refresh();
    (async () => { for (const id of ids) await post('make', { id }).catch(() => {}); })();
  }, e.currentTarget), 'go');
  if (M.ideas) paint(grid); else ask(grid);
  // The owner's own designs.
  const mine = h('div', {});
  call('GET', 'designs').then((list) => {
    const own = list.filter((g) => !M.kind || g.kind === M.kind);
    if (own.length) mine.replaceChildren(h('h2', { style: 'margin:34px 0 12px' }, 'My designs'), h('div', { class: 'ideas2' }, own.map((g) => h('article', { class: `idea2 own1 ${g.kind}` },
      h('button', { class: 'pv2', onclick: async (e) => { const it = await tryIt(() => post('new', { design: g.id, date: M.date, slugs: M.slug ? [M.slug] : [] }), e.currentTarget); if (it) { await app.refresh(); openEditor(it.id); } } }, thumb(() => ({ ...g.doc, slots: M.slug ? [M.slug, ...g.doc.slots.slice(1)] : g.doc.slots, ...(M.look ? { style: { ...g.doc.style, look: M.look === 'brand' ? undefined : M.look } } : {}) }), 300)),
      h('div', { class: 'row' }, h('b', { style: 'flex:1' }, g.name), btn('', 'trash', async () => { if (confirm(`Delete ${g.name}?`)) { await post('design-delete', { id: g.id }); app.draw(); } }, '', { name: 'Delete design' }))))));
  });
  return [
    top('Make', seg([[null, 'Any'], ...Object.entries(KIND)], M.kind, (v) => set({ kind: v })), pick, h('input', { type: 'date', style: 'width:160px', value: M.date, 'aria-label': 'Date', onchange: (e) => { M.date = e.target.value || app.state.today; } }), count, go),
    h('div', { class: 'chips types' }, h('button', { class: M.format === null ? 'on' : '', onclick: () => set({ format: null }) }, 'Suggest'), kinds.map((f) => h('button', { class: M.format === f.id ? 'on' : '', onclick: () => set({ format: f.id }) }, f.name))),
    strip,
    h('div', { class: 'row', style: 'margin:0 0 18px' }, seg([['own', 'Style’s colours'], ['brand', 'Winniee’s colours']], M.tone ?? S().designs?.tone ?? 'own', (v) => set({ tone: v })), btn('New ideas', 'shuffle', () => set({}))),
    grid, mine,
  ];
}
