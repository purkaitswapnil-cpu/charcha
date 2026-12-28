// Designs to be: pieces the owner plans to make. Shown everywhere, with their own pictures; never priced, always labelled AI,
// never postable as real until real photos come.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-designs-'));
process.env.CHARCHA_DATA = tmp;
const designs = await import('../lib/designs.mjs');
const { held } = await import('../lib/real.mjs');
const nobg = await import('../lib/nobg.mjs');
const { stamp } = await import('../lib/render.mjs');
const { DEFAULTS, ideas } = await import('../lib/plan.mjs');
const { hasPrice, index, photo } = await import('../web/shared/data.js');
const { FORMATS, SIZES, build, create, problemsIn } = await import('../web/shared/formats.js');
const { clean, swap, words } = await import('../web/shared/doc.js');
const { stops } = await import('../web/shared/rules.js');
const { reply } = await import('../lib/replies.mjs');
const site = JSON.parse(fs.readFileSync(new URL('../data/winniee.json', import.meta.url), 'utf8'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const folder = (slug, json, files = ['product.jpg', 'detail.jpg', 'styled.jpg', 'her-1.jpg', 'her-2.jpg', 'side.jpg']) => {
  const dir = path.join(designs.DESIGNS, slug);
  fs.mkdirSync(dir, { recursive: true });
  if (json) fs.writeFileSync(path.join(dir, 'design.json'), JSON.stringify(json));
  for (const f of files) fs.writeFileSync(path.join(dir, f), 'jpg');
};
const base = { name: 'Moonlit Kamal Studs', category: 'earrings', short: 'A lotus in moonlit resin.', description: ['A lotus in moonlit resin. Small and bright.'], gift: 'For the one who loves the night.', styles: ['botanical'], tags: ['lotus'], facts: { meaning: 'The lotus stands for calm.', outfits: ['a cotton kurta'] }, price: null, availability: 'coming-soon', variants: [], design: true };
folder('moonlit-kamal-studs', base);
folder('no-picture-yet', { ...base, name: 'Nothing' }, ['detail.jpg']);
folder('Bad Slug', base);
folder('amber-sandhya-hoops', { ...base, name: 'Shadow' });
folder('priced-later', { ...base, name: 'Tara Drops', price: 899 });
folder('seen-in-a-reel', { ...base, name: 'Reel Studs', pictures: 'reference' }, ['product.jpg']);
const list = designs.list(new Set(site.products.map((p) => p.slug)));
const d = index({ ...site, products: [...site.products, ...list] }), D = d.piece('moonlit-kamal-studs');
const ctx = { orders: 'closed', website: '', prices: null };

test('a folder becomes a piece with its own pictures; anything half-done or clashing is left out', () => {
  assert.deepEqual(list.map((p) => p.slug), ['moonlit-kamal-studs', 'priced-later', 'seen-in-a-reel']);
  assert.deepEqual(list.map((p) => p.pictures), ['ai', 'ai', 'reference']);
  assert.ok(D.design && D.price === null && !hasPrice(D) && D.availability === 'coming-soon');
  assert.equal(d.piece('priced-later').price, 899);
  assert.equal(photo.product(D.slug), '/designs/moonlit-kamal-studs/product.jpg');
  assert.equal(photo.detail(D.slug), '/designs/moonlit-kamal-studs/detail.jpg');
  assert.deepEqual(photo.hers(D.slug), ['/designs/moonlit-kamal-studs/her-1.jpg', '/designs/moonlit-kamal-studs/her-2.jpg']);
  assert.ok(photo.all(D.slug).includes('/designs/moonlit-kamal-studs/side.jpg'));
  assert.equal(photo.product('amber-sandhya-hoops'), '/w/images/products/amber-sandhya-hoops/product.webp');
  assert.ok(d.live.includes(D) && !d.forSale.includes(D) && d.forSale.includes(d.piece('priced-later')));
  assert.ok(nobg.fileOf('/designs/moonlit-kamal-studs/product.jpg'));
  assert.equal(nobg.fileOf('/designs/../plan.json'), null);
});

test('in any format, no price is shown or asked for; it may go out, labelled as AI', () => {
  for (const f of FORMATS) for (const kind of f.kinds) {
    const params = Object.fromEntries(f.fields.filter((x) => x.type === 'piece').map((x) => [x.key, D.slug]));
    if (f.fields.some((x) => x.type === 'pieces')) params.slugs = [D.slug, 'amber-sandhya-hoops'];
    const it = create({ id: `d-${f.id}`, date: '2026-12-10', time: '10:00', kind, formatId: f.id, d, settings: DEFAULTS, params, pick: { date: '2026-12-10', day: d.days.find((x) => x.date >= '2026-12-10') } });
    const spec = build(it, d, DEFAULTS), all = `${spec.words}\n${spec.caption}`;
    assert.ok(!/undefined|NaN|₹0\b|, \n|₹(?!\d)/.test(all), `${f.id} ${kind}: ${all}`);
    for (const line of all.split('\n')) if (line.includes(D.name)) assert.ok(!/₹/.test(line.split(D.name)[1]?.split('.')[0] ?? ''), `${f.id} ${kind}: ${line}`);
    if (spec.slugs.includes(D.slug)) {
      assert.equal(spec.ai, true, `${f.id} ${kind}`);
      // With a 3D stand-in beside it, it stays back.
      assert.equal(held(spec, d), spec.slugs.includes('amber-sandhya-hoops'), `${f.id} ${kind}`);
    }
  }
  // Left to choose, Guess the price never picks one.
  for (let seed = 0; seed < 40; seed++) {
    const g = create({ id: `g${seed}`, date: '2026-12-10', time: '10:00', kind: 'reel', formatId: 'guess', d, settings: DEFAULTS, seed: String(seed) });
    assert.ok(hasPrice(d.piece(g.params.slug)));
  }
});

test('with real photos the AI label goes, unless a made-up picture is still in it', () => {
  const it = create({ id: 'm', date: '2026-12-10', time: '10:00', kind: 'post', formatId: 'macro', d, settings: DEFAULTS, params: { slug: D.slug } });
  const d2 = { ...d, real: { [D.slug]: [{ src: '/real/x/1.jpg' }] } }, spec = build(it, d2, DEFAULTS);
  assert.deepEqual([spec.ai, held(spec, d2)], [false, false]);
  spec.doc.scenes[0].layers.push({ id: 'p', type: 'photo', src: photo.styled(D.slug), box: [0, 0, 10, 10] });
  const mixed = build({ ...it, doc: spec.doc }, d2, DEFAULTS);
  assert.deepEqual([mixed.ai, held(mixed, d2)], [true, false]);
});

test('a post that says “under ₹X” or asks for its price can’t carry a design', () => {
  const it = create({ id: 'b', date: '2026-12-10', time: '10:00', kind: 'post', formatId: 'budget', d, settings: DEFAULTS, params: { budget: '999' } });
  assert.ok(it.params.slugs.every((s) => !d.piece(s).design));
  const doc = swap(build(it, d, DEFAULTS).doc, 0, D.slug, d).doc;
  assert.ok(stops(problemsIn(build({ ...it, doc }, d, DEFAULTS), d, ctx)).some((p) => p.say.includes('no price')));
  const g = create({ id: 'g', date: '2026-12-10', time: '10:00', kind: 'reel', formatId: 'guess', d, settings: DEFAULTS, params: { slug: D.slug } });
  assert.ok(stops(problemsIn(build(g, d, DEFAULTS), d, ctx)).some((p) => p.id === 'guess'));
  assert.deepEqual(ideas({ n: 3, kind: 'reel', formatId: 'guess', slug: D.slug, d, settings: DEFAULTS, date: '2026-12-10' }), []);
  assert.ok(ideas({ n: 6, slug: D.slug, d, settings: DEFAULTS, date: '2026-12-10', seed: 3 }).every((x) => x.format !== 'guess' && x.format !== 'budget'));
});

test('a swap to a design takes its own pictures; one back takes the site’s', () => {
  const it = create({ id: 's', date: '2026-12-10', time: '10:00', kind: 'post', formatId: 'macro', d, settings: DEFAULTS, params: { slug: 'amber-sandhya-hoops' } });
  const doc = build(it, d, DEFAULTS).doc;
  doc.scenes[0].layers.push({ id: 'f', type: 'piece', slot: 0, look: 'file', src: photo.detail('amber-sandhya-hoops'), box: [0, 0, 100, 100] });
  const to = swap(doc, 0, D.slug, d).doc;
  assert.equal(to.scenes[0].layers.find((l) => l.id === 'f').src, '/designs/moonlit-kamal-studs/detail.jpg');
  assert.equal(swap(to, 0, 'jharokha-floral-pendant', d).doc.scenes[0].layers.find((l) => l.id === 'f').src, '/w/images/products/jharokha-floral-pendant/detail.webp');
  assert.equal(clean(to, d, SIZES).scenes[0].layers.find((l) => l.id === 'f').src, '/designs/moonlit-kamal-studs/detail.jpg');
  assert.ok(words(to, d).includes(D.name));
});

test('new pictures in a design’s folder mean its files are made again', () => {
  const it = create({ id: 't', date: '2026-12-10', time: '10:00', kind: 'post', formatId: 'macro', d, settings: DEFAULTS, params: { slug: D.slug } });
  const before = stamp(it, d, DEFAULTS), sig = designs.signature();
  fs.writeFileSync(path.join(designs.DESIGNS, 'moonlit-kamal-studs', 'detail.jpg'), 'a new picture');
  assert.notEqual(designs.signature(), sig);
  const again = designs.list(new Set(site.products.map((p) => p.slug)));
  const d2 = index({ ...site, products: [...site.products, ...again] });
  assert.notEqual(stamp(it, d2, DEFAULTS), before);
});

test('screenshots kept for reference are not AI, and still never go out', () => {
  const it = create({ id: 'r', date: '2026-12-10', time: '10:00', kind: 'post', formatId: 'macro', d, settings: DEFAULTS, params: { slug: 'seen-in-a-reel' } });
  const spec = build(it, d, DEFAULTS);
  assert.equal(spec.ai, false);
  assert.equal(held(spec, d), true);
  // Not even as a picture in someone else’s post.
  const other = build(create({ id: 'o', date: '2026-12-10', time: '10:00', kind: 'post', formatId: 'macro', d, settings: DEFAULTS, params: { slug: D.slug } }), d, DEFAULTS);
  other.doc.scenes[0].layers.push({ id: 'p', type: 'photo', src: photo.product('seen-in-a-reel'), box: [0, 0, 10, 10] });
  assert.equal(held(other, d), true);
  const her = create({ id: 'h', date: '2026-12-10', time: '10:00', kind: 'reel', formatId: 'her', d, settings: DEFAULTS, params: { slug: 'seen-in-a-reel' } });
  assert.equal(build(her, d, DEFAULTS).ai, true);
});

test('left to itself, Charcha never picks a piece from someone else’s screenshots', () => {
  assert.ok(d.live.some((p) => p.slug === 'seen-in-a-reel') && !d.ours.some((p) => p.slug === 'seen-in-a-reel'));
  for (const f of FORMATS) for (const kind of f.kinds) for (let seed = 0; seed < 12; seed++) {
    const it = create({ id: `o${seed}`, date: '2026-12-10', time: '10:00', kind, formatId: f.id, d, settings: DEFAULTS, seed: `${f.id}${seed}` });
    assert.ok(!build(it, d, DEFAULTS).slugs.includes('seen-in-a-reel'), `${f.id} ${kind}`);
  }
  for (const x of ideas({ n: 12, d, settings: DEFAULTS, date: '2026-12-10', seed: 5 })) assert.ok(!JSON.stringify(x.params).includes('seen-in-a-reel'));
});

test('replies quote prices from pieces for sale only', () => {
  for (const q of ['price?', 'what is your price range', 'gift under 100', 'how much are your earrings']) {
    const r = reply(q, { d, settings: DEFAULTS, channel: 'instagram', now: '2026-12-01' });
    const text = JSON.stringify(r);
    assert.ok(!/₹0|Moonlit|Reel Studs|NaN|null/.test(text), `${q}: ${text}`);
  }
});
