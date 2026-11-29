import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { adProblems, campaigns } from '../lib/ads.mjs';
import { DEFAULTS, fill, opening, problems } from '../lib/plan.mjs';
import { index, knownPrices } from '../web/shared/data.js';
import { arrives, orderBy, weekday } from '../web/shared/dates.js';
import { FORMATS, build, create } from '../web/shared/formats.js';
import { check, checkAd, stops } from '../web/shared/rules.js';

const d = index(JSON.parse(fs.readFileSync(new URL('../data/winniee.json', import.meta.url), 'utf8')));
const prices = knownPrices(d);
const closed = { ...DEFAULTS, orders: 'closed' };
const month = fill({ from: '2026-11-24', days: 60, d, settings: closed });

test('two months fill, at the asked-for rhythm', () => {
  const per = (k) => month.filter((x) => x.kind === k).length;
  assert.ok(Math.abs(per('reel') - (60 / 7) * 4) <= 3, `reels ${per('reel')}`);
  assert.ok(Math.abs(per('post') - (60 / 7) * 3) <= 3, `posts ${per('post')}`);
  assert.ok(Math.abs(per('story') - (60 / 7) * 5) <= 4, `stories ${per('story')}`);
  assert.equal(new Set(month.map((x) => x.id)).size, month.length);
});

test('nothing in two months breaks a rule while orders are closed', () => {
  for (const it of month) assert.deepEqual(problems(it, d, closed, prices).map((p) => `${it.id} ${it.format}: ${p.say}`), []);
});

test('or once orders open', () => {
  const open = { ...DEFAULTS, orders: 'open' };
  for (const it of fill({ from: '2026-11-24', days: 60, d, settings: open })) assert.deepEqual(stops(problems(it, d, open, prices)).map((p) => `${it.id}: ${p.say}`), []);
});

