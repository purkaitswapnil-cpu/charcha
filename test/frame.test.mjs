import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { coverRect, herView, pieceAt, viewOf } from '../web/engine/frame.js';
import { SIZES } from '../web/shared/formats.js';

const d = JSON.parse(fs.readFileSync(new URL('../data/winniee.json', import.meta.url), 'utf8'));
const SAFE_B = { post: 92, story: 290, reel: 430, 'ad-square': 78, 'ad-feed': 92, 'ad-tall': 420 };

test('the piece is on show, clear of the words, in every size and at every moment', () => {
  const bad = [];
  for (const p of d.products) for (const [kind, [w, h]] of Object.entries(SIZES)) for (const lines of [1, 2, 3]) for (const z of [0, 0.5, 1]) for (const drift of [0, 1]) {
    const view = viewOf(p);
    const textH = Math.min(lines * 116, h * 0.2) + 74;
    const v = herView(view, w, h, { textH, safeB: SAFE_B[kind], z: kind === 'reel' ? z : 0, drift });
    const [x, y] = pieceAt(view, v);
    const floor = v.panel ? v.box.h - 24 : v.textTop - 20;
    if (!(x > 20 && x < w - 20 && y > 20 && y < floor)) bad.push(`${p.slug} ${kind} ${lines} lines z${z}: ${Math.round(x)},${Math.round(y)} floor ${Math.round(floor)}`);
  }
  assert.deepEqual([...new Set(bad)].slice(0, 12), []);
});

test('a covered box has no gaps', () => {
  for (const [w, h] of Object.values(SIZES)) for (const focus of [[0, 0], [1, 1], [0.5, 0.5], [0.46, 0.8]]) {
    const r = coverRect(832, 1216, w, h, { focus, zoom: 1.1 });
    assert.ok(r.dx <= 0 && r.dy <= 0 && r.dx + r.dw >= w - 1 && r.dy + r.dh >= h - 1);
  }
});
