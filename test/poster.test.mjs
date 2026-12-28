// The server that posts: only what was approved, at its time, once. Against a stand-in Instagram with its own clock.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { dueAt, lineup, poster, readState, readWant } from '../lib/poster/core.mjs';
import { captionFor, site } from '../lib/poster/site.mjs';
import { offered, receive } from '../lib/poster/sync.mjs';
import { toTimes } from '../lib/plan.mjs';
import { HOST, FILES, telegram, withServer } from '../ops/poster/setup.mjs';
import { parseEnv } from '../lib/paths.mjs';
import { check, stops } from '../web/shared/rules.js';

const MIN = 60e3, ist = (d, t) => Date.parse(`${d}T${t}:00+05:30`), sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
const clean = [];
test.after(() => { for (const d of clean) fs.rmSync(d, { recursive: true, force: true }); });
const folder = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'poster-')); clean.push(d); return d; };

const FILE = { 'reel.mp4': 'a reel', 'cover.jpg': 'its cover', '1.jpg': 'one', '2.jpg': 'two' };
const item = (id, date, time, kind = 'reel', over = {}) => {
  const names = over.names ?? (kind === 'reel' ? ['reel.mp4', 'cover.jpg'] : ['1.jpg']);
  const x = { id, kind, date, time, caption: `Caption of ${id}`, alt: ['alt'], ai: false, files: names.map((name) => ({ name, size: FILE[name].length, sha: sha(FILE[name]) })), ...over };
  delete x.names;
  return { ...x, stamp: sha(JSON.stringify([x.caption, x.ai, x.files])).slice(0, 16) };
};
const wire = (items, sending = [], over = {}) => Readable.from([Buffer.from(`${JSON.stringify({ items, sending, daily: { reel: '19:00', post: '19:30' }, ...over })}\n${sending.flatMap((id) => items.find((x) => x.id === id).files.map((f) => FILE[f.name])).join('')}`)]);
/** The whole hand-over, as the laptop does it. */
const give = async (dir, items) => { const r = await receive(dir, wire(items)); return r.need.length ? receive(dir, wire(items, r.need)) : r; };

/** Instagram's side: uploads take `slow` minutes, and it can be told to misbehave. */
function world({ slow = 3, start }) {
  const w = { t: start, posts: [], uploads: new Map(), said: [], calls: [], bad: {}, n: 0, me: '77' };
  const go = (name) => { w.calls.push(name); const b = w.bad[name]; if (b) { const e = typeof b === 'function' ? b() : b; if (e) throw e; } };
  const make = (kind, caption, children) => { const id = `c${++w.n}`; w.uploads.set(id, { kind, caption, children, at: w.t }); return id; };
  w.ig = {
    account: async () => { go('account'); return { user_id: w.me, username: 'winniee' }; },
    begin: async ({ user, spec, files, urls }) => { go('begin'); assert.equal(user, '77'); w.urls = urls; return files.length > 1 ? { children: files.map(() => make('child')) } : { container: make(spec.kind, spec.caption) }; },
    join: async ({ spec, children }) => { go('join'); return make('post', spec.caption, children); },
    progress: async (id) => { go('progress'); const u = w.uploads.get(id); return { status_code: u.public ? 'PUBLISHED' : u.broken ? 'ERROR' : w.t - u.at >= slow * MIN ? 'FINISHED' : 'IN_PROGRESS', status: u.broken }; },
    release: async (user, id) => { const u = w.uploads.get(id), out = () => { assert.ok(!u.public, 'published twice'); u.public = true; w.posts.push({ caption: u.caption, at: w.t, kind: u.kind, children: u.children }); }; w.calls.push('release'); const b = w.bad.release?.(); if (b?.after) { out(); throw b.after; } if (b) throw b; out(); return `p-${id}`; },
    link: async (id) => `https://instagram.com/p/${id}`,
    newest: async () => w.posts.map((p, i) => ({ id: `p${i}`, caption: p.caption, permalink: `https://instagram.com/p/found${i}` })),
  };
  return w;
}
function rig(dir, w, over = {}) {
  const pub = path.join(dir, 'public');
  fs.mkdirSync(pub, { recursive: true });
  const make = () => poster({ dir, pub, pubUrl: 'https://x/f', user: '77', ig: w.ig, tell: async (s) => { w.said.push(s); }, up: async (u) => fs.existsSync(path.join(pub, u.slice('https://x/f/'.length))), now: () => w.t, log: () => {}, ...over });
  let p = make();
  return {
    pub, get p() { return p; },
    restart() { p = make(); },
    /** Lets time pass until `to`, round by round, as the daemon would; faster while nothing is near its time. */
    async until(to) {
      while (w.t < to) {
        const wait = await p.round(), near = p.list().items.some((x) => p.state.items[x.id]?.is !== 'posted' && dueAt(x) - w.t < 36 * MIN && w.t - dueAt(x) < 200 * MIN);
        w.t = Math.min(to, w.t + (near || Object.values(p.state.items).some((x) => x.is === 'asked') ? wait : 5 * MIN));
      }
      await p.round();
    },
  };
}
const day = '2026-12-29', next = '2026-12-30';

