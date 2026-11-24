// Taking the background off a product: the edge, the parts, the shadow, and where cut-outs are used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-cut-'));
process.env.CHARCHA_DATA = tmp;
const { cutPhoto, partsOf, refine } = await import('../lib/cutout.mjs');
const nobg = await import('../lib/nobg.mjs');
const real = await import('../lib/real.mjs');
const { borrow } = await import('../lib/paths.mjs');
const { index } = await import('../web/shared/data.js');
const { SIZES, build, create } = await import('../web/shared/formats.js');
const { clean } = await import('../web/shared/doc.js');
const { isBare, pictures } = await import('../web/engine/layers.js');
const { DEFAULTS } = await import('../lib/plan.mjs');
const d = index(JSON.parse(fs.readFileSync(new URL('../data/winniee.json', import.meta.url), 'utf8')));
const sharp = borrow('sharp');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** A photo of a ring or a disc, in uneven light and a little grain. ground(x, y): the colour behind it. */
function photo({ ground = () => [235, 228, 215], disc = [170, 40, 60], w = 600, h = 800, r = 150, hole = 0, shadow = 0.8, cx = w / 2, cy = h / 2, grain = 8 } = {}) {
  const px = Buffer.alloc(w * h * 3), truth = new Uint8Array(w * h);
  let s = 3;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = 1 - 0.25 * (x / w), q = Math.hypot(x - cx, y - cy), on = q < r && q >= hole;
    const sh = !on && Math.hypot(x - cx - 26, y - cy - 34) < r && Math.hypot(x - cx - 26, y - cy - 34) >= hole ? shadow : 1;
    truth[y * w + x] = on ? 1 : 0;
    const g = ground(x, y);
    for (let c = 0; c < 3; c++) px[(y * w + x) * 3 + c] = Math.max(0, Math.min(255, (on ? disc[c] : g[c] * sh) * k + rnd() * grain));
  }
  return { px, w, h, truth };
}
const CHECKS = (x, y) => ((Math.floor(x / 40) + Math.floor(y / 40)) % 2 ? [225, 190, 120] : [60, 80, 120]);
const save = async (p, name) => { const f = path.join(tmp, name); await sharp(p.px, { raw: { width: p.w, height: p.h, channels: 3 } }).jpeg({ quality: 92 }).toFile(f); return f; };
/** Answers like the model would: what is really the product, a little soft. box: when only part of the photo is asked about. */
const knows = (p) => {
  let turn = 0;
  return async (px) => {
    turn++;
    // The second look is at a crop: found by matching nothing more than its first call being the whole photo.
    if (turn > 1) return null;
    void px;
    const out = Buffer.alloc(1024 * 1024);
    for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) out[y * 1024 + x] = p.truth[Math.floor((y / 1024) * p.h) * p.w + Math.floor((x / 1024) * p.w)] ? 255 : 0;
    return out;
  };
};
const pixels = async (png) => { const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { at: (x, y) => [...data.subarray((Math.round(y * info.height) * info.width + Math.round(x * info.width)) * 4).subarray(0, 4)], w: info.width, h: info.height }; };

test('the edge is set where the colours change, and the old background leaves no rim', () => {
  const p = photo({ ground: () => [250, 246, 240], shadow: 1, grain: 4 });
  // A mask that is two pixels too fat and soft, as a model's is.
  const m = new Float32Array(p.w * p.h);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) m[y * p.w + x] = Math.max(0, Math.min(1, (152.5 - Math.hypot(x - 300, y - 400)) / 4 + 0.5));
  const { alpha, rgb } = refine(p.px, p.w, p.h, m);
  const at = (x, y) => y * p.w + x;
  assert.ok(alpha[at(300, 400)] > 0.98 && alpha[at(300, 560)] < 0.02);
  assert.ok(alpha[at(300, 400 + 154)] < 0.12, `just outside: ${alpha[at(300, 554)]}`);
  assert.ok(alpha[at(300, 400 + 147)] > 0.85, `just inside: ${alpha[at(300, 547)]}`);
  // Where the edge is half there, its colour is the disc's, not a mix with the paper.
  for (let r = 146; r < 153; r++) { const i = at(300, 400 + r); if (alpha[i] > 0.15) assert.ok(rgb[i * 3 + 1] < 120, `rim at ${r}: ${rgb[i * 3 + 1]} with ${alpha[i].toFixed(2)}`); }
});

