// Posts as documents: what formats make, what a swap carries along, and what may come back from the editor.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { index, inr, photo } from '../web/shared/data.js';
import { FORMATS, SIZES, build, create } from '../web/shared/formats.js';
import { LAYOUTS, SAFE, bankLine, bind, clean, compile, convert, files, layoutScene, removeLayer, say, shown, swap, swapParams, usesModel, words } from '../web/shared/doc.js';
import { DEFAULTS } from '../lib/plan.mjs';
import { held } from '../lib/real.mjs';

const d = index(JSON.parse(fs.readFileSync(new URL('../data/winniee.json', import.meta.url), 'utf8')));
const item = (formatId, kind, n = 0, params = {}) => create({ id: `t${n}-${formatId}`, date: '2026-12-10', time: '10:00', kind, formatId, d, settings: DEFAULTS, params, pick: { date: '2026-12-10', day: d.days.find((x) => x.date === '2026-12-25') } });
const docOf = (formatId, kind, n, params) => build(item(formatId, kind, n, params), d, DEFAULTS).doc;
const all = (fn) => { for (const f of FORMATS) for (const kind of f.kinds) for (let n = 0; n < 5; n++) fn(docOf(f.id, kind, n), f, kind); };
const A = d.piece('amber-sandhya-hoops'), B = d.piece('jharokha-floral-pendant');

