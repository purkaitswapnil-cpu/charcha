// Getting a finished post onto the phone: a page on the same Wi-Fi (QR code), or Telegram.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { borrow } from './paths.mjs';

const MIME = { '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let open = null;
export function closeHandoff() {
  clearTimeout(open?.timer);
  open?.server.close();
  open = null;
}

/** This laptop's addresses on a home or office network, likeliest first. */
export function addresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list ?? []) {
    if (a.family !== 'IPv4' || a.internal) continue;
    const home = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address);
    if (!home) continue;
    out.push({ address: a.address, score: (/wi-?fi|wlan|wireless/i.test(name) ? 4 : 0) + (/vpn|virtual|vethernet|docker|hyper|pangp|zscaler|anyconnect|tap|tun/i.test(name) ? -6 : 0) + (a.address.startsWith('192.168.') ? 2 : 0) });
  }
  return out.sort((a, b) => b.score - a.score).map((x) => x.address);
}

const page = (items) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Winniee</title>
<style>body{margin:0;background:#f4f0e6;color:#302d28;font:17px/1.45 system-ui;padding:16px 16px 60px}img,video{width:100%;border-radius:12px;display:block;margin:0 0 10px;background:#e3e1d3}a,button{display:block;width:100%;box-sizing:border-box;text-align:center;padding:15px;border-radius:12px;border:0;background:#173d35;color:#f4f0e6;font:600 17px system-ui;text-decoration:none;margin:0 0 22px}button{background:#d6c9a9;color:#302d28}pre{white-space:pre-wrap;font:inherit;background:#fffdf8;border-radius:12px;padding:14px;margin:0 0 12px;-webkit-user-select:all;user-select:all}b{display:block;margin:0 0 12px}</style>
${items.map((it, n) => `${it.ai ? '<b>AI label: on</b>' : ''}${it.files.map((f, i) => (f.endsWith('.mp4') ? `<video src="f/${n}/${f}" controls playsinline></video>` : `<img src="f/${n}/${f}">`) + `<a href="f/${n}/${f}?save" download="winniee-${n + 1}-${i + 1}${path.extname(f)}">Save</a>`).join('')}${it.caption ? `<pre id="c${n}">${esc(it.caption)}</pre><button onclick="var r=document.createRange();r.selectNodeContents(c${n});var s=getSelection();s.removeAllRanges();s.addRange(r);document.execCommand('copy');this.textContent='Copied'">Copy caption</button>` : ''}`).join('<hr>')}`;

/**
 * Opens a read-only page with these posts for ten minutes, behind an unguessable address.
 * items: [{ dir, files, caption, ai }]. Returns { url, qr, minutes }.
 */
export async function handoff(items, onOpen = () => {}) {
  closeHandoff();
  const key = crypto.randomBytes(9).toString('base64url');
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (!u.pathname.startsWith(`/${key}/`)) return void res.writeHead(404).end();
    const rest = u.pathname.slice(key.length + 2);
    onOpen();
    if (!rest) return void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(page(items));
    const m = rest.match(/^f\/(\d+)\/([\w.-]+)$/);
    const it = m && items[Number(m[1])];
    if (!it || !it.files.includes(m[2])) return void res.writeHead(404).end();
    const file = path.join(it.dir, m[2]);
    const size = fs.statSync(file).size;
    const head = { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'accept-ranges': 'bytes', ...(u.searchParams.has('save') ? { 'content-disposition': 'attachment' } : {}) };
    const r = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
    if (r) {
      const a = Number(r[1]), b = r[2] ? Number(r[2]) : size - 1;
      res.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 });
      fs.createReadStream(file, { start: a, end: b }).pipe(res);
    } else {
      res.writeHead(200, { ...head, 'content-length': size });
      fs.createReadStream(file).pipe(res);
    }
  });
  await new Promise((ok, no) => server.once('error', no).listen(0, '0.0.0.0', ok));
  const ip = addresses()[0];
  if (!ip) { server.close(); throw new Error('No Wi-Fi network found'); }
  const url = `http://${ip}:${server.address().port}/${key}/`;
  const QR = borrow('qrcode');
  const qr = QR ? await QR.toString(url, { type: 'svg', margin: 1, color: { dark: '#173d35', light: '#ffffff' } }) : null;
  const timer = setTimeout(closeHandoff, 600000);
  timer.unref?.();
  open = { server, timer };
  return { url, qr, minutes: 10 };
}

/* ------------------------------ Telegram ------------------------------ */

const BOT = () => process.env.TELEGRAM_BOT_TOKEN;
const CHAT = () => process.env.TELEGRAM_CHAT_ID;
export const hasTelegram = () => Boolean(BOT() && CHAT());
const API = () => process.env.TELEGRAM_API ?? 'https://api.telegram.org';

/** Sends files in full quality, then the caption as its own message to copy. */
export async function telegram({ dir, files, caption, ai, title }) {
  const call = async (method, form) => {
    const res = await fetch(`${API()}/bot${BOT()}/${method}`, { method: 'POST', body: form });
    const json = await res.json().catch(() => ({}));
    if (!json.ok) throw new Error(`Telegram: ${json.description ?? res.status}`);
  };
  for (const f of files) {
    const form = new FormData();
    form.set('chat_id', CHAT());
    form.set('document', new Blob([fs.readFileSync(path.join(dir, f))], { type: MIME[path.extname(f)] }), `${title}-${f}`);
    await call('sendDocument', form);
  }
  for (const text of [ai ? 'AI label: on' : null, caption].filter(Boolean)) {
    const form = new FormData();
    form.set('chat_id', CHAT());
    form.set('text', text);
    await call('sendMessage', form);
  }
}