test('a thin ring keeps its hole and a chain’s links are opened', () => {
  const p = photo({ ground: () => [245, 243, 238], disc: [150, 110, 50], r: 160, hole: 150, shadow: 1, grain: 4 });
  // The model filled a small link in; the ground shows through it all the same.
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (Math.hypot(x - 300, y - 200) < 3.5) for (let c = 0; c < 3; c++) p.px[(y * p.w + x) * 3 + c] = [245, 243, 238][c] * (1 - 0.25 * (x / p.w));
  const m = new Float32Array(p.w * p.h);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const q = Math.hypot(x - 300, y - 400); m[y * p.w + x] = q < 161 && q > 149 ? 1 : Math.hypot(x - 300, y - 200) < 6.5 ? 1 : 0; }
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const q = Math.hypot(x - 300, y - 200); if (q >= 3.5 && q < 6.5) for (let c = 0; c < 3; c++) p.px[(y * p.w + x) * 3 + c] = [150, 110, 50][c]; }
  // A wire joins the link to the ring.
  for (let y = 206; y < 244; y++) for (let x = 298; x < 303; x++) { m[y * p.w + x] = 1; for (let c = 0; c < 3; c++) p.px[(y * p.w + x) * 3 + c] = [150, 110, 50][c]; }
  const { alpha } = refine(p.px, p.w, p.h, m);
  assert.ok(alpha[400 * p.w + 300] < 0.02, 'the hole');
  assert.ok(alpha[400 * p.w + 455] > 0.8, 'the ring');
  assert.ok(alpha[200 * p.w + 300] < 0.4, `the link: ${alpha[200 * p.w + 300]}`);
});

test('the second earring and a broken chain are kept; crumbs and marble veins are not', () => {
  const w = 400, h = 400, of = new Int32Array(w * h), on = new Uint8Array(w * h), sizes = [0, 0, 0, 0, 0];
  const put = (id, f) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (f(x, y)) { of[y * w + x] = id; on[y * w + x] = 1; sizes[id]++; } };
  put(1, (x, y) => Math.hypot(x - 110, y - 250) < 50);
  put(2, (x, y) => Math.hypot(x - 290, y - 250) < 46);
  put(3, (x, y) => x >= 108 && x < 112 && y > 150 && y < 197);
  put(4, (x, y) => y >= 30 && y < 32 && x > 250 && x < 380);
  assert.deepEqual([...partsOf({ of, sizes }, on, w, h)], [0, 1, 1, 1, 0]);
});

test('a piece on a plain sheet keeps its real shadow; on a busy ground it gets a soft one', { skip: !sharp }, async () => {
  const p = photo();
  const c = await cutPhoto(sharp, await save(p, 'sheet.jpg'), knows(p));
  assert.ok(c.sure && c.own && c.sheet === 'white', JSON.stringify({ ...c, png: 0, shade: 0 }));
  const a = await pixels(c.png), s = await pixels(c.shade);
  assert.ok(a.at((c.box[0] + c.box[2]) / 2, (c.box[1] + c.box[3]) / 2)[3] > 250 && a.at(0.01, 0.01)[3] === 0);
  // Below and to the right, where the light threw it.
  assert.ok(s.at(0.79, 0.79)[0] < 235, `shadow ${s.at(0.79, 0.79)[0]}`);
  const q = photo({ ground: CHECKS });
  const b = await cutPhoto(sharp, await save(q, 'busy.jpg'), knows(q));
  assert.ok(b.sure && !b.own && !b.sheet);
  const bp = await pixels(b.png);
  assert.ok(bp.at(0.5, 0.45)[3] > 250 && bp.at(0.02, 0.02)[3] === 0);
});

test('what isn’t one thing on a ground is left whole, and nothing is nothing', { skip: !sharp }, async () => {
  const p = photo({ r: 520, ground: CHECKS });
  const c = await cutPhoto(sharp, await save(p, 'scene.jpg'), knows(p));
  assert.equal(c.sure, false);
  const none = photo({ r: 0, ground: CHECKS });
  assert.equal((await cutPhoto(sharp, await save(none, 'none.jpg'), knows(none))).why, 'empty');
});