test('a reel at 7:00 and a post at 7:30, on the second, uploaded early and hidden until then', async () => {
  const dir = folder(), w = world({ start: ist(day, '12:00') }), r = rig(dir, w);
  await give(dir, [item('r1', day, '19:00'), item('p1', day, '19:30', 'post', { names: ['1.jpg', '2.jpg'] })]);
  await r.until(ist(day, '18:29'));
  assert.equal(w.uploads.size, 0, 'nothing is uploaded before half an hour ahead');
  await r.until(ist(day, '18:59'));
  assert.equal(w.posts.length, 0);
  assert.equal(r.p.state.items.r1.is, 'ready');
  assert.equal(fs.readdirSync(r.pub).length, 1);
  assert.match(fs.readdirSync(r.pub)[0], /^[0-9a-f]{32}$/);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(r.pub, fs.readdirSync(r.pub)[0], 'reel.mp4')).mode & 0o777, 0o644);
  await r.until(ist(day, '20:00'));
  assert.deepEqual(w.posts.map((p) => [p.caption, p.at]), [['Caption of r1', ist(day, '19:00')], ['Caption of p1', ist(day, '19:30')]]);
  assert.equal(w.posts[1].children.length, 2);
  assert.deepEqual(fs.readdirSync(r.pub), [], 'the public files are gone again');
  await r.until(ist(next, '16:00'));
  assert.equal(w.posts.length, 2);
  assert.match(w.said[1], /^The 7:00 pm reel is on Instagram\. https/);
});

test('taken back, changed or paused: right up to the last second', async () => {
  const dir = folder(), w = world({ start: ist(day, '18:00') }), r = rig(dir, w);
  await give(dir, [item('r1', day, '19:00'), item('p1', day, '19:30', 'post')]);
  await r.until(ist(day, '19:00') - 1000);
  assert.equal(r.p.state.items.r1.is, 'ready');
  await give(dir, [item('p1', day, '19:30', 'post')]);
  await r.until(ist(day, '19:10'));
  assert.equal(w.posts.length, 0, 'the reel was taken back');
  await give(dir, [item('p1', day, '19:30', 'post', { caption: 'New words' })]);
  fs.writeFileSync(path.join(dir, 'paused'), '');
  await r.until(ist(day, '20:00'));
  assert.equal(w.posts.length, 0);
  fs.rmSync(path.join(dir, 'paused'));
  await r.until(ist(day, '20:20'));
  assert.deepEqual(w.posts.map((p) => p.caption), ['New words']);
});

