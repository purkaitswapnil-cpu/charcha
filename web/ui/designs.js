// New designs: the batches of product photos, to look through.
import { app, call, h, seg } from './core.js';

const N = { list: null, cat: '', inside: '', shown: 120 };
const CAT = { earrings: 'Earrings', necklaces: 'Necklaces', rings: 'Rings', 'bracelets-and-bangles': 'Bracelets', bracelets: 'Bracelets', anklets: 'Anklets' };
let shut = null;
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

/** One design, big, with its words. Arrows and swipes move along the list it was opened from. */
function show(list, i) {
  const x = list[i];
  shut?.();
  const go = (k) => { if (list[i + k]) show(list, i + k); };
  let x0 = null;
  const el = h('div', { class: 'ndo', role: 'dialog', 'aria-label': cap(x.kind), onclick: (e) => { if (e.target === el) close(); },
    ontouchstart: (e) => { x0 = e.touches[0].clientX; }, ontouchend: (e) => { const dx = e.changedTouches[0].clientX - (x0 ?? 0); if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); } },
  h('figure', {},
    h('img', { src: `/new/${x.id}.webp`, alt: x.what }),
    h('figcaption', {},
      h('div', { class: 'row' }, h('b', { style: 'flex:1' }, cap(x.kind)), h('span', { class: 'soft' }, `${i + 1} / ${list.length}`)),
      h('p', {}, cap(x.what)),
      h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' }, [CAT[x.category] ?? x.category, x.metal, x.inside, x.id].filter(Boolean).map((t) => h('span', { class: 'chip' }, t))))));
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  const close = () => { el.remove(); removeEventListener('keydown', key); shut = null; };
  shut = close;
  addEventListener('keydown', key);
  document.body.append(el);
}

export function designs(top) {
  if (!N.list) {
    call('GET', 'new-designs').then((l) => { N.list = l; if (app.view === 'designs') app.draw(); }, () => {});
    return [top('New designs')];
  }
  const cats = [...new Set(N.list.map((x) => x.category))].filter(Boolean);
  const inCat = N.list.filter((x) => !N.cat || x.category === N.cat);
  const insides = Object.entries(inCat.reduce((m, x) => (x.inside ? { ...m, [x.inside]: (m[x.inside] ?? 0) + 1 } : m), {})).sort((a, b) => b[1] - a[1]);
  const list = inCat.filter((x) => !N.inside || x.inside === N.inside);
  const more = () => { N.shown += 240; app.draw(); };
  return [
    top('New designs', h('span', { class: 'chip' }, String(list.length))),
    h('div', { class: 'ndf' },
      seg([['', 'All'], ...cats.map((c) => [c, CAT[c] ?? cap(c)])], N.cat, (v) => { N.cat = v; N.inside = ''; N.shown = 120; app.draw(); }),
      insides.length > 1 ? h('select', { 'aria-label': 'Inside', onchange: (e) => { N.inside = e.target.value; N.shown = 120; app.draw(); } },
        h('option', { value: '' }, 'Anything inside'), insides.map(([k, n]) => h('option', { value: k, selected: k === N.inside }, `${cap(k)} · ${n}`))) : null),
    h('div', { class: 'ndg' }, list.slice(0, N.shown).map((x, i) => h('button', { title: cap(x.what), onclick: () => show(list, i) }, h('img', { src: `/new/${x.id}-s.webp`, alt: x.what, loading: 'lazy' })))),
    list.length > N.shown ? h('div', { style: 'text-align:center;margin:22px 0' }, h('button', { class: 'btn', onclick: more }, `More · ${list.length - N.shown}`)) : null,
  ];
}
