import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { DEFAULTS } from '../lib/plan.mjs';
import { findBudget, findDate, reply } from '../lib/replies.mjs';
import { index } from '../web/shared/data.js';

const d = index(JSON.parse(fs.readFileSync(new URL('../data/winniee.json', import.meta.url), 'utf8')));
const now = '2026-12-01';
const ask = (text, over = {}) => reply(text, { d, settings: { ...DEFAULTS, ...over.settings }, channel: over.channel ?? 'instagram', now });
const open = { settings: { orders: 'open' } };

const MESSAGES = [
  ['hi', 'hello'], ['Hello!', 'hello'], ['price?', 'price'], ['Price of the gulmohar earrings?', 'price'], ['jhumka kitne ka hai bhai', 'price'], ['how much for panna studs', 'price'],
  ['Is the jharokha pendant available?', 'stock'], ['kesar choker in stock?', 'stock'], ['what size is makrana bangle', 'size'], ['chain length of shehad?', 'size'], ['is the anklet adjustable', 'size'],
  ['Need a gift for my wife under 1500', 'gift'], ['gf birthday next week, budget 1k', 'gift'], ['suggest something for my sister', 'gift'], ['anniversary gift idea?', 'gift'], ['mummy ke liye kuch batao 999 tak', 'gift'],
  ['Can you deliver by 25 december?', 'by'], ['how many days for delivery', 'by'], ['how long will it take?', 'by'], ['delivery charges?', 'shipping'], ['do you ship to Assam', 'shipping'],
  ['cod available?', 'cod'], ['any discount?', 'discount'], ['last price?', 'discount'], ['thoda kam karo na', 'discount'], ['can I return it', 'exchange'], ['exchange policy for bangles?', 'exchange'],
  ['is it hypoallergenic', 'skin'], ['she has sensitive skin', 'skin'], ['is it waterproof?', 'water'], ['will it tarnish', 'water'], ['is this handmade?', 'handmade'], ['made in china?', 'origin'],
  ['are the flowers real in gulmohar', 'flowers'], ['is it real gold', 'gold'], ['what material is it', 'material'], ['is it heavy', 'weight'], ['do you gift wrap?', 'wrap'], ['can you add a note', 'wrap'],
  ['where is your store', 'where'], ['how to order', 'how'], ['want to buy the champa bracelet', 'how'], ['can I see it on her', 'tryon'],
  ['my earring arrived broken', 'complaint'], ['wrong item received, refund please', 'complaint'], ['where is my order', 'status'], ['need 100 pieces for wedding return gifts', 'bulk'], ['collab?', 'collab'], ['can you customise with her initials', 'custom'],
  ['so pretty!!', 'thanks'], ['asdf qwer', 'unknown'],
];

test('understands the messages people send', () => {
  const wrong = MESSAGES.filter(([m, want]) => ask(m).intent !== want).map(([m, want]) => `${m} → ${ask(m).intent}, not ${want}`);
  assert.deepEqual(wrong, []);
});

test('every draft follows the rules, on both channels, orders open or closed', () => {
  for (const [m] of MESSAGES) for (const channel of ['instagram', 'whatsapp']) for (const orders of ['open', 'closed']) {
    const r = ask(m, { channel, settings: { orders } });
    assert.deepEqual(r.problems, [], `${m} (${channel}, ${orders}): ${r.drafts.join(' / ')}`);
    if (channel === 'instagram') assert.ok(!/https?:|github/.test(r.drafts.join(' ')), m);
    if (!r.handover) assert.ok(r.drafts.length, m);
  }
});

test('hands over what only the owner can answer', () => {
  for (const m of ['my earring arrived broken', 'where is my order', 'need 100 pieces for wedding return gifts', 'collab?', 'asdf qwer', 'আমার অর্ডার কোথায়']) assert.equal(ask(m).handover, true, m);
});

test('gift advice stays inside the budget', () => {
  for (const [m, max] of [['Need a gift for my wife under 1500', 1500], ['gf birthday next week, budget 1k', 1000], ['gift for sister below 500', 500]]) {
    const prices = [...ask(m).drafts.join(' ').matchAll(/₹([\d,]+)/g)].map((x) => Number(x[1].replace(',', '')));
    assert.ok(prices.length && prices.every((x) => x <= max), `${m}: ${prices}`);
  }
});

test('says the real price, and never takes an order while closed', () => {
  assert.match(ask('Price of the gulmohar earrings?').drafts[0], /₹1,149/);
  assert.match(ask('how to order').drafts[0], /open soon/i);
  assert.match(ask('how to order', open).drafts[0], /UPI/);
});

test('delivery promises are honest', () => {
  assert.match(ask('can it reach by 25 december', open).drafts[0], /^Yes/);
  assert.match(ask('can it reach by 5 december', open).drafts[0], /afraid not/);
  assert.match(ask('kesar choker by 12 december?', open).drafts[0], /afraid not|might/);
});

test('answers Hinglish in Hinglish', () => {
  assert.match(ask('mummy ke liye kuch batao 999 tak').drafts[0], /ke liye/);
});

test('reads budgets and dates', () => {
  assert.equal(findBudget('under 1500'), 1500);
  assert.equal(findBudget('budget 1k'), 1000);
  assert.equal(findBudget('1.5k max'), 1500);
  assert.equal(findBudget('₹999'), 999);
  assert.equal(findBudget('hello'), null);
  assert.equal(findDate('by 14th feb', now), '2027-02-14');
  assert.equal(findDate('before December 20', now), '2026-12-20');
  assert.equal(findDate('tomorrow', now), '2026-12-02');
});