test('a chain that runs off the top fades out instead of stopping', { skip: !sharp }, async () => {
  const p = photo({ cy: 420 });
  for (let y = 0; y < 300; y++) for (let x = 296; x < 305; x++) { p.truth[y * p.w + x] = 1; for (let c = 0; c < 3; c++) p.px[(y * p.w + x) * 3 + c] = [140, 100, 40][c]; }
  const c = await cutPhoto(sharp, await save(p, 'chain.jpg'), knows(p));
  assert.equal(c.top, true);
  const a = await pixels(c.png), x = (c.box[0] + c.box[2]) / 2;
  assert.ok(a.at(x, 0)[3] < 30 && a.at(x, 0.3)[3] > 200);
});

test('a picture that already has no background keeps its own edge', { skip: !sharp }, async () => {
  const f = path.join(tmp, 'clear.png');
  await sharp({ create: { width: 400, height: 400, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: Buffer.from('<svg width="400" height="400"><circle cx="200" cy="200" r="90" fill="#c33"/></svg>') }]).png().toFile(f);
  const c = await cutPhoto(sharp, f, async () => { throw new Error('not asked'); });
  assert.ok(c.sure && c.box && Math.abs(c.w - 186) < 14, `${c.w}`);
});

test('without the model a piece on a plain sheet is still cut out; anything else is left whole', { skip: !sharp }, async () => {
  const none = async () => null;
  const c = await cutPhoto(sharp, await save(photo(), 'plain.jpg'), none);
  assert.ok(c.sure && c.png, c.why);
  const hoop = await cutPhoto(sharp, await save(photo({ hole: 120, shadow: 1 }), 'hoop.jpg'), none);
  assert.ok((await pixels(hoop.png)).at(0.5, 0.5)[3] < 20, 'the middle of a hoop is open');
  assert.equal((await cutPhoto(sharp, await save(photo({ ground: CHECKS }), 'b2.jpg'), none)).why, 'busy');
  assert.equal((await cutPhoto(sharp, await save(photo({ ground: () => [225, 150, 150] }), 'col.jpg'), none)).why, 'coloured');
});

test('only product pictures can be asked for', () => {
  for (const x of ['/media/../plan.json', '/shots/a.json', '/media/a.mp4', '/w/images/model/portrait.webp', 'C:/x.jpg', null, '/plan.json']) assert.equal(nobg.fileOf(x), null, String(x));
  assert.ok(nobg.fileOf('/media/a.jpg').startsWith(tmp) && nobg.fileOf(`/w/images/products/${d.live[0].slug}/detail.webp`));
});

test('a picture of a 3D piece is shot again as it was; a photo is cut out once, and again when it changes', { skip: !sharp }, async () => {
  const s = nobg.shotOf('/w/images/products/amber-sandhya-hoops/detail.webp', d);
  assert.ok(s.slug === 'amber-sandhya-hoops' && s.close && s.azimuth === 22);
  fs.mkdirSync(path.join(tmp, 'shots'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'shots/sharbat-translucent-bangle-abc-cut.json'), JSON.stringify({ elevation: 30, azimuth: 5, light: 0, zoom: 0.7, close: true, shape: 'tall', backdrop: 'none' }));
  const t = nobg.shotOf('/shots/sharbat-translucent-bangle-abc-cut.jpg', d);
  assert.ok(t.slug === 'sharbat-translucent-bangle' && t.h === 1920 && t.elevation === 30 && t.close);
  assert.equal(nobg.shotOf('/shots/sharbat-translucent-bangle-old.jpg', d), null);
  fs.mkdirSync(path.join(tmp, 'media'), { recursive: true });
  const file = path.join(tmp, 'media/one.jpg'), put = (p) => sharp(p.px, { raw: { width: p.w, height: p.h, channels: 3 } }).jpeg().toFile(file);
  await put(photo());
  assert.equal(nobg.look('/media/one.jpg', d), null);
  const [a, b] = await Promise.all([nobg.cut('/media/one.jpg', d), nobg.cut('/media/one.jpg', d)]);
  assert.ok(a === b && a.kind === 'photo' && a.sure && a.p && a.png, JSON.stringify(a));
  for (const x of ['p.webp', 's.webp', 'png.png', 'info.json']) assert.ok(fs.existsSync(path.join(nobg.NOBG, 'media_one.jpg', x)), x);
  assert.equal((await nobg.cut('/media/one.jpg', d)).stamp, a.stamp);
  await new Promise((ok) => setTimeout(ok, 20));
  await put(photo({ disc: [20, 120, 60], r: 130 }));
  assert.equal(nobg.look('/media/one.jpg', d), null);
  assert.notEqual((await nobg.cut('/media/one.jpg', d)).stamp, a.stamp);
  nobg.remove('/media/one.jpg');
  assert.ok(!fs.existsSync(path.join(nobg.NOBG, 'media_one.jpg')));
  assert.equal((await nobg.cut('/media/gone.jpg', d)).why, 'missing');
});