test('every format builds in every kind it supports, for many choices', () => {
  for (const f of FORMATS) for (const kind of f.kinds) for (let n = 0; n < 12; n++) {
    const it = create({ id: `t${n}-${f.id}`, date: '2026-12-10', time: '10:00', kind, formatId: f.id, d, settings: closed, pick: { day: d.days.find((x) => x.date > '2026-12-10') } });
    const spec = build(it, d, closed);
    assert.ok(spec.doc.scenes.length, f.id);
    assert.ok(spec.slugs.every((s) => d.piece(s)), `${f.id} pieces`);
    assert.deepEqual(stops(problems(it, d, closed, prices)).map((p) => `${f.id}/${kind}: ${p.say}`), []);
    if (kind === 'reel') assert.ok(spec.doc.scenes.every((s) => s.beats), `${f.id} beats`);
    if (kind !== 'story') assert.ok(spec.caption.length > 20 && (spec.caption.match(/#/g) ?? []).length <= 5, `${f.id} caption`);
  }
});

test('variety: no headline twice in three weeks, all pieces shown, kinds of content balanced', () => {
  const seen = new Map();
  for (const it of month) {
    const t = build(it, d, closed).texts.title;
    if (!t || it.format === 'date' || ['Guess the price.', 'No size to guess.', 'Gifting her, made easy.', 'Look at what she wears.'].includes(t)) continue;
    const last = seen.get(t);
    if (last) assert.ok((Date.parse(it.date) - Date.parse(last)) / 864e5 >= 7, `${t} ${last} ${it.date}`);
    seen.set(t, it.date);
  }
  const shown = new Set(month.flatMap((it) => build(it, d, closed).slugs));
  assert.equal(shown.size, d.live.length);
  const times = {};
  for (const it of month) for (const s of build(it, d, closed).slugs) times[s] = (times[s] ?? 0) + 1;
  const most = Math.max(...Object.values(times)), least = Math.min(...Object.values(times));
  assert.ok(most <= least * 4, `most ${most} least ${least} ${JSON.stringify(times)}`);
  const share = (p) => month.filter((it) => FORMATS.find((f) => f.id === it.format).pillar === p).length / month.length;
  for (const p of ['find', 'show', 'help', 'play']) assert.ok(share(p) > 0.08 && share(p) < 0.5, `${p} ${share(p).toFixed(2)}`);
});

test('nothing is planned for a time already gone today', () => {
  const late = fill({ from: '2026-11-24', days: 1, d, settings: { ...closed, perWeek: { reel: 7, post: 7, story: 7 } }, now: { date: '2026-11-24', minutes: 15 * 60 } });
  assert.deepEqual(late.map((x) => x.kind), ['reel']);
});

test('“under ₹X” is true of every piece shown, and caught when it isn’t', () => {
  const it = create({ id: 'u', date: '2026-12-10', time: '10:00', kind: 'post', formatId: 'budget', d, settings: closed, params: { budget: '699', slugs: ['chameli-flower-anklet', 'panna-geometric-studs'] } });
  assert.ok(problems(it, d, closed, prices).some((p) => p.id === 'under' && p.stop));
  for (const x of campaigns({ d, now: '2026-12-01' })) for (const a of x.ads) assert.deepEqual(stops(adProblems(a, { orders: 'closed', website: '', prices, d })).map((p) => `${a.id}: ${p.say}`), []);
});

test('ads fit Meta’s limits, for every piece, person and budget', () => {
  const ctx = { orders: 'closed', website: '', prices, d };
  for (const focus of [...d.live.map((p) => ({ slug: p.slug })), ...d.gifting.recipients.map((r) => ({ recipient: r.id })), ...d.gifting.budgets.filter((b) => b.max).map((b) => ({ budget: b.id }))]) {
    const list = campaigns({ d, now: '2026-12-01', focus });
    assert.equal(list.length, 3);
    for (const c of list) { assert.equal(c.ads.length, 5); for (const a of c.ads) assert.deepEqual(adProblems(a, ctx).filter((p) => p.id !== 'under').map((p) => `${a.id} ${JSON.stringify(focus)}: ${p.say}`), []); }
  }
});

test('a line about flowers only goes with a piece that has them', () => {
  for (const p of d.live) d.gifting.notes.forEach((n, note) => {
    const it = create({ id: 'c', date: '2026-12-10', time: '10:00', kind: 'reel', formatId: 'card', d, settings: closed, params: { note, slug: p.slug } });
    if (/flower/i.test(build(it, d, closed).texts.note)) assert.ok(p.styles.includes('botanical'), p.slug);
  });
});

test('Christmas is counted down', () => {
  assert.ok(month.some((it) => it.format === 'date' && it.params.day === '2026-12-25'));
});

test('filling again changes nothing that is there', () => {
  assert.equal(fill({ from: '2026-11-24', days: 60, existing: month, d, settings: closed }).length, 0);
});

test('anything showing the model is marked AI', () => {
  for (const it of month) if (it.format === 'her') assert.equal(build(it, d, closed).ai, true);
  for (const it of month) if (it.format === 'finder') assert.equal(build(it, d, closed).ai, false);
});

test('the opening nine fill a profile, three a day', () => {
  const nine = opening({ from: '2026-12-01', d, settings: closed });
  assert.equal(nine.length, 9);
  for (const it of nine) assert.deepEqual(problems(it, d, closed, prices).map((p) => p.say), []);
});

test('rules stop what must not go out', () => {
  const ctx = { orders: 'closed', website: '', prices };
  for (const bad of ['Handmade with love', 'Hand-poured resin', 'Hypoallergenic', 'tarnish-free', 'Waterproof', '20% off', 'Sale ends soon', 'Only 3 left', 'Best seller', 'Made in India', '5 star reviews', 'winniee.in', 'https://x.y', 'Shop now', 'Link in bio', 'Sterling silver', 'On a silver chain', '925 silver']) assert.ok(stops(check(bad, 'caption', ctx)).length, bad);
  for (const ok of ['Designed in India', 'Gold-tone finish', 'In a silver-tone square.', 'A silver tone hook', 'A pressed gulmohar flower, held in clear resin.', 'Little champagne stars on a fine chain.', 'Under ₹999.', 'Wrong size? Exchange in 7 days', 'Save this for later.']) assert.deepEqual(check(ok, 'caption', ctx).map((p) => p.say), [], ok);
  assert.ok(check('Now ₹123', 'caption', ctx).some((p) => p.id === 'price'));
  assert.equal(stops(check('Shop: link in bio. winniee.in', 'caption', { orders: 'open', website: 'winniee.in', prices })).length, 0);
  assert.ok(check('#a #b #c #d #e #f', 'caption', ctx).some((p) => p.id === 'tags'));
  assert.ok(checkAd({ text: 'x'.repeat(130), headline: 'y'.repeat(41), description: 'z'.repeat(31) }, ctx).length >= 3);
});

test('dates: order by, arrival, Sundays off', () => {
  const by = orderBy('2026-12-25', d.commerce.days);
  assert.ok(by < '2026-12-13' && weekday(by) !== 0, by);
  const [a, b] = arrives('2026-12-01', d.commerce.days);
  assert.ok(a < b && weekday(a) !== 0 && weekday(b) !== 0);
});