test('an answer that gets lost never means twice', async () => {
  for (const out of [true, false]) {
    const dir = folder(), w = world({ start: ist(day, '18:00') }), r = rig(dir, w);
    let n = 0;
    w.bad.release = () => (n++ ? null : out ? { after: new Error('fetch failed') } : new Error('fetch failed'));
    await give(dir, [item('r1', day, '19:00')]);
    await r.until(ist(day, '21:00'));
    assert.equal(w.posts.length, 1);
    assert.equal(r.p.state.items.r1.is, 'posted');
    assert.equal(r.p.state.items.r1.permalink, out ? 'https://instagram.com/p/found0' : 'https://instagram.com/p/p-c1');
    assert.equal(n, out ? 1 : 2);
  }
});

test('stopped in the middle of posting, it asks before doing anything', async () => {
  const dir = folder(), w = world({ start: ist(day, '18:00') }), r = rig(dir, w);
  await give(dir, [item('r1', day, '19:00')]);
  await r.until(ist(day, '19:00') - 1000);
  // The power goes just after Instagram published it, before that could be noted; then the laptop drops it from the list.
  const real = w.ig.release;
  w.ig.release = async (...a) => { await real(...a); return new Promise(() => {}); };
  w.t += 1000;
  r.p.round();
  await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(readState(dir).items.r1.is, 'asked');
  w.ig.release = real;
  r.restart();
  await give(dir, []);
  await r.until(ist(day, '20:00'));
  assert.equal(w.posts.length, 1);
  assert.equal(readState(dir).items.r1.is, 'posted');
});

test('a bad upload is tried again, then the owner is told', async () => {
  const dir = folder(), w = world({ start: ist(day, '18:00') }), r = rig(dir, w);
  await give(dir, [item('r1', day, '19:00')]);
  let n = 0;
  const begin = w.ig.begin;
  w.ig.begin = async (a) => { const c = await begin(a); if (n++ < 1) w.uploads.get(c.container).broken = 'Media could not be fetched'; return c; };
  await r.until(ist(day, '19:30'));
  assert.deepEqual(w.posts.map((p) => p.at), [ist(day, '19:00')], 'one bad upload still makes it on time');

  const dir2 = folder(), w2 = world({ start: ist(day, '18:00') }), r2 = rig(dir2, w2);
  await give(dir2, [item('r2', day, '19:00')]);
  w2.bad.begin = Object.assign(new Error('Instagram: Unsupported video'), { said: true });
  await r2.until(ist(day, '21:30'));
  assert.equal(r2.p.state.items.r2.is, 'failed');
  assert.deepEqual(w2.said.slice(1), ['The 7:00 pm reel is having trouble. Still trying. Instagram: Unsupported video', 'The 7:00 pm reel didn’t go out. Instagram: Unsupported video']);
  assert.deepEqual(fs.readdirSync(r2.pub), []);
  // Given a new time, it gets a fresh start.
  delete w2.bad.begin;
  await give(dir2, [item('r2', day, '22:00')]);
  await r2.until(ist(day, '22:10'));
  assert.equal(w2.posts.length, 1);
});

test('the server was off: late is fine for three hours, then it waits for the owner', async () => {
  const dir = folder(), w = world({ start: ist(day, '20:00') }), r = rig(dir, w);
  await give(dir, [item('r1', day, '19:00'), item('r0', day, '16:00')]);
  await r.until(ist(day, '20:10'));
  assert.deepEqual(w.posts.map((p) => p.caption), ['Caption of r1']);
  assert.equal(r.p.state.items.r0.is, 'missed');
});

test('at five it says what is missing, once, and only then', async () => {
  const dir = folder(), w = world({ start: ist(day, '12:00') }), r = rig(dir, w);
  await give(dir, [item('r1', day, '19:00'), item('p1', day, '19:30', 'post'), item('r2', next, '19:00')]);
  await r.until(ist(day, '18:20'));
  assert.deepEqual(w.said, ['Nothing approved for tomorrow: post (7:30 pm).\nOpen Charcha on the laptop, approve, and wait for “On the server”.']);
  w.me = '99';
  await r.until(ist(next, '17:30'));
  assert.match(w.said.at(-1), /Nothing approved for today: post \(7:30 pm\)\.[\s\S]*another account/);
});

