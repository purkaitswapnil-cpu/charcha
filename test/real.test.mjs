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
const slug = d.live[0].slug;
const make = (formatId, kind, params = {}) => build(create({ id: `r-${formatId}`, date: '2026-12-10', time: '10:00', kind, formatId, d, settings: DEFAULTS, params }), d, DEFAULTS);

test('a sideways phone photo is kept upright', { skip: !sharp }, async () => {
  const f = path.join(tmp, 'a.jpg');
  await sharp({ create: { width: 400, height: 300, channels: 3, background: '#b54' } }).withMetadata({ orientation: 6 }).jpeg().toFile(f);
  const src = await real.add(slug, f, 'IMG 1.JPG');
  const [m] = real.list()[slug];
  assert.equal(m.src, src);
  const size = await sharp(path.join(real.REAL, slug, path.basename(m.src))).metadata();
  assert.equal(m.clip, false);
  assert.deepEqual([size.width, size.height], [300, 400]);
});

test('a clip becomes a silent MP4 with a picture of it', { skip: !ffmpeg() }, async () => {
  const f = path.join(tmp, 'b.mov');
  execFileSync(ffmpeg(), ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=720x1280:rate=24:duration=1', '-f', 'lavfi', '-i', 'sine=duration=1', '-c:v', 'libx264', '-c:a', 'aac', f]);
  const src = await real.add(slug, f, 'clip.MOV');
  const c = real.list()[slug].find((m) => m.clip);
  assert.equal(c.src, src);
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
    if (spec.slugs.length) assert.equal(real.held(spec, { ...d, real: {} }), true, `${f.id} ${kind}`);
  }
  const all = Object.fromEntries(d.products.map((p) => [p.slug, [{ src: '/real/x/1.jpg' }]]));
  assert.equal(real.held(make('macro', 'reel'), { ...d, real: all }), false);
  // The model was photographed wearing stand-ins.
  assert.equal(real.held(make('her', 'post'), { ...d, real: all }), true);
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
