// The phone page: say yes or no to reels from the website and finished ones from the laptop, see what goes out when, pause everything. Behind the owner's
// password (lib/online.mjs, set once through a link). The web server in front of it brings HTTPS.
import fs from 'node:fs';
import http from 'node:http';
import { dayMonth, today, addDays, weekdayName } from '../../web/shared/dates.js';
import { gate } from '../online.mjs';
import { clock, dueAt } from './core.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const CSS = `*{box-sizing:border-box}body{margin:0;background:#f4f0e6;color:#302d28;font:17px/1.45 system-ui,sans-serif}main{width:min(560px,100%);margin:0 auto;padding:22px 16px 70px;display:grid;grid-template-columns:minmax(0,1fr);gap:16px}h1{font:600 30px Georgia,serif;margin:0}h2{font:600 21px Georgia,serif;margin:16px 0 0}.top{display:flex;align-items:center;justify-content:space-between;gap:12px}.card{background:#fffdf8;border-radius:16px;padding:14px;display:grid;grid-template-columns:minmax(0,1fr);gap:12px}video{width:min(100%,280px);margin:0 auto;border-radius:12px;background:#e3e1d3;display:block;aspect-ratio:9/16;object-fit:contain}textarea{width:100%;font:inherit;border:1px solid #d6cfbd;border-radius:12px;padding:12px;background:#fff;color:inherit;min-height:330px;resize:vertical}label{display:flex;gap:10px;align-items:center;min-height:44px}label input{width:22px;height:22px;accent-color:#173d35}button{font:600 17px system-ui;min-height:48px;padding:0 20px;border-radius:12px;border:0;background:#173d35;color:#f4f0e6}button.q{background:#e6dfcd;color:#302d28}.row{display:flex;gap:10px}.row button{flex:1}.line{display:flex;gap:12px;align-items:center;justify-content:space-between}.line>div{min-width:0}.soft{color:#6b655a;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bad{color:#a33;white-space:normal}.note{background:#173d35;color:#f4f0e6;border-radius:12px;padding:12px 14px}.note.bad{background:#f6dfda;color:#7d2318}a{color:#173d35}form{margin:0;display:contents}:focus-visible{outline:3px solid #b08d4a;outline-offset:2px}`;

/** Finished reels shown at a time: videos are heavy on a phone. */
const FEW = 5;
const SAID = { approved: 'Approved.', skipped: 'Skipped.', back: 'Taken off the list.', again: 'It gets another try.', paused: 'Paused. Nothing goes out.', on: 'On again.' };

