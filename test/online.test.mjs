// The online copy: nothing without the password, the password set once through the setup link, and only looking.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-online-'));
process.env.CHARCHA_DATA = tmp;
process.env.CHARCHA_ONLINE = '1';
const online = await import('../lib/online.mjs');
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (await online.gate(req, res, url)) return;
  res.writeHead(200).end('inside');
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o });
const send = (p, f, cookie = '') => go(p, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie }, body: new URLSearchParams(f).toString() });
const jar = (r) => r.headers.get('set-cookie')?.split(';')[0] ?? '';

test('nothing opens without signing in', async () => {
  assert.equal((await go('/')).status, 302);
  assert.equal((await go('/api/state')).status, 401);
  assert.equal((await go('/login')).status, 200);
  assert.equal((await send('/login', { p: 'anything at all' })).status, 401);
});

test('the setup link sets the password once; then the password opens it', async () => {
  const code = 'a'.repeat(40);
  fs.writeFileSync(path.join(tmp, 'setup-code'), code);
  assert.equal((await go('/setup?code=wrong')).status, 403);
  assert.equal((await go(`/setup?code=${code}`)).status, 200);
  assert.equal((await send('/setup', { code, p: 'short', q: 'short' })).status, 400);
  assert.equal((await send('/setup', { code, p: 'a good long one', q: 'not the same' })).status, 400);
  const set = await send('/setup', { code, p: 'a good long one', q: 'a good long one' });
  assert.equal(set.status, 303);
  assert.equal(await (await go('/', { headers: { cookie: jar(set) } })).text(), 'inside');
  assert.equal((await go(`/setup?code=${code}`)).status, 403, 'used up');
  assert.equal((await send('/login', { p: 'wrong one' })).status, 401);
  const ok = await send('/login', { p: 'a good long one' });
  assert.equal(ok.status, 303);
  assert.match(ok.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await go('/api/state', { headers: { cookie: jar(ok) } })).status, 200);
  assert.equal((await go('/', { headers: { cookie: `${jar(ok).slice(0, -3)}abc` } })).status, 302, 'a forged cookie');
});

test('too many wrong passwords, then a wait', async () => {
  for (let i = 0; i < 8; i++) await send('/login', { p: `guess ${i}` });
  const r = await send('/login', { p: 'a good long one' });
  assert.equal(r.status, 401);
  assert.match(await r.text(), /Too many tries/);
});
