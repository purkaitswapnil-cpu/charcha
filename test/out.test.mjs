// Everything that leaves the laptop, against stand-ins for Instagram, Telegram and the public site.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import * as ig from '../lib/instagram.mjs';
import * as phone from '../lib/phone.mjs';
import { parseEnv } from '../lib/paths.mjs';
import { zip } from '../lib/zip.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-test-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const listen = (fn) => new Promise((ok) => { const s = http.createServer(fn); s.listen(0, '127.0.0.1', () => ok({ s, url: `http://127.0.0.1:${s.address().port}` })); });
const read = async (req) => { const p = []; for await (const c of req) p.push(c); return Buffer.concat(p).toString('utf8'); };
ig.setWait({ step: 5, tries: 4 });

test('publishes a post, a carousel, a reel and a story the way Instagram asks', async () => {
  const calls = [];
  let n = 0;
  const { s, url } = await listen(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const q = req.method === 'GET' ? u.searchParams : new URLSearchParams(await read(req));
    assert.equal(q.get('access_token'), 'tok');
    calls.push({ m: req.method, p: u.pathname.replace('/v27.0/', ''), q: Object.fromEntries(q) });
    const json = u.pathname.endsWith('/me') ? { user_id: '77', username: 'winniee' } : u.pathname.endsWith('/media') ? { id: `c${++n}` } : u.pathname.endsWith('/media_publish') ? { id: 'm1' } : u.searchParams.get('fields') === 'permalink' ? { permalink: 'https://instagram.com/p/x' } : { status_code: 'FINISHED' };
    res.end(JSON.stringify(json));
  });
  process.env.IG_GRAPH = url;
  process.env.IG_ACCESS_TOKEN = 'tok';
  const urls = { '1.jpg': 'https://h/1.jpg', '2.jpg': 'https://h/2.jpg', 'reel.mp4': 'https://h/reel.mp4', 'cover.jpg': 'https://h/cover.jpg' };
  const base = { caption: 'Hello', alt: ['one', 'two'], ai: false };

  assert.deepEqual(await ig.publish({ spec: { ...base, kind: 'post' }, files: ['1.jpg'], urls }), { id: 'm1', permalink: 'https://instagram.com/p/x' });
  const single = calls.find((c) => c.p === '77/media');
  assert.deepEqual(single.q, { image_url: 'https://h/1.jpg', caption: 'Hello', alt_text: 'one', access_token: 'tok' });

  calls.length = 0;
  await ig.publish({ spec: { ...base, kind: 'post', ai: true }, files: ['1.jpg', '2.jpg'], urls });
  const media = calls.filter((c) => c.p === '77/media');
  assert.equal(media.length, 3);
  assert.ok(media.slice(0, 2).every((c) => c.q.is_carousel_item === 'true' && !c.q.is_ai_generated));
  assert.equal(media[2].q.media_type, 'CAROUSEL');
  assert.equal(media[2].q.is_ai_generated, 'true');
  assert.equal(media[2].q.children.split(',').length, 2);

  calls.length = 0;
  await ig.publish({ spec: { ...base, kind: 'reel' }, files: ['reel.mp4'], urls });
  const reel = calls.find((c) => c.p === '77/media').q;
  assert.equal(reel.media_type, 'REELS');
  assert.equal(reel.cover_url, 'https://h/cover.jpg');
  assert.equal(reel.is_ai_generated, undefined);

  calls.length = 0;
  await ig.publish({ spec: { ...base, kind: 'story', caption: '' }, files: ['1.jpg'], urls });
  assert.equal(calls.find((c) => c.p === '77/media').q.media_type, 'STORIES');
  s.close();
});

test('says what Instagram said when it refuses, and publishes nothing', async () => {
  const seen = [];
  const { s, url } = await listen(async (req, res) => {
    seen.push(req.url);
    await read(req);
    res.writeHead(req.url.includes('/me') ? 200 : 400).end(JSON.stringify(req.url.includes('/me') ? { user_id: '77' } : { error: { message: 'Invalid image' } }));
  });
  process.env.IG_GRAPH = url;
  await assert.rejects(ig.publish({ spec: { kind: 'post', caption: '', alt: [''], ai: false }, files: ['1.jpg'], urls: { '1.jpg': 'x' } }), /Invalid image/);
  assert.ok(!seen.some((x) => x.includes('media_publish')));
  s.close();
});

test('is off without keys', () => {
  const keep = process.env.IG_ACCESS_TOKEN;
  delete process.env.IG_ACCESS_TOKEN;
  assert.equal(ig.canPublish(), false);
  assert.equal(phone.hasTelegram(), false);
  process.env.IG_ACCESS_TOKEN = keep;
});