test('every format makes a sound document', () => {
  all((doc, f, kind) => {
    const at = `${f.id} ${kind}`;
    assert.deepEqual(doc.size, SIZES[kind]);
    for (const sc of doc.scenes) {
      const ids = sc.layers.map((l) => l.id);
      assert.equal(new Set(ids).size, ids.length, `${at} ${sc.layout}: two layers share a name`);
      for (const l of sc.layers) {
        for (const side of ['top', 'bottom']) if (l.flow?.[side]?.of && l.flow[side].of !== 'none') assert.ok(ids.includes(l.flow[side].of), `${at} ${l.id} stands on ${l.flow[side].of}`);
        if (Number.isInteger(l.slot)) assert.ok(doc.slots[l.slot], `${at} ${l.id} slot`);
      }
    }
    assert.ok(!/undefined|\{\d|NaN/.test(words(doc, d)), `${at}: ${words(doc, d)}`);
  });
});

test('cleaning keeps everything a format makes', () => {
  const tidy = (x) => JSON.parse(JSON.stringify(x, (k, v) => (v === false || v === null || (k === 'in' && v?.type === 'none') ? undefined : v)));
  all((doc, f, kind) => {
    const back = clean(JSON.parse(JSON.stringify(doc)), d, SIZES);
    const strip = (x) => tidy({ ...x, scenes: x.scenes.map((s) => ({ ...s, layers: s.layers.map((l) => Object.fromEntries(Object.entries(l).sort())) })) });
    const a = strip(doc), b = strip(back);
    a.scenes.forEach((s, i) => s.layers.forEach((l, j) => { for (const k of Object.keys(l)) assert.deepEqual(b.scenes[i].layers[j][k], l[k], `${f.id} ${kind} ${s.layout} ${l.id}.${k}`); }));
  });
});

test('a swap changes the picture, the name, the price and keeps the move', () => {
  const doc = docOf('macro', 'reel', 0, { slug: A.slug });
  const moves = (x) => x.scenes.flatMap((s) => s.layers.filter((l) => l.type === 'piece').map((l) => [l.look, l.move, l.box, l.flow]));
  const r = swap(doc, 0, B.slug, d);
  assert.deepEqual(moves(r.doc), moves(doc));
  const t = words(r.doc, d);
  assert.ok(t.includes(B.name) && t.includes(inr(B.price)) && !t.includes(A.name) && !t.includes(inr(A.price)), t);
  assert.deepEqual(shown(r.doc), [B.slug]);
  assert.deepEqual(shown(doc), [A.slug]);
});

test('a swap works in every format, for every piece', () => {
  all((doc, f, kind) => {
    doc.slots.forEach((was, i) => {
      for (const p of [d.live[3], d.live[7], d.live[12], d.live[17]]) {
        const r = swap(doc, i, p.slug, d);
        assert.ok(!/undefined|\{\d/.test(words(r.doc, d)), `${f.id} ${kind}`);
        if (shown(doc).includes(was) && !doc.slots.some((s, j) => j !== i && s === was)) assert.ok(!shown(r.doc).includes(was) || p.slug === was, `${f.id} ${kind} still shows ${was}`);
      }
    });
  });
});

test('a line about the old piece is replaced or pointed out', () => {
  const hook = d.hooks.find((h) => h.screen && h.product === A.slug && h.fits === 'any');
  const doc = docOf('macro', 'reel', 0, { slug: A.slug, hook: hook.id });
  const r = swap(doc, 0, B.slug, d, (t, from, to) => (t === hook.text && from.slug === A.slug ? `About ${to.slug}` : null));
  assert.ok(words(r.doc, d).includes(`About ${B.slug}`));
  const named = structuredClone(doc);
  named.scenes[0].layers.find((l) => l.id === 'title').text = 'Amber light, all day.';
  assert.equal(swap(named, 0, B.slug, d).left.length, 1);
});

test('a bank line shared by several pieces is still changed for a piece it isn’t true of', () => {
  const p = d.piece('phulwari-botanical-pendant');
  assert.equal(bankLine(d.hooks, 'Hold them up to the light.', A, p), 'Hold it up to the light.');
  assert.equal(bankLine(d.hooks, 'Hold them up to the light.', A, d.piece('panna-geometric-studs')), null);
  assert.equal(bankLine(d.hooks, 'Words of my own.', A, p), null);
});

test('a site piece with pictures of its own uses them, and they follow a swap', () => {
  const mine = (slug, n) => ({ ...B, slug, name: slug, ear: null, worn: null, bounds: null, design: true, pictures: 'ai', pics: { product: `/w/images/designs/b01-${n}/product.webp`, thumb: `/w/images/designs/b01-${n}/product-480.webp`, detail: null, styled: null, her: [], more: [] } });
  const d2 = index({ ...d, products: [...d.products, mine('fern-hoops', '0001'), mine('moss-drops', '0002')] });
  assert.equal(photo.thumb('fern-hoops'), '/w/images/designs/b01-0001/product-480.webp');
  assert.equal(photo.styled('fern-hoops'), '/w/images/designs/b01-0001/product.webp', 'no styled picture: its packshot');
  const doc = build(create({ id: 't-own', date: '2026-12-10', time: '10:00', kind: 'post', formatId: 'macro', d: d2, settings: DEFAULTS, params: { slug: 'fern-hoops' }, pick: { date: '2026-12-10' } }), d2, DEFAULTS).doc;
  const l = doc.scenes[0].layers.find((x) => x.type === 'piece');
  Object.assign(l, { look: 'file', src: '/w/images/designs/b01-0001/product.webp' });
  assert.equal(swap(doc, 0, 'moss-drops', d2).doc.scenes[0].layers.find((x) => x.id === l.id).src, '/w/images/designs/b01-0002/product.webp');
});

test('pictures of the old piece follow a swap', () => {
  const doc = docOf('macro', 'post', 0, { slug: A.slug });
  const l = doc.scenes[0].layers.find((x) => x.type === 'piece');
  Object.assign(l, { look: 'file', src: `/w/images/products/${A.slug}/styled.webp` });
  doc.scenes[1].bg = { type: 'image', src: `/shots/${A.slug}-abc.jpg` };
  const r = swap(doc, 0, B.slug, d);
  assert.equal(r.doc.scenes[0].layers.find((x) => x.id === l.id).src, `/w/images/products/${B.slug}/styled.webp`);
  assert.deepEqual(r.again.map((x) => x.src), [`/shots/${A.slug}-abc.jpg`]);
  assert.deepEqual(swapParams({ slug: A.slug, slugs: [A.slug, 'x'], note: 2 }, A.slug, B.slug), { slug: B.slug, slugs: [B.slug, 'x'], note: 2 });
});

test('words typed out go on following the piece', () => {
  const doc = docOf('macro', 'reel', 0, { slug: A.slug });
  assert.equal(bind(`${A.name} at ${inr(A.price)}`, doc.slots, d), '{0.name} at {0.price}');
  assert.equal(say('{0.name}, {0.price}. {sum} {count}', doc, d), `${A.name}, ${inr(A.price)}. ${inr(A.price)} 1`);
  assert.equal(say('{7.name}x', doc, d), 'x');
});

test('a swap over the price is still caught', () => {
  const it = item('finder', 'post', 0, { recipient: 'mother', occasion: 'birthday', budget: '699', slugs: ['panna-geometric-studs', 'saanjh-bead-bracelet', 'shabnam-clear-bead-anklet'] });
  const doc = swap(build(it, d, DEFAULTS).doc, 0, B.slug, d).doc;
  const spec = build({ ...it, doc }, d, DEFAULTS);
  assert.ok(/under ₹699/i.test(spec.words) && spec.slugs.includes(B.slug));
});

test('an edited headline is the caption’s first line', () => {
  const it = item('macro', 'post', 0, { slug: A.slug });
  const doc = build(it, d, DEFAULTS).doc;
  doc.scenes[0].layers.find((l) => l.id === 'title').text = 'Something else.';
  assert.ok(build({ ...it, doc }, d, DEFAULTS).caption.startsWith('Something else.'));
});

test('stand-ins are still stand-ins after any edit', () => {
  const doc = docOf('macro', 'post', 0, { slug: A.slug });
  const real = { [A.slug]: [{ src: '/real/x/1.jpg' }] };
  const spec = (x) => ({ doc: x, slugs: shown(x), ai: usesModel(x) });
  assert.equal(held(spec(doc), { ...d, real: {} }), true);
  assert.equal(held(spec(doc), { ...d, real }), false);
  const shot = structuredClone(doc);
  shot.scenes[0].bg = { type: 'image', src: `/shots/${A.slug}-abc.jpg` };
  assert.equal(held(spec(shot), { ...d, real }), true);
  shot.scenes[0].bg.src = `/shots/${A.slug}-abc-real.jpg`;
  assert.equal(held(spec(shot), { ...d, real }), false);
  shot.scenes[0].bg.src = `/w/images/products/${A.slug}/styled.webp`;
  assert.equal(held(spec(shot), { ...d, real }), true);
  assert.deepEqual(files(shot).length, 1);
});

test('only what a document may hold gets in', () => {
  const bad = { kind: 'post', slots: ['nope', A.slug], style: { head: 'A"; x', colors: { forest: 'red', ink: '#112233', hack: '#000000' } }, scenes: [{ id: '<b>', beats: 1e9, bg: { type: 'image', src: '/../../etc' }, layers: [
    { id: 'x', type: 'script' }, { id: 'a', type: 'text', text: 'x'.repeat(9999), size: 1e9, color: 'url(x)', box: ['a', 1e12, -5, 3] }, { id: 'a', type: 'text', text: 'same name' },
    { id: 'p', type: 'piece', slot: 99, look: 'nope', move: '<x>', src: 'https://evil/x.jpg', pose: { el: [1, 'x'], az: 'no' } }, { id: 'q', type: 'photo', src: '/media/../../x.jpg' }, { id: 'ok', type: 'photo', src: '/media/abc.jpg' },
  ] }] };
  const c = clean(bad, d, SIZES), L = c.scenes[0].layers;
  assert.deepEqual(L.map((l) => l.id), ['a', 'p', 'q', 'ok']);
  assert.equal(L[0].text.length, 1200);
  assert.ok(L[0].size <= 900 && L[0].color === 'ink' && L[0].box.every(Number.isFinite));
  assert.equal(L[1].slot, 0);
  assert.equal(L[1].src, undefined);
  assert.equal(L[2].src, undefined);
  assert.equal(L[3].src, '/media/abc.jpg');
  assert.deepEqual(c.style, { head: 'A x', colors: { ink: '#112233' } });
  assert.equal(c.scenes[0].bg.src, undefined);
  assert.ok(c.scenes[0].beats <= 40 && !/</.test(c.scenes[0].id));
  for (const x of [null, {}, { scenes: [] }, { kind: 'post', scenes: 'x' }, { kind: 'nope', scenes: [{}] }]) assert.equal(clean(x, d, SIZES), null);
});

test('taking a layer out leaves the rest standing', () => {
  const doc = docOf('finder', 'post');
  for (const sc of doc.scenes) for (const l of [...sc.layers]) {
    const s = structuredClone(sc);
    removeLayer(s, l.id);
    for (const x of s.layers) for (const side of ['top', 'bottom']) assert.notEqual(x.flow?.[side]?.of, l.id);
  }
});

test('a post can become a story or a reel and stay inside the edges', () => {
  for (const [from, to] of [['post', 'reel'], ['reel', 'post'], ['post', 'story'], ['reel', 'story']]) {
    const doc = docOf('macro', from, 0, { slug: A.slug }), c = clean(convert(doc, to, SIZES), d, SIZES);
    assert.deepEqual(c.size, SIZES[to]);
    if (to === 'story') assert.equal(c.scenes.length, 1);
    const title = c.scenes[0].layers.find((l) => l.id === 'title');
    assert.ok((title.flow.top ?? SAFE[to].t) >= SAFE[to].t - 1, `${from} ${to} ${title.flow.top}`);
  }
});

test('every layout can be added to any post without renumbering its pieces', () => {
  for (const kind of ['post', 'reel', 'story']) for (const f of FORMATS.filter((x) => x.kinds.includes(kind))) {
    const doc = docOf(f.id, kind);
    for (const [k] of LAYOUTS) {
      const r = layoutScene(k, doc, d);
      assert.deepEqual(r.slots.slice(0, doc.slots.length), doc.slots, `${f.id} ${k}`);
      assert.ok(clean({ ...doc, slots: r.slots, scenes: [...doc.scenes, { ...r.scene, id: 'new' }] }, d, SIZES));
    }
  }
});

test('ads are documents too', () => {
  for (const kind of ['ad-square', 'ad-feed', 'ad-tall']) assert.ok(compile({ kind, size: SIZES[kind], scenes: [{ scene: 'piece', slug: A.slug, text: A.name, sub: A.gift, price: inr(A.price), theme: 'sage', i: 0 }] }, d).scenes[0].layers.length >= 4);
});