export function page({ poster, site, port, host, pause, account }) {
  const day = (t) => { const d = today(new Date(t)), n = today(); return d === n ? 'Today' : d === addDays(n, 1) ? 'Tomorrow' : `${weekdayName(d)} ${dayMonth(d)}`; };
  const first = (s) => String(s ?? '').split('\n').find(Boolean) ?? '';
  const form = (action, id, label, cls = 'q') => `<form method="post" action="/${action}"><input type="hidden" name="id" value="${esc(id)}"><button class="${cls}">${label}</button></form>`;

  function show(said, bad, kept) {
    const { items } = poster.list(), states = poster.state.items, paused = poster.paused();
    const open = Object.entries(site.book.items).filter(([, x]) => x.is === 'new');
    const fresh = open.filter(([, x]) => !x.ver).sort(([, a], [, b]) => b.found.localeCompare(a.found)), mine = open.filter(([, x]) => x.ver);
    const gone = Object.values(states).filter((s) => s.is === 'posted').sort((a, b) => b.at.localeCompare(a.at)).slice(0, 7);
    const coming = items.filter((it) => states[it.id]?.is !== 'posted');
    const card = ([id, x]) => { const k = kept?.id === id ? kept : null, wrong = site.wrong(x.caption); return `<form method="post" action="/approve"><div class="card">${x.title ? `<b>${esc(x.title)}</b>` : ''}<video src="/v/${id}.mp4#t=0.1" controls playsinline preload="metadata"></video><input type="hidden" name="id" value="${id}"><textarea name="caption" aria-label="Caption">${esc(k ? k.caption : x.caption)}</textarea>${wrong && !k ? `<div class="bad">Change this first: ${esc(wrong)}</div>` : ''}<label><input type="checkbox" name="ai" value="1"${(k ? k.ai : x.ai) ? ' checked' : ''}>Made with AI (Instagram shows a label)</label>${x.customer ? '<div>A customer’s video. Only post it if they agreed to Instagram too.</div>' : ''}<div class="row"><button>Approve</button><button class="q" formaction="/skip">Skip</button></div></div></form>`; };
    return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Winniee posts</title><style>${CSS}</style><main>
<div class="top"><h1>Winniee posts</h1>${form(paused ? 'on' : 'pause', '', paused ? 'Turn on' : 'Pause', paused ? '' : 'q')}</div>
${account() ? `<div class="soft">Posts to @${esc(account())}</div>` : ''}
${paused ? '<div class="note bad">Paused. Nothing goes out.</div>' : ''}${said ? `<div class="note" role="status">${esc(said)}</div>` : ''}${bad ? `<div class="note bad" role="alert">${esc(bad)}</div>` : ''}
${fresh.length ? `<h2>New on the website</h2>${fresh.map(card).join('')}` : ''}
${mine.length ? `<h2>Your finished reels</h2>${mine.slice(0, FEW).map(card).join('')}${mine.length > FEW ? `<div class="soft">${mine.length - FEW} more after these.</div>` : ''}` : ''}
<h2>Going out</h2><div class="card">${coming.length ? coming.map((it) => { const st = states[it.id], off = ['failed', 'missed'].includes(st?.is); return `<div class="line"><div><b>${day(dueAt(it))}, ${clock(it.time)}</b> · ${it.kind === 'reel' ? 'Reel' : 'Post'}<div class="soft">${esc(first(it.caption))}</div>${st?.error ? `<div class="soft bad">${esc(st.error)}</div>` : ''}</div>${off ? form('again', it.id, 'Try again', '') : it.web ? form('back', it.id, 'Take off') : ''}</div>`; }).join('') : '<div>Nothing approved yet.</div>'}</div>
${gone.length ? `<h2>Posted</h2><div class="card">${gone.map((s) => `<div class="line"><div><b>${day(Date.parse(s.at))}</b> · ${s.kind === 'reel' ? 'Reel' : 'Post'}</div>${s.permalink ? `<a href="${esc(s.permalink)}" rel="noreferrer">Open</a>` : ''}</div>`).join('')}</div>` : ''}</main>`;
  }
  const send = (res, html, code = 200) => res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; media-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" }).end(html);

  function video(id, req, res) {
    const f = site.file(id), size = f && fs.statSync(f, { throwIfNoEntry: false })?.size;
    if (!size) return void res.writeHead(404).end();
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? ''), from = m ? Number(m[1]) : 0, to = Math.min(size - 1, m?.[2] ? Number(m[2]) : size - 1);
    if (from > to) return void res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
    res.writeHead(m ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600', 'content-length': to - from + 1, ...(m ? { 'content-range': `bytes ${from}-${to}/${size}` } : {}) });
    fs.createReadStream(f, { start: from, end: to }).on('error', () => res.destroy()).pipe(res);
  }
  const act = {
    approve: (f) => site.approve(f.id, { caption: f.caption, ai: f.ai === '1' }),
    skip: (f) => site.skip(f.id),
    back: (f) => { if (['asked', 'posted'].includes(poster.state.items[f.id]?.is)) throw new Error('Too late: it’s going out'); site.back(f.id); },
    again: (f) => { if (['failed', 'missed'].includes(poster.state.items[f.id]?.is)) poster.retry(f.id); },
    pause: () => pause(true),
    on: () => pause(false),
  };
  const DONE = { approve: 'approved', skip: 'skipped', back: 'back', again: 'again', pause: 'paused', on: 'on' };

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `https://${host}`);
      if (req.headers.host !== host) return void res.writeHead(403).end();
      // Only this page's own forms may change anything.
      if (req.method === 'POST' && req.headers.origin && req.headers.origin !== `https://${host}`) return void res.writeHead(403).end();
      if (await gate(req, res, url)) return;
      const v = /^\/v\/([a-z0-9-]{1,80})\.mp4$/i.exec(url.pathname);
      if (req.method === 'GET' && v) return video(v[1], req, res);
      if (req.method === 'GET' && url.pathname === '/') return send(res, show(SAID[url.searchParams.get('s')]));
      const what = url.pathname.slice(1);
      if (req.method !== 'POST' || !Object.hasOwn(act, what)) return void res.writeHead(404).end();
      let body = '';
      for await (const c of req.setEncoding('utf8')) if ((body += c).length > 40000) throw new Error('Too long');
      const f = Object.fromEntries(new URLSearchParams(body));
      try { act[what](f); } catch (e) { return send(res, show(null, e.message, { ...f, ai: f.ai === '1' }), 400); }
      res.writeHead(303, { location: `/?s=${DONE[what]}` }).end();
    } catch (e) {
      console.error('[page]', e.message);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  return new Promise((ok, no) => server.once('error', no).listen(port, '127.0.0.1', () => ok(server)));
}