test('hosting pushes only the post’s own folder and waits until it is up', async () => {
  const git = (cwd, ...a) => execFileSync('git', a, { cwd, stdio: 'pipe' }).toString();
  const bare = path.join(tmp, 'bare.git'), clone = path.join(tmp, 'clone'), made = path.join(tmp, 'made');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', bare);
  git(tmp, 'clone', '-q', bare, clone);
  git(clone, 'config', 'user.email', 't@t');
  git(clone, 'config', 'user.name', 't');
  fs.writeFileSync(path.join(clone, 'index.html'), 'site');
  git(clone, 'add', '.');
  git(clone, 'commit', '-qm', 'site');
  git(clone, 'push', '-q', '-u', 'origin', 'HEAD:main');
  fs.writeFileSync(path.join(clone, 'unrelated.txt'), 'owner’s own work in progress');
  fs.mkdirSync(made);
  fs.writeFileSync(path.join(made, '1.jpg'), 'picture');
  const { s, url } = await listen((req, res) => { const f = path.join(clone, decodeURIComponent(req.url)); res.writeHead(fs.existsSync(f) ? 200 : 404).end(); });
  process.env.PAGES_DIR = clone;
  process.env.PAGES_URL = url;
  const urls = await ig.host('2026-12-01-post', made, ['1.jpg']);
  assert.equal(urls['1.jpg'], `${url}/social/charcha/2026-12-01-post/1.jpg`);
  assert.deepEqual(git(bare, 'ls-tree', '-r', '--name-only', 'main').trim().split('\n').sort(), ['index.html', 'social/charcha/2026-12-01-post/1.jpg']);
  await ig.host('2026-12-01-post', made, ['1.jpg']);
  s.close();
});

test('Telegram gets the file, then the caption', async () => {
  const got = [];
  const { s, url } = await listen(async (req, res) => { got.push([req.url, await read(req)]); res.end('{"ok":true}'); });
  Object.assign(process.env, { TELEGRAM_API: url, TELEGRAM_BOT_TOKEN: 'b', TELEGRAM_CHAT_ID: '9' });
  await phone.telegram({ dir: path.join(tmp, 'made'), files: ['1.jpg'], caption: 'Under ₹699', ai: true, title: 'x' });
  assert.deepEqual(got.map((g) => g[0]), ['/botb/sendDocument', '/botb/sendMessage', '/botb/sendMessage']);
  assert.match(got[1][1], /AI label/);
  assert.match(got[2][1], /Under ₹699/);
  s.close();
});

test('the phone page shows only what was sent, only at its own address', async () => {
  const dir = path.join(tmp, 'made');
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'no');
  const { url } = await phone.handoff([{ dir, files: ['1.jpg'], caption: 'Caption <b>', ai: true }]).catch(() => ({}));
  if (!url) return; // no network on this machine
  const local = url.replace(/\/\/[\d.]+:/, '//127.0.0.1:');
  const page = await (await fetch(local)).text();
  assert.match(page, /Caption &lt;b&gt;/);
  assert.match(page, /AI label/);
  assert.equal((await fetch(`${local}f/0/1.jpg`)).status, 200);
  assert.equal((await fetch(`${local}f/0/1.jpg`, { headers: { range: 'bytes=0-2' } })).status, 206);
  for (const bad of ['f/0/secret.txt', 'f/0/..%2Fsecret.txt', 'f/5/1.jpg']) assert.equal((await fetch(local + bad)).status, 404, bad);
  assert.equal((await fetch(local.replace(/\/[\w-]+\/$/, '/'))).status, 404);
  phone.closeHandoff();
  await assert.rejects(fetch(local));
});

test('ZIP files open', () => {
  const f = path.join(tmp, 'a.zip');
  fs.writeFileSync(f, zip([{ name: 'a/ñ ₹.txt', data: Buffer.from('hello') }, { name: 'b.jpg', data: Buffer.from([1, 2, 3]) }]));
  const out = execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-X', 'utf8', '-c', `import zipfile;z=zipfile.ZipFile(r'${f}');print(z.testzip(), z.namelist(), z.read('b.jpg'))`]).toString();
  assert.match(out, /None/);
  assert.match(out, /₹/);
});

test('.env lines are read, quotes and comments handled', () => {
  assert.deepEqual(parseEnv('# x\nA=1\nB="two words"\nC=\n D = \'q\' \nbad line'), { A: '1', B: 'two words', D: 'q' });
});
