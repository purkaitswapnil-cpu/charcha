// The photo studio: any piece, on any cloth, from any angle. Used on its own screen and from inside a post.
import { call, btn, h, icon, post, seg, toast, tryIt } from './core.js';
import { app } from './core.js';

export const ST = { slug: null, backdrop: 'none', elevation: 58, azimuth: 0, light: -35, zoom: 0.76, close: false, shape: 'feed' };
export const BACK = { none: null, ivory: '#f1ebe2', stone: '#e8dfd3', blush: '#ead6d0', roseSilk: '#e3c6c0', maroonSilk: '#6a2a38', handloomPlain: '#efe8dc', handloomIvory: '#d9cdb4', linenStone: '#e0d6c8' };

/** The picture and its controls. onShot(src): after a photo is taken. pick: may the piece be changed here? */
export function studioPanel({ onShot, pick = true, label = 'Shoot' }) {
  ST.slug ??= app.d.live[0].slug;
  let timer, n = 0;
  const img = h('img', { alt: '' });
  img.style.visibility = 'hidden';
  const wait = h('div', { class: 'bar wait' }, h('i', { style: 'width:60%' }));
  wait.style.visibility = 'hidden';
  const big = h('div', { class: 'big' }, img, wait);
  const draft = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const k = ++n;
      wait.style.visibility = 'visible';
      const r = await tryIt(() => post('shoot', { ...ST, draft: true }));
      if (k !== n) return;
      wait.style.visibility = 'hidden';
      if (r) { img.src = r.image; img.style.visibility = 'visible'; big.classList.toggle('bare', ST.backdrop === 'none'); }
    }, 160);
  };
  const slider = (name, key, min, max, step = 1) => {
    const i = h('input', { type: 'range', min, max, step, value: ST[key], 'aria-label': name, oninput: (e) => { ST[key] = Number(e.target.value); draft(); } });
    return { el: h('label', { class: 'f' }, name, i), set: () => (i.value = ST[key]) };
  };
  const s = [slider('Height', 'elevation', 14, 86), slider('Turn', 'azimuth', -70, 70), slider('Light', 'light', -160, 160), slider('Size', 'zoom', 0.35, 1.1, 0.01)];
  // Dragging the picture turns the piece.
  let from = null;
  big.addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY, a: ST.azimuth, el: ST.elevation }; big.setPointerCapture(e.pointerId); });
  big.addEventListener('pointermove', (e) => {
    if (!from) return;
    ST.azimuth = Math.round(Math.max(-70, Math.min(70, from.a - (e.clientX - from.x) * 0.35)));
    ST.elevation = Math.round(Math.max(14, Math.min(86, from.el + (e.clientY - from.y) * 0.25)));
    for (const x of s) x.set();
    draft();
  });
  big.addEventListener('pointerup', () => (from = null));
  const sw = h('div', { class: 'sw' });
  const paintSw = () => sw.replaceChildren(...Object.entries(BACK).map(([k, c]) => h('button', { class: `${ST.backdrop === k ? 'on' : ''} ${c ? '' : 'none'}`, style: c ? `background:${c}` : '', title: c ? k : 'No background', 'aria-label': c ? k : 'No background', onclick: () => { ST.backdrop = k; paintSw(); draft(); } })));
  paintSw();
  const shape = h('div'), close = h('div');
  const paintSegs = () => {
    shape.replaceChildren(seg([['feed', '4:5'], ['square', '1:1'], ['tall', '9:16']], ST.shape, (v) => { ST.shape = v; img.style.visibility = 'hidden'; paintSegs(); draft(); }));
    close.replaceChildren(seg([[false, 'Whole'], [true, 'Close']], ST.close, (v) => { ST.close = v; ST.zoom = v ? 0.92 : 0.76; s[3].set(); paintSegs(); draft(); }));
  };
  paintSegs();
  draft();
  return h('div', { class: 'studio' }, big,
    h('div', { class: 'col' },
      pick ? h('select', { 'aria-label': 'Piece', onchange: (e) => { ST.slug = e.target.value; draft(); } }, app.d.live.map((p) => h('option', { value: p.slug, selected: p.slug === ST.slug }, p.name))) : h('b', {}, app.d.piece(ST.slug)?.name),
      h('div', { class: 'row' }, shape, close), sw, ...s.map((x) => x.el),
      btn(label, 'studio', async (e) => { const r = await tryIt(() => post('shoot', { ...ST }), e.currentTarget); if (r) { if (r.cut) (app.d.cuts ??= {})[`/shots/${r.name}`] = r.cut; onShot(`/shots/${r.name}`, r.shots); } }, 'go')));
}

/** The Studio screen's shelf of photos. */
export function shelf(onPost) {
  const el = h('div', { class: 'shots' });
  const paint = (list) => el.replaceChildren(...list.map((n) => h('div', {}, h('img', { src: `/shots/${n}`, loading: 'lazy', alt: n }), h('div', { class: 'row' },
    btn('', 'post', (e) => onPost(n, e.currentTarget), '', { name: 'Make a post' }),
    h('a', { class: 'btn ic', href: /-cut(-real)?\.jpg$/.test(n) ? `/nobg/shots_${n}/png.png?save=${n.replace(/\.jpg$/, '.png')}` : `/shots/${n}?save=${n}`, 'aria-label': 'Save' }, icon('down')),
    btn('', 'trash', async () => { if (confirm('Delete this photo?')) paint(await post('shot-delete', { name: n })); }, '', { name: 'Delete' })))));
  call('GET', 'shots').then(paint);
  return { el, paint: (list) => { paint(list); toast('Saved'); } };
}
