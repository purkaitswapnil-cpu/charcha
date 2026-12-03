// Designs of both brands: colours read from the words, and an index the screen can rely on.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-newdesigns-'));
process.env.CHARCHA_DATA = tmp;
const { coloursIn, list, NEW } = await import('../lib/newdesigns.mjs');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('colours come from the words; rose gold is gold, clear resin is no colour', () => {
  assert.deepEqual(coloursIn('a red hibiscus in clear resin, in rose-gold-tone'), ['red', 'gold']);
  assert.deepEqual(coloursIn('blush pink petals', ['gold', 'silver']), ['pink', 'gold', 'silver']);
  assert.deepEqual(coloursIn('gunmetal'), ['black']);
  assert.deepEqual(coloursIn('clear glossy resin'), []);
});

test('the index is read as designs; an old list or none at all gives nothing', () => {
  fs.mkdirSync(NEW, { recursive: true });
  assert.deepEqual(list(), []);
  fs.writeFileSync(path.join(NEW, 'index.json'), JSON.stringify([{ id: 'b01-0001' }]));
  assert.deepEqual(list(), []);
  const d = { id: 'n-x', brand: 'noire', group: 'wire', name: 'X', category: 'rings', colours: ['gold'], text: '', tag: '', photos: [{ src: '/new/noire/x/product.webp', thumb: '/new/noire/x/product-s.webp' }] };
  fs.writeFileSync(path.join(NEW, 'index.json'), JSON.stringify({ at: 'now', designs: [d] }));
  const t = new Date(Date.now() + 5000); fs.utimesSync(path.join(NEW, 'index.json'), t, t);
  assert.deepEqual(list(), [d]);
});