test('the hand-over: asks for what it lacks, keeps only whole files, forgets what was taken back', async () => {
  const dir = folder(), a = item('a', day, '19:00'), b = item('b', next, '19:00');
  assert.deepEqual((await receive(dir, wire([a, b]))).need, ['a', 'b']);
  assert.deepEqual(readWant(dir).items, [], 'nothing counts without its files');
  assert.deepEqual((await receive(dir, wire([a, b], ['a']))).need, ['b']);
  assert.deepEqual(readWant(dir).items.map((x) => x.id), ['a']);
  await receive(dir, wire([a, b], ['b']));
  assert.deepEqual((await receive(dir, wire([b]))).need, []);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'files')), [`b~${b.stamp}`]);
  // Damaged or cut short on the way, or not a list at all: what was there stays.
  const c = item('c', day, '19:00'), whole = Buffer.concat(await Array.fromAsync(wire([b, c], ['c'])));
  await assert.rejects(receive(dir, Readable.from([whole.subarray(0, whole.length - 3)])), /whole/);
  const hurt = Buffer.from(whole);
  hurt[hurt.length - 1] ^= 1;
  await assert.rejects(receive(dir, Readable.from([hurt])), /damaged/);
  for (const bad of [{ id: '../x' }, { kind: 'story' }, { time: '25:00' }, { files: [{ name: '../../etc/x.jpg', size: 1, sha: sha('') }] }]) await assert.rejects(receive(dir, wire([{ ...b, ...bad }])), /can’t be read/);
  assert.deepEqual(readWant(dir).items.map((x) => x.id), ['b']);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'files')), [`b~${b.stamp}`]);
});

/* ------------------------------ reels from the website ------------------------------ */

async function website(reels) {
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), crypto.randomBytes(500)]);
  const s = http.createServer((q, a) => { if (q.url === '/feeds/reels.json') return s.down ? a.writeHead(500).end() : a.end(JSON.stringify({ reels: s.reels })); if (/\.mp4$/.test(q.url)) return a.end(q.url.includes('fake') ? 'not a video at all' : mp4); a.writeHead(404).end(); });
  s.reels = reels;
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  s.feed = `http://127.0.0.1:${s.address().port}/feeds/reels.json`;
  return s;
}
const bangle = { slug: 'x', name: 'Rose Bangle', category: 'bracelets-and-bangles', short: 'Clear resin with rose petals' };

test('a reel put on the website waits for a yes, then takes the next free evening', async () => {
  const dir = folder(), w = world({ start: ist(day, '12:00') });
  const s = await website([{ src: '/videos/uploads/rose-1.mp4', caption: 'Roses, kept', product: bangle }, { src: '/videos/uploads/fake.mp4' }, { src: 'https://elsewhere.com/x.mp4' }, { src: '/videos/uploads/../../x.mp4' }]);
  try {
    const web = site({ dir, feeds: ['http://127.0.0.1:9/no', s.feed], tell: async (x) => { w.said.push(x); }, page: 'https://page', now: () => w.t, log: () => {} });
    const r = rig(dir, w, { web: web.approved });
    // The laptop already has a reel for today.
    await give(dir, [item('r1', day, '19:00')]);
    await web.look();
    await web.look();
    const [id] = Object.keys(web.book.items);
    assert.equal(Object.keys(web.book.items).length, 1, 'only a real MP4 from the website’s own uploads');
    assert.deepEqual(w.said, ['A new reel is on the website. Approve it for Instagram: https://page']);
    assert.equal(web.book.items[id].caption, 'Roses, kept.\n\nRose Bangle. Clear resin with rose petals.\n\nSave this for later.\n\n#Winniee #ResinJewellery #Bangles #GiftsForHer #DesignedInIndia');
    await r.until(ist(day, '18:50'));
    assert.deepEqual(r.p.list().items.map((x) => x.id), ['r1'], 'not without a yes');
    assert.throws(() => web.approve(id, { caption: 'Handmade! 20% off' }), /Not claimed: handmade/);
    assert.throws(() => web.approve(id, { caption: ' ' }), /Write a caption/);
    web.approve(id, { caption: 'My words', ai: true });
    assert.deepEqual(r.p.list().items.map((x) => [x.id, x.date, x.time]), [['r1', day, '19:00'], [id, next, '19:00']]);
    await r.until(ist(next, '20:00'));
    assert.deepEqual(w.posts.map((p) => [p.caption, p.at]), [['Caption of r1', ist(day, '19:00')], ['My words', ist(next, '19:00')]]);
    await r.until(ist('2027-01-02', '12:00'));
    assert.equal(w.posts.length, 2);
    // Decided things stay decided, even when the website can't be read or the video is taken off it.
    s.down = true;
    await web.look();
    s.down = false;
    s.reels = [];
    await web.look();
    assert.ok(web.book.items[id]);
  } finally { s.close(); }
});

