// Real photos and clips: taking them in, using them, and never posting a stand-in.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFileSync } from 'node:child_process';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-real-'));
process.env.CHARCHA_DATA = tmp;
const real = await import('../lib/real.mjs');
const { borrow, ffmpeg } = await import('../lib/paths.mjs');
const { index } = await import('../web/shared/data.js');
const { build, create, FORMATS } = await import('../web/shared/formats.js');
const { DEFAULTS } = await import('../lib/plan.mjs');
const { stamp } = await import('../lib/render.mjs');
const d = index(JSON.parse(fs.readFileSync(new URL('../data/winniee.json', import.meta.url), 'utf8')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const sharp = borrow('sharp');
const { lift, sheet } = await import('../lib/lift.mjs');
/** A photo of a disc on a sheet, in uneven light. */
function photo({ paper = [235, 228, 215], disc = [170, 40, 60], w = 600, h = 800, ring = false, busy = false } = {}) {
  const px = Buffer.alloc(w * h * 3);
  let s = 3;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = 1 - 0.45 * (x / w) - 0.1 * (y / h), d = Math.hypot(x - w / 2, y - h / 2);
    const on = ring ? d < 180 && d > 172 : d < 150;
    const shadow = !on && Math.hypot(x - w / 2 - 30, y - h / 2 - 40) < 160 ? 0.82 : 1;
    const tile = busy && (Math.floor(x / 40) + Math.floor(y / 40)) % 2 ? 0.45 : 1;
    for (let c = 0; c < 3; c++) px[(y * w + x) * 3 + c] = Math.max(0, Math.min(255, (on ? disc[c] : paper[c] * shadow * tile) * k + rnd() * 10));
  }
  return { px, w, h };
}
/** The light is worked out on a small copy, as it is for a real photo. */
const small = ({ px, w, h }, k = 3) => {
  const W = Math.floor(w / k), H = Math.floor(h / k), o = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) o[(y * W + x) * 3 + c] = px[(y * k * w + x * k) * 3 + c];
  return sheet(o, W, H);
};

test('a piece is lifted off a plain sheet in bad light, colours put right', () => {
  const p = photo();
  const s = small(p);
  assert.ok(s.ok, s.why);
  const { box } = lift(p.px, p.w, p.h, s.fit);
  assert.ok(Math.abs(box[0] - 0.25) < 0.03 && Math.abs(box[2] - 0.75) < 0.03 && Math.abs(box[1] - 0.3125) < 0.03 && Math.abs(box[3] - 0.6875) < 0.03, box.join());
  const at = (x, y) => [0, 1, 2].map((c) => p.px[(y * p.w + x) * 3 + c]);
  // The sheet is pure white everywhere, dark side and light; the disc keeps its red all across.
  for (const [x, y] of [[40, 60], [560, 60], [560, 740], [40, 740]]) assert.deepEqual(at(x, y), [255, 255, 255]);
  for (const x of [190, 300, 410]) { const [r, g, b] = at(x, 400); assert.ok(Math.abs(r - 184) < 22 && Math.abs(g - 45) < 18 && Math.abs(b - 71) < 18, `${x}: ${r},${g},${b}`); }
  // Its shadow stays.
  const sh = at(440, 500)[0];
  assert.ok(sh > 180 && sh < 235, `shadow ${sh}`);
});

test('a thin chain is kept', () => {
  const p = photo({ ring: true, disc: [150, 110, 50] });
  const { box } = lift(p.px, p.w, p.h, small(p).fit);
  assert.ok(box && Math.abs(box[0] - 0.2) < 0.04);
});

test('a coloured cloth, a busy ground and white on white are used whole', () => {
  assert.equal(small(photo({ paper: [225, 150, 150] })).why, 'coloured');
  assert.equal(small(photo({ busy: true })).why, 'busy');
  const p = photo({ disc: [228, 224, 214] });
  for (let i = 0; i < p.px.length; i += 3) if ((i / 3) % 37 < 4) for (let c = 0; c < 3; c++) p.px[i + c] = Math.max(0, p.px[i + c] - 14);
  const s = small(p);
  if (s.ok) assert.ok(['pale', 'empty'].includes(lift(p.px, p.w, p.h, s.fit).why));
});
const slug = d.live[0].slug;
const make = (formatId, kind, params = {}) => build(create({ id: `r-${formatId}`, date: '2026-12-10', time: '10:00', kind, formatId, d, settings: DEFAULTS, params }), d, DEFAULTS);

test('a sideways phone photo is kept upright', { skip: !sharp }, async () => {
  const f = path.join(tmp, 'a.jpg');
  await sharp({ create: { width: 400, height: 300, channels: 3, background: '#b54' } }).withMetadata({ orientation: 6 }).jpeg().toFile(f);
  const [m] = await real.add(slug, f, 'IMG 1.JPG');
  const size = await sharp(path.join(real.REAL, slug, path.basename(m.src))).metadata();
  assert.equal(m.clip, false);
  assert.deepEqual([size.width, size.height], [300, 400]);
});

test('a clip becomes a silent MP4 with a picture of it', { skip: !ffmpeg() }, async () => {
  const f = path.join(tmp, 'b.mov');
  execFileSync(ffmpeg(), ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=720x1280:rate=24:duration=1', '-f', 'lavfi', '-i', 'sine=duration=1', '-c:v', 'libx264', '-c:a', 'aac', f]);
  const list = await real.add(slug, f, 'clip.MOV');
  const c = list.find((m) => m.clip);
  assert.ok(fs.existsSync(path.join(real.REAL, slug, path.basename(c.src))) && fs.existsSync(path.join(real.REAL, slug, path.basename(c.poster))));
});

test('what can’t be read is refused and leaves nothing behind', async () => {
  const f = path.join(tmp, 'c.heic');
  fs.writeFileSync(f, 'no');
  const before = fs.readdirSync(path.join(real.REAL, slug)).length;
  await assert.rejects(real.add(slug, f, 'c.heic'), /JPG/);
  await assert.rejects(real.add(d.live[1].slug, f, 'c.jpg'), /read/);
  assert.equal(fs.readdirSync(path.join(real.REAL, slug)).length, before);
  assert.ok(!fs.existsSync(path.join(real.REAL, d.live[1].slug)));
});

test('every reel, post and story with a stand-in counts as one', () => {
  for (const f of FORMATS) for (const kind of f.kinds) {
    const spec = make(f.id, kind);
    if (spec.slugs.length) assert.equal(real.dummy(spec, {}), true, `${f.id} ${kind}`);
  }
  const all = Object.fromEntries(d.products.map((p) => [p.slug, [{ src: '/real/x/1.jpg' }]]));
  assert.equal(real.dummy(make('macro', 'reel'), all), false);
  // The model was photographed wearing stand-ins.
  assert.equal(real.dummy(make('her', 'post'), all), true);
});

test('adding a real photo means the files are made again', () => {
  const it = create({ id: 's', date: '2026-12-10', time: '10:00', kind: 'post', formatId: 'macro', d, settings: DEFAULTS, params: { slug } });
  const before = stamp(it, { ...d, real: {} }, DEFAULTS);
  assert.notEqual(stamp(it, { ...d, real: { [slug]: [{ src: '/real/x/1.jpg', clip: false }] } }, DEFAULTS), before);
});

test('removing takes the clip’s picture with it', () => {
  for (const m of real.list()[slug] ?? []) real.remove(slug, m.src);
  assert.deepEqual(real.list(), {});
  real.remove('../../etc', '../../x');
});
