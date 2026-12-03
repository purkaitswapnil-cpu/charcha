// The online copy (CHARCHA_ONLINE=1): shows what is made, behind a password the owner sets, or open to anyone (CHARCHA_PUBLIC=1).
// Nothing is made or changed there either way.
// The password is set once through /setup?code=…, with the code the deploy script leaves in data/setup-code.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './paths.mjs';

export const ON = process.env.CHARCHA_ONLINE === '1';
/** Open to anyone with the link (CHARCHA_PUBLIC=1): no password, and no sign-in or setup pages at all. Still look-only. */
export const PUBLIC = ON && process.env.CHARCHA_PUBLIC === '1';
export const HOST = process.env.CHARCHA_HOST ?? '';
const KEEP = path.join(DATA, 'online.json'), CODE = path.join(DATA, 'setup-code');
const DAYS = 60, COOKIE = 'charcha';
const read = () => { try { return JSON.parse(fs.readFileSync(KEEP, 'utf8')); } catch { return null; } };
const hashOf = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const sign = (secret, exp) => crypto.createHmac('sha256', secret).update(String(exp)).digest('hex');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Is this request signed in? */
export function signedIn(req) {
  const k = read();
  if (!k) return false;
  const c = (req.headers.cookie ?? '').split(/;\s*/).find((x) => x.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? '';
  const [exp, mac] = c.split('.');
  return Boolean(exp && mac && Number(exp) > Date.now() && same(mac, sign(k.secret, exp)));
}
const cookie = (k) => { const exp = Date.now() + DAYS * 864e5; return `${COOKIE}=${exp}.${sign(k.secret, exp)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DAYS * 86400}`; };

// Wrong passwords: a few, then a wait.
const misses = new Map();
const who = (req) => String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
const blocked = (ip) => { const m = misses.get(ip); return m && m.n >= 8 && Date.now() - m.at < 15 * 60e3; };
const miss = (ip) => { const m = misses.get(ip); misses.set(ip, { n: m && Date.now() - m.at < 15 * 60e3 ? m.n + 1 : 1, at: Date.now() }); };

async function form(req) {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 4096) throw new Error('Too long'); }
  return Object.fromEntries(new URLSearchParams(s));
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const page = (res, body, code = 200) => res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' }).end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Charcha</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f0e6;color:#302d28;font:17px system-ui,sans-serif}form{display:grid;gap:12px;width:min(320px,86vw)}h1{font:600 26px Georgia,serif;margin:0 0 6px}input,button{font:inherit;height:46px;border-radius:12px;border:1px solid #d6cfbd;padding:0 14px;background:#fffdf8}button{background:#173d35;color:#f4f0e6;border:0;font-weight:600}p{margin:0;color:#a33}</style>${body}`);
const login = (res, say = '') => page(res, `<form method="post" action="/login"><h1>Charcha</h1><input type="password" name="p" placeholder="Password" autocomplete="current-password" autofocus required>${say ? `<p>${esc(say)}</p>` : ''}<button>Open</button></form>`, say ? 401 : 200);
const setup = (res, code, say = '') => page(res, `<form method="post" action="/setup"><h1>Charcha</h1><input type="hidden" name="code" value="${esc(code)}"><input type="password" name="p" placeholder="New password" autocomplete="new-password" minlength="8" autofocus required><input type="password" name="q" placeholder="Again" autocomplete="new-password" minlength="8" required>${say ? `<p>${esc(say)}</p>` : ''}<button>Set</button></form>`, say ? 400 : 200);
const codeOk = (code) => { try { const want = fs.readFileSync(CODE, 'utf8').trim(); return want.length >= 20 && same(String(code), want); } catch { return false; } };

/** Handles signing in. Returns true when it answered the request itself. */
export async function gate(req, res, url) {
  const p = url.pathname, ip = who(req);
  if (PUBLIC) return p === '/setup' || p === '/login' ? (res.writeHead(404).end(), true) : false;
  if (p === '/setup') {
    if (req.method === 'GET') return codeOk(url.searchParams.get('code') ?? '') ? (setup(res, url.searchParams.get('code')), true) : (page(res, '<h1>This link has been used.</h1>', 403), true);
    if (req.method !== 'POST') return void res.writeHead(405).end(), true;
    const f = await form(req).catch(() => ({}));
    if (blocked(ip) || !codeOk(f.code ?? '')) { miss(ip); return page(res, '<h1>This link has been used.</h1>', 403), true; }
    if ((f.p ?? '').length < 8) return setup(res, f.code, 'At least 8 characters'), true;
    if (f.p !== f.q) return setup(res, f.code, 'They don’t match'), true;
    const salt = crypto.randomBytes(16).toString('hex'), k = { salt, hash: hashOf(f.p, salt), secret: crypto.randomBytes(32).toString('hex') };
    fs.writeFileSync(KEEP, JSON.stringify(k), { mode: 0o600 });
    fs.rmSync(CODE, { force: true });
    return res.writeHead(303, { location: '/', 'set-cookie': cookie(k) }).end(), true;
  }
  if (p === '/login') {
    if (req.method === 'GET') return login(res), true;
    if (req.method !== 'POST') return void res.writeHead(405).end(), true;
    const f = await form(req).catch(() => ({})), k = read();
    if (blocked(ip)) return login(res, 'Too many tries. Wait 15 minutes.'), true;
    if (!k || !f.p || !same(hashOf(f.p, k.salt), k.hash)) { miss(ip); return login(res, 'Wrong password'), true; }
    misses.delete(ip);
    return res.writeHead(303, { location: '/', 'set-cookie': cookie(k) }).end(), true;
  }
  if (signedIn(req)) return false;
  if (p.startsWith('/api/')) return res.writeHead(401, { 'content-type': 'application/json' }).end('{"error":"Sign in again"}'), true;
  return res.writeHead(302, { location: '/login' }).end(), true;
}
