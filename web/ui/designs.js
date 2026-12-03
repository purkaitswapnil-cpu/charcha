// Designs: every design of both brands, to look through. Winniee (from the reels, new designs) and Noire (pieces, wire line).
import { app, call, h, seg } from './core.js';

const N = { list: null, brand: 'winniee', group: '', cat: '', colour: '', shown: 120 };
const BRANDS = [['winniee', 'Winniee'], ['noire', 'Noire']];
const GROUPS = { winniee: [['reels', 'From reels'], ['new', 'New designs']], noire: [['pieces', 'Pieces'], ['wire', 'Wire line']] };
const CAT = { earrings: 'Earrings', necklaces: 'Necklaces', rings: 'Rings', bracelets: 'Bracelets', anklets: 'Anklets', 'arm-cuffs': 'Arm cuffs', 'ear-cuffs': 'Ear cuffs', 'hand-chains': 'Hand chains', chokers: 'Chokers', 'body-chains': 'Body chains', hair: 'Hair' };
let shut = null;
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const label = (c) => CAT[c] ?? cap(c.replace(/-/g, ' '));
const counts = (list, key) => Object.entries(list.reduce((m, x) => { for (const v of [].concat(x[key] ?? [])) if (v) m[v] = (m[v] ?? 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);

/** One design, big: all its photos side by side to swipe through, its words, and arrows to the next design. */
function show(list, i) {
  const x = list[i];
  shut?.();
  const go = (k) => { if (list[i + k]) show(list, i + k); };
  const strip = h('div', { class: 'nds' }, x.photos.map((p) => h('img', { src: p.src, alt: x.name, loading: 'lazy' })));
  const dots = x.photos.length > 1 ? h('div', { class: 'ndd' }, x.photos.map((_, k) => h('i', { class: k ? '' : 'on' }))) : null;
  strip.addEventListener('scroll', () => { const k = Math.round(strip.scrollLeft / Math.max(1, strip.clientWidth)); dots?.querySelectorAll('i').forEach((d, j) => d.classList.toggle('on', j === k)); }, { passive: true });
  const el = h('div', { class: 'ndo', role: 'dialog', 'aria-label': x.name, onclick: (e) => { if (e.target === el) close(); } },
    h('figure', {},
      strip, dots,
      h('figcaption', {},
        h('div', { class: 'row' },
          h('button', { class: 'btn ic', 'aria-label': 'Previous design', disabled: !list[i - 1], onclick: () => go(-1) }, '‹'),
          h('b', { style: 'flex:1;text-align:center' }, x.name), h('span', { class: 'soft' }, `${i + 1} / ${list.length}`),
          h('button', { class: 'btn ic', 'aria-label': 'Next design', disabled: !list[i + 1], onclick: () => go(1) }, '›')),
        x.text ? h('p', {}, x.text) : null,
        h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' }, [label(x.category), ...x.colours.map(cap), x.tag].filter(Boolean).map((t) => h('span', { class: 'chip' }, t))))));
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  const close = () => { el.remove(); removeEventListener('keydown', key); shut = null; };
  shut = close;
  addEventListener('keydown', key);
  document.body.append(el);
}

export function designs(top) {
  if (!N.list) {
    call('GET', 'new-designs').then((l) => { N.list = l; if (app.view === 'designs') app.draw(); }, () => {});
    return [top('Designs')];
  }
  const reset = (k) => (v) => { N[k] = v; if (k === 'brand') { N.group = ''; N.cat = ''; N.colour = ''; } if (k === 'group') { N.cat = ''; N.colour = ''; } if (k === 'cat') N.colour = ''; N.shown = 120; app.draw(); };
  const brand = N.list.filter((x) => x.brand === N.brand);
  const inGroup = brand.filter((x) => !N.group || x.group === N.group);
  const inCat = inGroup.filter((x) => !N.cat || x.category === N.cat);
  const list = inCat.filter((x) => !N.colour || x.colours.includes(N.colour));
  const n = (b, g) => N.list.filter((x) => x.brand === b && (!g || x.group === g)).length;
  const pick = (name, all, options, value, set) => h('select', { 'aria-label': name, onchange: (e) => set(e.target.value) },
    h('option', { value: '' }, all), options.map(([k, c]) => h('option', { value: k, selected: k === value }, `${name === 'Colour' ? cap(k) : label(k)} · ${c}`)));
  return [
    top('Designs', h('span', { class: 'chip' }, String(list.length))),
    h('div', { class: `ndf ${N.brand}` },
      seg(BRANDS.map(([k, l]) => [k, `${l} · ${n(k)}`]), N.brand, reset('brand')),
      seg([['', 'All'], ...GROUPS[N.brand].map(([k, l]) => [k, `${l} · ${n(N.brand, k)}`])], N.group, reset('group')),
      h('div', { class: 'ndp' },
        pick('Category', 'Every category', counts(inGroup, 'category'), N.cat, reset('cat')),
        pick('Colour', 'Every colour', counts(inCat, 'colours'), N.colour, reset('colour')))),
    h('div', { class: `ndg ${N.brand}` }, list.slice(0, N.shown).map((x, i) => h('button', { title: x.name, onclick: () => show(list, i) },
      h('img', { src: x.photos[0].thumb, alt: x.name, loading: 'lazy' }), x.photos.length > 1 ? h('span', { class: 'ndc' }, String(x.photos.length)) : null))),
    list.length > N.shown ? h('div', { style: 'text-align:center;margin:22px 0' }, h('button', { class: 'btn', onclick: () => { N.shown += 240; app.draw(); } }, `More · ${list.length - N.shown}`)) : null,
  ];
}
