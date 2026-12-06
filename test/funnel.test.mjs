import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { index } from '../web/shared/data.js';
import { clean, compile } from '../web/shared/doc.js';
import { SIZES } from '../web/shared/formats.js';
import { DEFAULT_FUNNEL, STAGE_IDS, cleanFunnel, facts, formatFor, mixOf, nextOccasion, orderBy, playStatus, specFor, suggestPieces, weightsFor } from '../web/shared/funnel.js';

const d = index(JSON.parse(fs.readFileSync(new URL('../data/winniee.json', import.meta.url), 'utf8')));
const open = { orders: 'open', today: '2026-12-06' };
const closed = { orders: 'closed', today: '2026-12-06' };

test('every play draws as a Charcha post, with real pieces', () => {
  for (const play of DEFAULT_FUNNEL.plays) {
    const slugs = suggestPieces(play, d, 1);
    assert.equal(slugs.length, play.pieces, `${play.id} pieces`);
    const spec = specFor(play, slugs, d, open);
    assert.ok(spec.scenes.length >= 1, play.id);
    const doc = clean(compile({ kind: spec.kind, size: SIZES[spec.kind], scenes: spec.scenes }, d), d, SIZES);
    assert.equal(doc.scenes.length, spec.scenes.length, `${play.id} scenes`);
    assert.doesNotMatch(JSON.stringify(spec), /\{\{|\{(name|price|line|meaning)\}/, `${play.id} left a blank`);
  }
});

test('no play breaks a rule once orders are open', () => {
  for (const play of DEFAULT_FUNNEL.plays) {
    const st = playStatus(play, d, open);
    assert.deepEqual(st.problems.filter((p) => p.stop).map((p) => `${play.id}: ${p.say}`), []);
  }
});

test('while orders are closed, only the order plays wait', () => {
  const waiting = DEFAULT_FUNNEL.plays.filter((p) => playStatus(p, d, closed).needs.includes('Orders to be open')).map((p) => p.stage);
  assert.ok(waiting.every((s) => s === 'order'), waiting.join());
});

test('shop facts fill in from the shop', () => {
  assert.equal(facts('within {{exchangeDays}} days', d), `within ${d.commerce.exchangeDays} days`);
  assert.match(facts('{{note:Birthday}}', d), /\w/);
  const occ = nextOccasion(d, '2026-12-06');
  if (occ) assert.ok(orderBy(occ.date, d) < occ.date);
});

test('a play is filed under a Charcha type that makes its kind', () => {
  for (const play of DEFAULT_FUNNEL.plays) assert.ok(formatFor(play), play.id);
});

test('saving keeps a funnel whole and drops anything unknown', () => {
  const f = cleanFunnel({ ...DEFAULT_FUNNEL, plays: [{ id: 'x', stage: 'nope', slides: [{ layout: 'evil', text: 'a' }, { layout: 'end', text: 'Bye', onclick: 'x' }], hooks: ['a', 3] }], mix: 'usual' });
  assert.equal(f.plays[0].stage, 'seen');
  assert.deepEqual(f.plays[0].slides.map((s) => s.layout), ['end']);
  assert.equal(f.plays[0].slides[0].onclick, undefined);
  assert.deepEqual(f.plays[0].hooks, ['a']);
  assert.equal(f.mix, 'usual');
  assert.deepEqual(cleanFunnel(null).plays.length, DEFAULT_FUNNEL.plays.length);
  assert.deepEqual(cleanFunnel(structuredClone(DEFAULT_FUNNEL)), cleanFunnel(cleanFunnel(structuredClone(DEFAULT_FUNNEL))));
});

test('the mix counts planned posts by stage', () => {
  const items = [{ date: '2026-12-07', pillar: 'show' }, { date: '2026-12-08', pillar: 'find' }, { date: '2026-12-09', funnel: { stage: 'order' } }, { date: '2027-03-01', pillar: 'show' }];
  const m = mixOf(items, '2026-12-06');
  assert.equal(m.total, 3);
  assert.deepEqual(m.counts, { seen: 1, choose: 1, order: 1, again: 0 });
  const w = weightsFor(DEFAULT_FUNNEL.mixes.launch);
  assert.ok(w.show > w.find && w.find > w.date, JSON.stringify(w));
  for (const s of STAGE_IDS) assert.ok(s in DEFAULT_FUNNEL.mixes.usual);
});

test('planning by the launch mix leans to getting seen', async () => {
  const { DEFAULTS, fill } = await import('../lib/plan.mjs');
  const { FORMATS } = await import('../web/shared/formats.js');
  const s = { ...DEFAULTS, orders: 'closed' };
  const seen = (list) => list.filter((it) => ['show', 'play', 'hint'].includes(FORMATS.find((f) => f.id === it.format)?.pillar)).length / list.length;
  const usual = fill({ from: '2026-12-07', days: 56, d, settings: s });
  const launch = fill({ from: '2026-12-07', days: 56, d, settings: s, weights: weightsFor(DEFAULT_FUNNEL.mixes.launch) });
  assert.ok(seen(launch) > seen(usual), `${seen(launch).toFixed(2)} vs ${seen(usual).toFixed(2)}`);
});