test('a real photo is the piece without its background; a scene is kept whole', { skip: !sharp }, async () => {
  const slug = d.live[0].slug;
  const src = await real.add(slug, await save(photo(), 'r1.jpg'), 'IMG.JPG');
  assert.ok(!real.list()[slug][0].cut && !real.list()[slug][0].why, 'not cut out yet');
  await nobg.cut(src, d);
  assert.equal(real.list()[slug][0].cut.src, src);
  const busy = await real.add(slug, await save(photo({ ground: CHECKS }), 'r2.jpg'), 'IMG2.JPG');
  await nobg.cut(busy, d);
  assert.equal(real.list()[slug].find((m) => m.src === busy).why, 'busy');
  for (const m of real.list()[slug]) real.remove(slug, m.src);
  assert.deepEqual(real.list(), {});
  assert.deepEqual(nobg.made(), []);
});

const docOf = (formatId, kind, params = {}) => build(create({ id: `c-${formatId}`, date: '2026-12-10', time: '10:00', kind, formatId, d, settings: DEFAULTS, params, pick: { date: '2026-12-10', day: d.days[0] } }), d, DEFAULTS).doc;

test('a post knows which pictures it needs without their background', () => {
  const doc = docOf('finder', 'post');
  assert.ok(pictures(doc, d).every((x) => /\/product\.webp$/.test(x)) && pictures(doc, d).length >= 2);
  const l = doc.scenes[0].layers.find((x) => x.type === 'piece');
  Object.assign(l, { look: 'detail' });
  const want = `/w/images/products/${doc.slots[l.slot]}/detail.webp`;
  assert.ok(pictures(doc, d).includes(want));
  l.ground = 'keep';
  assert.ok(!pictures(doc, d).includes(want));
  Object.assign(l, { look: 'file', src: '/media/x.mp4', ground: undefined });
  assert.ok(!pictures(doc, d).includes('/media/x.mp4'));
});

test('a product’s background is off unless it’s wanted; a scene’s is on unless it isn’t', () => {
  const D = { cuts: { '/media/a.jpg': { sure: true }, '/media/b.jpg': { sure: false }, '/media/c.jpg': { why: 'empty' } } };
  assert.equal(isBare({}, '/media/a.jpg', D), true);
  assert.equal(isBare({ ground: 'keep' }, '/media/a.jpg', D), false);
  assert.equal(isBare({}, '/media/b.jpg', D), false);
  assert.equal(isBare({ ground: 'cut' }, '/media/b.jpg', D), true);
  assert.equal(isBare({ ground: 'cut' }, '/media/c.jpg', D), false);
  assert.equal(isBare({}, '/media/new.jpg', D), null);
});

test('the choice is kept, and a full-page styled photo stays a photo', () => {
  const doc = docOf('finder', 'post'), l = doc.scenes[0].layers.find((x) => x.type === 'piece');
  Object.assign(l, { look: 'styled', ground: 'keep', glass: 0.4, shadow: 0.1 });
  const back = clean(JSON.parse(JSON.stringify(doc)), d, SIZES).scenes[0].layers.find((x) => x.id === l.id);
  assert.ok(back.ground === 'keep' && back.glass === 0.4 && back.shadow === 0.1);
  assert.equal(clean({ ...doc, scenes: [{ ...doc.scenes[0], layers: [{ ...l, ground: 'x' }] }] }, d, SIZES).scenes[0].layers[0].ground, undefined);
  for (const f of ['macro', 'story', 'meaning', 'spot']) { let x; try { x = docOf(f, 'post'); } catch { continue; } for (const sc of x.scenes) for (const q of sc.layers) if (q.look === 'styled' && q.box[2] === 1080) assert.equal(q.ground, 'keep'); }
});
