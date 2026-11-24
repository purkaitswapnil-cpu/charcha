// Google Drive, against a stand-in for Google: signing in, keeping files, not keeping them twice, and being told no.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-drive-'));
process.env.CHARCHA_DATA = tmp;
const G = { files: new Map(), n: 0, log: [], grant: true, full: false };
const server = http.createServer(async (req, res) => {
  const parts = [];
  for await (const c of req) parts.push(c);
  const body = Buffer.concat(parts), url = new URL(req.url, 'http://x'), say = (code, o, h = {}) => res.writeHead(code, { 'content-type': 'application/json', ...h }).end(JSON.stringify(o));
  G.log.push(`${req.method} ${url.pathname}`);
  if (url.pathname === '/token') {
    const q = new URLSearchParams(body.toString());
    if (q.get('grant_type') === 'authorization_code') return q.get('code') === 'good' && q.get('code_verifier')?.length > 40 ? say(200, { access_token: 'A1', refresh_token: 'R1', expires_in: 3600 }) : say(400, { error: 'invalid_grant' });
    return G.grant ? say(200, { access_token: 'A2', expires_in: 3600 }) : say(400, { error: 'invalid_grant' });
  }
  if (!/^Bearer A/.test(req.headers.authorization ?? '') && !url.pathname.startsWith('/put/')) return say(401, { error: { message: 'no' } });
  if (url.pathname === '/drive/v3/files' && req.method === 'POST') { const id = `F${++G.n}`; G.files.set(id, { ...JSON.parse(body), id }); return say(200, { id }); }
  const one = url.pathname.match(/^\/drive\/v3\/files\/(\w+)$/);
  if (one) return G.files.has(one[1]) ? say(200, { id: one[1], trashed: Boolean(G.files.get(one[1]).trashed) }) : say(404, { error: { message: 'File not found' } });
  const up = url.pathname.match(/^\/upload\/drive\/v3\/files(?:\/(\w+))?$/);
  if (up) {
    if (G.full) return say(403, { error: { message: 'storageQuotaExceeded' } });
    if (up[1] && !G.files.has(up[1])) return say(404, {});
    const id = up[1] ?? `F${++G.n}`;
    G.files.set(id, { ...(G.files.get(id) ?? {}), ...JSON.parse(body), id });
    return say(200, {}, { location: `http://127.0.0.1:${server.address().port}/put/${id}` });
  }
  const put = url.pathname.match(/^\/put\/(\w+)$/);
  if (put) { G.files.get(put[1]).bytes = body; return say(200, { id: put[1] }); }
  say(404, {});
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
Object.assign(process.env, { GOOGLE_ACCOUNTS: base, GOOGLE_OAUTH: base, GOOGLE_API: base });
for (const k of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'DRIVE_DIR']) process.env[k] = '';
const drive = await import('../lib/drive.mjs');
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
const it = { id: 'a-1', date: '2026-12-03', time: '19:30', kind: 'reel', name: 'Guess the price', style: 'Glitch', stamp: 's1' };
const file = (n, b) => { const f = path.join(tmp, n); fs.writeFileSync(f, b); return f; };
const reel = file('reel.mp4', 'REEL'), cap = file('caption.txt', 'hello');

test('is off without keys', () => {
  assert.equal(drive.connected(), false);
  assert.throws(() => drive.signIn(), /\.env/);
});

test('signs in with the smallest right there is, and only the answer it asked for', async () => {
  Object.assign(process.env, { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' });
  const u = new URL(drive.signIn());
  assert.equal(u.searchParams.get('scope'), 'https://www.googleapis.com/auth/drive.file');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  await assert.rejects(drive.finish({ code: 'good', state: 'other' }), /out of date/);
  const u2 = new URL(drive.signIn());
  await assert.rejects(drive.finish({ error: 'access_denied' }), /Not allowed/);
  await drive.finish({ code: 'good', state: u2.searchParams.get('state') });
  assert.equal(drive.connected(), true);
  assert.ok(!JSON.stringify(drive.status()).includes('R1'));
});

test('keeps an item’s files in its own folder, once', async () => {
  assert.deepEqual(drive.placeOf(it), ['Charcha', '2026-12', '2026-12-03 19.30 reel – Guess the price – Glitch']);
  assert.equal(await drive.keep(it, [reel, cap]), true);
  const all = [...G.files.values()], names = all.map((f) => f.name);
  assert.deepEqual(names, ['Charcha', '2026-12', '2026-12-03 19.30 reel – Guess the price – Glitch', 'reel.mp4', 'caption.txt']);
  assert.deepEqual(all[3].parents, [all[2].id]);
  assert.equal(all[3].bytes.toString(), 'REEL');
  const n = G.log.length;
  assert.equal(await drive.keep(it, [reel, cap]), false);
  assert.equal(G.log.length, n);
  assert.match(drive.status().link, /F1$/);
});

test('a remade item replaces what was there; another shares the folders', async () => {
  file('reel.mp4', 'REEL2');
  await drive.keep({ ...it, stamp: 's2' }, [reel, cap]);
  assert.equal([...G.files.values()].filter((f) => f.name === 'reel.mp4').length, 1);
  assert.equal([...G.files.values()].find((f) => f.name === 'reel.mp4').bytes.toString(), 'REEL2');
  await drive.keep({ ...it, id: 'a-2', time: '10:00' }, [cap]);
  assert.equal([...G.files.values()].filter((f) => f.name === 'Charcha' || f.name === '2026-12').length, 2);
});

test('a folder the owner deleted is made again', async () => {
  for (const f of G.files.values()) if (f.name === 'Charcha') f.trashed = true;
  await drive.keep({ ...it, id: 'a-3', date: '2027-01-01' }, [cap]);
  assert.equal([...G.files.values()].filter((f) => f.name === 'Charcha').length, 2);
});

test('says so when Drive is full or the owner took the right away', async () => {
  G.full = true;
  await assert.rejects(drive.keep({ ...it, id: 'a-4' }, [cap]), /full/);
  G.full = false;
  assert.equal(await drive.keep({ ...it, id: 'a-4' }, [cap]), true);
  drive.disconnect();
  assert.equal(drive.connected(), false);
  await assert.rejects(drive.keep({ ...it, id: 'a-5' }, [cap]), /isn’t connected/);
});

test('or copies into a folder that Google Drive already syncs', async () => {
  const dir = path.join(tmp, 'My Drive');
  fs.mkdirSync(dir);
  process.env.DRIVE_DIR = dir;
  assert.equal(drive.connected(), true);
  assert.equal(await drive.keep({ ...it, id: 'b-1', name: 'A/B: which?' }, [reel, cap]), true);
  assert.ok(fs.existsSync(path.join(dir, 'Charcha', '2026-12', '2026-12-03 19.30 reel – A B which – Glitch', 'reel.mp4')));
  process.env.DRIVE_DIR = '';
});