test('website reels queue up in order, step aside for the laptop’s, and never share an evening', () => {
  const now = ist(day, '19:10'), web = [{ id: 'b', approved: '2' }, { id: 'a', approved: '1' }, { id: 'c', approved: '3' }];
  const want = { daily: { reel: '19:00' }, items: [{ kind: 'reel', date: '2026-12-31' }, { kind: 'post', date: next }] };
  assert.deepEqual(lineup({ want, web, states: {}, now }).map((x) => [x.id, x.date]), [['a', next], ['b', '2027-01-01'], ['c', '2027-01-02']]);
  // One already uploading tonight keeps tonight, unless the laptop took the evening.
  const states = { b: { is: 'upload', kind: 'reel', due: ist(next, '19:00') } }, at = ist(next, '18:45');
  assert.deepEqual(lineup({ want: { items: [] }, web, states, now: at }).map((x) => [x.id, x.date]), [['b', next], ['a', '2026-12-31'], ['c', '2027-01-01']]);
  assert.equal(lineup({ want: { items: [{ kind: 'reel', date: next }] }, web, states, now: at }).find((x) => x.id === 'b').date, '2027-01-01');
  // An evening that had its reel is over; a failed one waits where it was.
  const past = { z: { is: 'posted', kind: 'reel', due: ist(next, '19:00') }, a: { is: 'failed', kind: 'reel', due: ist(day, '19:00') } };
  assert.deepEqual(lineup({ want: { items: [] }, web, states: past, now: at }).map((x) => [x.id, x.date]), [['a', day], ['b', '2026-12-31'], ['c', '2027-01-01']]);
});

