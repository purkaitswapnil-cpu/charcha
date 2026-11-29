// Design styles: complete, kept, suggested fairly, and never in the way of the words or the rules.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { index } from '../web/shared/data.js';
import { FORMATS, SIZES, build, create, problemsIn } from '../web/shared/formats.js';
import { clean, words } from '../web/shared/doc.js';
import { FILES, FXS, FX_NAME, STYLES, dress, style, suggest, tonesOf, toned } from '../web/shared/styles.js';
import { DEFAULTS, fill, ideas, opening, restyle } from '../lib/plan.mjs';
import { stamp } from '../lib/render.mjs';
import { stops } from '../web/shared/rules.js';

const d = index(JSON.parse(fs.readFileSync(new URL('../data/winniee.json', import.meta.url), 'utf8')));
const item = (formatId, kind, look, n = 0) => ({ ...create({ id: `s${n}-${formatId}`, date: '2026-12-10', time: '10:00', kind, formatId, d, settings: DEFAULTS, pick: { date: '2026-12-10', day: d.days.find((x) => x.date === '2026-12-25') } }), look });
const ctx = { orders: 'closed', website: d.brand.website, prices: null };

test('all nineteen are there, each with its colours and its fonts', () => {
  assert.equal(STYLES.length, 19);
  assert.equal(new Set(STYLES.map((s) => s.id)).size, 19);
  for (const s of STYLES) {
    for (const k of ['ground', 'ground2', 'ground3', 'ground4', 'panel', 'paper', 'ink', 'soft', 'a', 'b', 'c', 'd']) assert.match(s.tones[k], /^#[0-9a-f]{6}$/i, `${s.id}.${k}`);
    for (const r of ['head', 'body']) {
      const f = FILES[s[r].font];
      if (s[r].font === 'Jost' || s[r].font === 'Times New Roman') continue;
      assert.ok(f, `${s.id}: ${s[r].font}`);
      for (const x of f) assert.ok(fs.existsSync(new URL(`../web/fonts/styles/${x}.woff2`, import.meta.url)), x);
    }
    if (s.head.fx) assert.ok(FXS.includes(s.head.fx) && FX_NAME[s.head.fx]);
  }
});

test('every format makes a sound post in every style, with the same words', () => {
  for (const f of FORMATS) for (const kind of f.kinds) {
    const plain = words(build(item(f.id, kind), d, DEFAULTS).doc, d);
    for (const s of STYLES) {
      const spec = build(item(f.id, kind, s.id), d, DEFAULTS);
      assert.equal(spec.doc.style.look, s.id);
      assert.equal(words(spec.doc, d), plain, `${f.id} ${kind} ${s.id}`);
      for (const sc of spec.doc.scenes) for (const l of sc.layers) { const x = dress(spec.doc, l); assert.equal(x.id, l.id); assert.ok(!(x.size <= 0), `${s.id} ${l.id}`); }
    }
  }
});

test('a style is the post’s, not its layers’: changing it back leaves nothing behind', () => {
  const it = item('finder', 'post', 'memphis'), doc = build(it, d, DEFAULTS).doc, before = JSON.stringify(doc.scenes);
  for (const s of STYLES) { doc.style.look = s.id; for (const sc of doc.scenes) sc.layers.forEach((l) => dress(doc, l)); }
  assert.equal(JSON.stringify(doc.scenes), before);
  delete doc.style.look;
  const l = doc.scenes[0].layers[0];
  assert.equal(dress(doc, l), l);
  assert.equal(toned(doc, 'forest'), null);
});

test('an effect is only for lettering that can carry it, and the owner’s own choice wins', () => {
  const doc = { style: { look: 'chrome' } };
  assert.equal(dress(doc, { type: 'text', font: 'head', size: 150 }).fx, 'chrome');
  assert.equal(dress(doc, { type: 'text', font: 'head', size: 50 }).fx, undefined);
  assert.equal(dress(doc, { type: 'text', font: 'head', size: 150, fx: 'none' }).fx, 'none');
  assert.equal(dress(doc, { type: 'text', font: 'Arial', size: 150 }).fx, undefined);
  assert.equal(dress(doc, { type: 'text', id: 'logo', font: 'head', size: 34, track: 11 }).track, 11);
  assert.equal(dress(doc, { type: 'piece', slot: 0 }).edge, 'glow');
  // A picture's focus is its own, not the style's edge.
  assert.equal(dress(doc, { type: 'piece', slot: 0, fx: 0.3 }).fx, 0.3);
});

test('a post can keep the brand’s colours in any style', () => {
  for (const s of STYLES) {
    const t = tonesOf({ style: { look: s.id, tone: 'brand' } });
    assert.ok(Object.values(t).includes('#173d35'), s.id);
    assert.notDeepEqual(t, s.tones);
  }
});

test('saving keeps a style and only what a style may hold', () => {
  const doc = build(item('finder', 'post', 'iso'), d, DEFAULTS).doc;
  Object.assign(doc.style, { tone: 'brand', seed: 44 });
  doc.scenes[0].art = false;
  const t = doc.scenes[0].layers.find((l) => l.type === 'text' && l.id === 'title'), p = doc.scenes[0].layers.find((l) => l.type === 'piece');
  t.fx = 'neon';
  p.edge = 'sticker';
  p.fx = 0.25;
  const back = clean(JSON.parse(JSON.stringify(doc)), d, SIZES);
  assert.deepEqual([back.style.look, back.style.tone, back.style.seed, back.scenes[0].art], ['iso', 'brand', 44, false]);
  assert.equal(back.scenes[0].layers.find((l) => l.id === 'title').fx, 'neon');
  assert.equal(back.scenes[0].layers.find((l) => l.id === p.id).edge, 'sticker');
  assert.equal(back.scenes[0].layers.find((l) => l.id === p.id).fx, 0.25);
  // Saved before edges had their own name.
  assert.equal(clean({ ...doc, scenes: [{ ...doc.scenes[0], layers: [{ ...p, edge: undefined, fx: 'torn' }] }] }, d, SIZES).scenes[0].layers[0].edge, 'torn');
  const bad = clean({ ...doc, style: { look: 'javascript:', tone: 'x' }, scenes: [{ ...doc.scenes[0], layers: [{ ...t, fx: 'evil' }] }] }, d, SIZES);
  assert.deepEqual([bad.style.look, bad.style.tone, bad.scenes[0].layers[0].fx], [undefined, undefined, undefined]);
});

test('suggestions go round the styles, suit the post and leave out what’s switched off', () => {
  const seen = [], pieces = [d.live[0]];
  for (let i = 0; i < 40; i++) seen.push(suggest({ seed: `x${i}`, format: FORMATS[i % FORMATS.length].id, kind: 'post', pieces, list: seen }));
  assert.equal(new Set(seen).size, 19);
  for (const s of STYLES) assert.ok(seen.filter((x) => x === s.id).length <= 3, s.id);
  for (let i = 3; i < seen.length; i++) assert.ok(!seen.slice(i - 3, i).includes(seen[i]), `${seen[i]} again at ${i}`);
  const skip = STYLES.map((s) => s.id).filter((x) => x !== 'bauhaus');
  assert.equal(suggest({ seed: 'q', format: 'card', kind: 'post', pieces, skip }), 'bauhaus');
  assert.equal(suggest({ seed: 'q', format: 'card', kind: 'post', pieces, skip: STYLES.map((s) => s.id) }), null);
});

test('ideas are as asked for, break no rule, and are the same once taken', () => {
  const base = { d, settings: DEFAULTS, date: '2026-12-02', existing: [] };
  const any = ideas({ ...base, n: 12, seed: 5 });
  assert.equal(any.length, 12);
  assert.ok(new Set(any.map((x) => x.kind)).size === 3 && new Set(any.map((x) => x.look)).size >= 9, [...new Set(any.map((x) => x.look))].join());
  for (const x of any) assert.deepEqual(stops(problemsIn(build(x, d, DEFAULTS), d, ctx)), [], `${x.format} ${x.look}`);
  const own = ideas({ ...base, n: 5, kind: 'reel', formatId: 'macro', look: 'glitch', slug: d.live[4].slug, seed: 1 });
  assert.equal(own.length, 5);
  for (const x of own) assert.deepEqual([x.kind, x.format, x.look, x.params.slug], ['reel', 'macro', 'glitch', d.live[4].slug]);
  assert.equal(new Set(own.map((x) => build(x, d, DEFAULTS).texts.title)).size, own.length, 'each says something else');
  for (const x of ideas({ ...base, n: 4, look: 'brand', seed: 2 })) assert.equal(x.look, undefined);
  for (const x of ideas({ ...base, n: 3, look: 'memphis', tone: 'brand', seed: 2 })) assert.equal(x.tone, 'brand');
  assert.deepEqual(ideas({ ...base, n: 3, kind: 'reel', formatId: 'ask' }), []);
  // Taken: another id, the same post.
  const x = any[0], it = { ...create({ id: 'real-1', date: '2026-12-09', time: '10:00', kind: x.kind, formatId: x.format, d, settings: DEFAULTS, params: x.params }), v: x.v, look: x.look, tone: x.tone, lookSeed: x.lookSeed, seedId: x.id };
  assert.deepEqual(build(it, d, DEFAULTS).texts, build(x, d, DEFAULTS).texts);
  assert.deepEqual(build(it, d, DEFAULTS).doc.scenes, build(x, d, DEFAULTS).doc.scenes);
});

test('the month is filled in many styles, the opening nine in Winniee’s own', () => {
  const a = fill({ from: '2026-12-01', days: 30, d, settings: DEFAULTS });
  assert.ok(a.every((x) => style(x.look)) && new Set(a.map((x) => x.look)).size >= 14);
  assert.ok(fill({ from: '2026-12-01', days: 10, d, settings: { ...DEFAULTS, designs: { on: false } } }).every((x) => !x.look));
  assert.ok(fill({ from: '2026-12-01', days: 10, d, settings: { ...DEFAULTS, designs: { on: true, skip: [], tone: 'brand' } } }).every((x) => x.tone === 'brand'));
  assert.ok(opening({ from: '2026-12-01', d, settings: DEFAULTS }).every((x) => !x.look));
});

test('restyling leaves alone what has been edited, approved, posted or opens the account', () => {
  const items = fill({ from: '2026-12-01', days: 12, d, settings: { ...DEFAULTS, designs: { on: false } } });
  items[0].status = 'approved';
  items[1].doc = build(items[1], d, DEFAULTS).doc;
  items[2].opening = true;
  const n = restyle({ items, mode: 'mix', from: '2026-12-01', d, settings: DEFAULTS });
  assert.equal(n, items.length - 3);
  assert.ok(items.slice(0, 3).every((x) => !x.look) && items.slice(3).every((x) => style(x.look)));
  restyle({ items, mode: 'ukiyo', from: '2026-12-06', d, settings: DEFAULTS });
  for (const x of items.slice(3)) assert.equal(x.look === 'ukiyo', x.date >= '2026-12-06' || x.look === 'ukiyo');
  restyle({ items, mode: 'brand', from: '2026-12-01', d, settings: DEFAULTS });
  assert.ok(items.every((x) => !x.look));
});

test('another style, colours or drawing means the files are made again', () => {
  const it = item('macro', 'post'), s = (x) => stamp({ ...it, ...x }, d, DEFAULTS);
  assert.equal(new Set([s({}), s({ look: 'iso' }), s({ look: 'vapor' }), s({ look: 'vapor', tone: 'brand' }), s({ look: 'vapor', lookSeed: 4 })]).size, 5);
});