test('the words written for a website reel always pass Winniee’s rules', () => {
  const ctx = { orders: 'closed', website: '', prices: null };
  for (const r of [{}, { caption: 'Handmade with love, 50% off!' }, { caption: 'Order now at winniee.com', product: { ...bangle, short: 'Real gold, waterproof' } }, { caption: 'x'.repeat(100), product: bangle }]) {
    const c = captionFor(r, ctx);
    assert.deepEqual(stops(check(c, 'caption', ctx)), [], c);
    assert.ok(c.length > 40 && (c.match(/#/g) ?? []).length <= 5);
  }
});

/* ------------------------------ setting up ------------------------------ */

test('the plan’s reels and posts move to the evening; the rest stays', () => {
  const it = (date, kind, time, over = {}) => ({ id: `${date}-${kind}-${time}`, date, kind, time, status: 'idea', ...over });
  const items = [it(day, 'reel', '19:30'), it(day, 'post', '13:00'), it(day, 'story', '10:00'), it(next, 'reel', '19:30', { status: 'posted' }), it(next, 'post', '13:00', { opening: true }), it('2026-12-01', 'reel', '19:30'), it(day, 'reel', '20:30')];
  assert.equal(toTimes(items, { from: day, times: { reel: '19:00', post: '19:30' } }), 2);
  assert.deepEqual(items.map((x) => x.time), ['19:00', '19:30', '10:00', '19:30', '13:00', '19:30', '20:30']);
  assert.equal(toTimes(items, { from: day, times: { reel: '20:00' }, only: { reel: '19:00' } }), 1);
});

test('setup adds one line to .env, ships only what the server runs, and quotes the bot’s keys', async () => {
  const env = 'IG_ACCESS_TOKEN=\nTELEGRAM_BOT_TOKEN=1:a\n', out = withServer(env, 'ubuntu@1.2.3.4');
  assert.ok(out.startsWith(env));
  assert.equal(parseEnv(out).POSTER_SSH, 'ubuntu@1.2.3.4');
  assert.equal(withServer(out, 'ubuntu@1.2.3.4'), out);
  assert.equal(telegram({ TELEGRAM_BOT_TOKEN: '1:a' }), '');
  assert.equal(telegram({ TELEGRAM_BOT_TOKEN: "1'; rm", TELEGRAM_CHAT_ID: '5' }), '');
  assert.match(HOST, /^post\.[0-9-]+\.sslip\.io$/);
  // Every file the server's program reads is in the list.
  const root = new URL('../', import.meta.url), need = new Set(), read = (f) => { if (need.has(f)) return; need.add(f); for (const m of fs.readFileSync(new URL(f, root), 'utf8').matchAll(/(?:from|import\()\s*'(\.[^']+)'/g)) read(new URL(m[1], new URL(f, root)).pathname.slice(root.pathname.length)); };
  read('lib/poster/main.mjs');
  assert.deepEqual([...need].filter((f) => !FILES.includes(f)), []);
});

/** The laptop's end of an offer, against the server's: what it sends for each it's asked for. */
const offering = async (dir, reels, over = [], opt = {}) => {
  const offers = reels.map(({ body, ...x }) => x), ask = (sending, body = '') => offered(dir, Readable.from([Buffer.from(`${JSON.stringify({ offers, over, sending })}\n${body}`)]), { room: () => 1e12, ...opt });
  let r = await ask(null);
  const asked = [...r.need];
  while (r.need.length && opt.most !== 0) { const x = reels.find((q) => q.id === r.need[0]); r = await ask({ id: x.id, ver: x.ver, files: [{ name: 'reel.mp4', size: x.body.length, sha: sha(x.body) }] }, x.body); }
  return { ...r, asked };
};
const old = (id, body = `film ${id}`, over = {}) => ({ id, ver: sha(body).slice(0, 16), title: `Title ${id}`, caption: `Words of ${id}`, ai: true, body, ...over });

test('finished reels from the laptop: each waits for a yes, then they fill the free evenings, once each', async () => {
  const dir = folder(), w = world({ start: ist(day, '12:00') }), web = site({ dir, feeds: [], tell: async (x) => { w.said.push(x); }, page: 'https://page', now: () => w.t, log: () => {} });
  const r = rig(dir, w, { web: web.approved }), A = 'flow-20261101-aaaaaa', B = 'flow-20261102-bbbbbb', C = 'flow-20261103-cccccc';
  await give(dir, [item('r1', day, '19:00')]);
  const got = await offering(dir, [old(A), old(B), old(C)]);
  assert.deepEqual([got.asked, got.waiting], [[A, B, C], 3]);
  await web.adopt();
  await web.adopt();
  assert.deepEqual(w.said, ['3 finished reels are waiting for your yes: https://page']);
  assert.equal(web.book.items[A].title, `Title ${A}`);
  await r.until(ist(next, '20:00'));
  assert.deepEqual(w.posts.map((p) => p.caption), ['Caption of r1'], 'not without a yes');
  web.approve(B, { caption: 'B it is', ai: true });
  w.t += 1000;
  web.approve(A, { caption: 'A it is', ai: true });
  web.skip(C);
  assert.deepEqual((await offering(dir, [old(A), old(B), old(C)])).asked, [], 'decided ones aren’t sent again');
  // The website being read has nothing to do with these.
  await web.look();
  await r.until(ist('2027-01-03', '12:00'));
  assert.deepEqual(w.posts.slice(1).map((p) => [p.caption, p.at]), [['B it is', ist('2026-12-31', '19:00')], ['A it is', ist('2027-01-01', '19:00')]]);
  assert.deepEqual([A, B].map((id) => readState(dir).items[id].is), ['posted', 'posted']);
  await offering(dir, [old(A, 'made again'), old(B)]);
  await web.adopt();
  await r.until(ist('2027-01-05', '12:00'));
  assert.equal(w.posts.length, 3, 'posted is posted, even if it’s made again');
});

test('a reel made again needs a new yes; one turned down on the laptop goes; Charcha’s own day counts first', async () => {
  const dir = folder(), w = world({ start: ist(day, '12:00') }), web = site({ dir, feeds: [], tell: async () => {}, page: 'p', now: () => w.t, log: () => {} }), r = rig(dir, w, { web: web.approved });
  const A = 'flow-20261101-aaaaaa', B = 'flow-20261102-bbbbbb', C = '2026-12-01-reel-1';
  await offering(dir, [old(A), old(B), old(C)]);
  await web.adopt();
  for (const id of [A, B, C]) web.approve(id, { caption: `Yes to ${id}`, ai: true });
  await offering(dir, [old(A, 'another cut'), old(C)], [B]);
  await web.adopt();
  assert.equal(web.book.items[A].is, 'new');
  assert.equal(fs.readFileSync(web.file(A), 'utf8'), 'another cut');
  assert.ok(!web.book.items[B]);
  await give(dir, [item(C, next, '19:00')]);
  assert.deepEqual(r.p.list().items.map((x) => [x.id, x.date, x.caption]), [[C, next, `Caption of ${C}`]], 'listed once, on the day it was given');
  assert.equal(fs.readdirSync(path.join(dir, 'web')).length, 2, 'older versions are cleared away');
});

test('an offer that isn’t right changes nothing', async () => {
  const dir = folder(), A = 'flow-20261101-aaaaaa', x = old(A), send = (o) => offered(dir, Readable.from([Buffer.from(`${JSON.stringify({ offers: [{ id: A, ver: x.ver, title: 't', caption: 'c', ai: true }], over: [], sending: { id: A, ver: x.ver, files: [{ name: 'reel.mp4', size: 4, sha: sha('film') }] }, ...o })}\nfilm`)]), { room: () => 1e12 });
  await assert.rejects(send({ offers: [{ id: '../x', ver: x.ver, title: '', caption: '' }] }), /can’t be read/);
  await assert.rejects(send({ offers: [{ id: 'web-0123456789ab', ver: x.ver, title: '', caption: '' }] }), /can’t be read/);
  await assert.rejects(send({ sending: { id: A, ver: x.ver, files: [{ name: '../reel.mp4', size: 4, sha: sha('film') }] } }), /can’t be read/);
  await assert.rejects(send({ sending: { id: A, ver: x.ver, files: [{ name: 'reel.mp4', size: 4, sha: sha('other') }] } }), /damaged/);
  await assert.rejects(offering(dir, [x], [], { room: () => 1e9 }), /nearly full/);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'web')), []);
  const many = Array.from({ length: 40 }, (_, i) => old(`flow-20261101-${String(i).padStart(6, '0')}`));
  assert.equal((await offering(dir, many)).waiting, 30, 'thirty at a time');
});

test('which reels Charcha offers: finished ones, not turned down, not posted, not a test', async () => {
  const dir = folder();
  Object.assign(process.env, { FLOW_DATA_DIR: path.join(dir, 'flow'), FLOW_OUT_DIR: path.join(dir, 'out') });
  const { flowReels, posted } = await import('../lib/finished.mjs'), passed = { passed: true };
  const job = (n, over, film = true) => { const id = `flow-2026110${n}-abcde${n}`; fs.mkdirSync(path.join(dir, 'flow/jobs'), { recursive: true }); fs.writeFileSync(path.join(dir, 'flow/jobs', `${id}.json`), JSON.stringify({ id, kind: 'faceless', createdAt: `2026-11-0${n}`, script: { title: `T${n}`, caption: `C${n}` }, technicalQc: passed, ...over })); if (film) { fs.mkdirSync(path.join(dir, 'out', id), { recursive: true }); fs.writeFileSync(path.join(dir, 'out', id, 'reel.mp4'), `film ${n}`); } return id; };
  const a = job(1, { status: 'final_approved' }), b = job(2, { status: 'awaiting_human_review' }), c = job(3, { status: 'rejected' }), e = job(4, { status: 'posted', instagram: { id: '1' } });
  job(5, { status: 'awaiting_human_review', technicalQc: { passed: false } }); job(6, { status: 'final_approved', previewOnly: true }); job(7, { status: 'final_approved' }, false); job(8, { status: 'rendering' });
  const g = job(9, { status: 'final_approved', humanRating: { decision: 'revise' } }), now = flowReels();
  assert.deepEqual(now.reels.map((x) => [x.id, x.title, x.caption, x.ai]), [[a, 'T1', 'C1', true], [b, 'T2', 'C2', true]]);
  assert.deepEqual(now.over.sort(), [c, e, g].sort());
  posted(b, { at: 'x', post: '9', permalink: 'https://i/p/9' });
  assert.deepEqual(flowReels().reels.map((x) => x.id), [a]);
});

test('Charcha’s own finished reels are offered too, approved or not; one approved for a day to come goes out on that day', async () => {
  const dir = folder(), { planReels } = await import('../lib/finished.mjs');
  const it = (id, date, status, over = {}) => { const x = { id, kind: 'reel', date, status, made: { files: ['reel.mp4', 'cover.jpg'] }, ...over }; if (over.film !== false) { fs.mkdirSync(path.join(dir, id), { recursive: true }); for (const f of ['reel.mp4', 'cover.jpg']) fs.writeFileSync(path.join(dir, id, f), id); } return x; };
  const items = [it('idea-old', '2026-11-02', 'idea'), it('idea-next', '2027-01-09', 'idea'), it('yes-old', '2026-11-01', 'approved'), it('yes-next', '2027-01-08', 'approved'), it('out', '2026-11-03', 'posted'), it('no', '2026-11-04', 'skipped'),
    it('post', '2026-11-05', 'idea', { kind: 'post' }), it('unmade', '2026-11-06', 'idea', { made: null }), it('lost', '2026-11-07', 'idea', { film: false }), it('held', '2026-11-08', 'idea'), it('gone', '2026-11-09', 'idea'), it('stale', '2026-10-01', 'idea')];
  const r = planReels(items, { coming: (x) => x.date >= day, dirOf: (x) => path.join(dir, x.id), look: (x) => { if (x.id === 'gone') throw new Error('no such piece'); return { spec: { texts: { title: `T ${x.id}` }, caption: `C ${x.id}`, ai: false }, fresh: x.id !== 'stale', held: x.id === 'held' }; } });
  assert.deepEqual(r.reels.map((x) => [x.id, x.ai]), [['yes-old', false], ['idea-next', false], ['idea-old', false], ['stale', true]]);
  assert.deepEqual([r.reels[0].title, r.reels[0].caption, r.reels[0].names], ['T yes-old', 'C yes-old', ['reel.mp4', 'cover.jpg']]);
  assert.deepEqual(r.over, ['out', 'no']);
});

test('Coverr’s credit is not a web address', () => {
  const ctx = { orders: 'closed', website: '', prices: null };
  assert.deepEqual(stops(check('Petals.\n\nVideos by Coverr (coverr.co)', 'caption', ctx)), []);
  assert.ok(stops(check('Videos by Coverr (coverr.co). winniee.com', 'caption', ctx)).length);
});
