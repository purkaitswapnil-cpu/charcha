// Charcha's server: this laptop only. Serves the app, keeps the plan, makes files, publishes when asked.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import { once } from 'node:events';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DATA, OUT, PORT, WEB, WINNIEE, borrow, ffmpeg, hasWinniee, soundfont } from './lib/paths.mjs';
import { load, save } from './lib/store.mjs';
import { sync } from './lib/sync.mjs';
import { DEFAULTS, fill, opening, problems } from './lib/plan.mjs';
import * as render from './lib/render.mjs';
import * as ads from './lib/ads.mjs';
import * as phone from './lib/phone.mjs';
import * as ig from './lib/instagram.mjs';
import { reply } from './lib/replies.mjs';
import { zip } from './lib/zip.mjs';
import * as real from './lib/real.mjs';
import { index, knownPrices } from './web/shared/data.js';
import { addDays, daysBetween, minutesNow, toMinutes, today } from './web/shared/dates.js';
import { build, create, format } from './web/shared/formats.js';
import { stops } from './web/shared/rules.js';

/* ------------------------------ state ------------------------------ */

const first = await sync();
if (!first.data) {
  console.error(`Charcha can’t find the Winniee site at ${WINNIEE}. Set WINNIEE_DIR in .env.`);
  process.exit(1);
}
const withReal = (data) => index({ ...data, real: real.list() });
let d = withReal(first.data);
let prices = knownPrices(d);
let items = load('plan', []);
const settings = () => {
  const s = { ...DEFAULTS, ...load('settings', {}) };
  return { ...s, perWeek: { ...DEFAULTS.perWeek, ...s.perWeek }, times: { ...DEFAULTS.times, ...s.times }, styles: { ...DEFAULTS.styles, ...s.styles } };
};
const keep = () => save('plan', items.sort((a, b) => a.date.localeCompare(b.date) || toMinutes(a.time) - toMinutes(b.time) || a.id.localeCompare(b.id)));
const find = (id) => {
  const it = items.find((x) => x.id === id);
  if (!it) throw Object.assign(new Error('Not found'), { status: 404 });
  return it;
};

/* ------------------------------ events ------------------------------ */

const listeners = new Set();
const tell = (event) => { for (const r of listeners) r.write(`data: ${JSON.stringify(event)}\n\n`); };
const busy = new Map();

const view = (it, s) => {
  const spec = build(it, d, s);
  return { ...it, name: format(it.format).name, pillar: format(it.format).pillar, title: spec.texts.title ?? spec.texts.one ?? format(it.format).name, caption: spec.caption, ownCaption: Boolean(it.caption), textKeys: spec.texts, ai: spec.ai, sticker: spec.sticker, slugs: spec.slugs, problems: problems(it, d, s, prices), dummy: real.dummy(spec, d.real), ready: render.isMade(it, d, s), making: busy.get(it.id) ?? null };
};
function state() {
  const s = settings();
  return {
    today: today(), now: minutesNow(), settings: s, items: items.map((it) => view(it, s)),
    brand: d.brand, days: d.days.filter((x) => x.date >= today()).slice(0, 4),
    on: {
      winniee: hasWinniee(), draw: Boolean(borrow('playwright')), video: Boolean(ffmpeg()), music: Boolean(soundfont()),
      instagram: ig.hasToken(), host: ig.hasHost(), publish: ig.canPublish(), telegram: phone.hasTelegram(),
    },
    synced: d.at,
  };
}

/* ------------------------------ making ------------------------------ */

async function make(id) {
  const it = find(id);
  const s = settings();
  if (render.isMade(it, d, s)) return it;
  if (busy.has(id)) return it;
  busy.set(id, 0);
  tell({ type: 'making', id, p: 0 });
  try {
    let last = 0;
    const made = await render.make(it, d, s, (p) => {
      busy.set(id, p);
      if (p - last > 0.03 || p === 1) { last = p; tell({ type: 'making', id, p }); }
    });
    it.made = { ...made, at: new Date().toISOString() };
    delete it.error;
    keep();
    return it;
  } catch (e) {
    it.error = e.message;
    keep();
    throw e;
  } finally {
    busy.delete(id);
    tell({ type: 'state' });
  }
}

/** Pictures are made for today and the next six days only: ideas stay cheap to change until then. */
async function makeWeek() {
  const s = settings();
  const to = addDays(today(), 6);
  for (const it of items.filter((x) => x.date >= today() && x.date <= to && x.status !== 'posted' && x.status !== 'skipped')) {
    if (stops(problems(it, d, s, prices)).length || render.isMade(it, d, s)) continue;
    await make(it.id).catch((e) => console.error(`[make ${it.id}]`, e.message));
  }
}

/* ------------------------------ publishing ------------------------------ */

async function publish(id) {
  const it = find(id);
  const s = settings();
  if (it.status === 'posted') throw new Error('Already posted');
  const bad = stops(problems(it, d, s, prices));
  if (bad.length) throw new Error(bad[0].say);
  if (real.dummy(build(it, d, s), d.real)) throw new Error('Placeholder pieces can’t be posted');
  if (!ig.canPublish()) throw new Error('Instagram isn’t connected');
  await make(id);
  const files = it.made.files;
  const urls = await ig.host(it.id, render.dirOf(it), files);
  const res = await ig.publish({ spec: build(it, d, s), files: files.filter((f) => f !== 'cover.jpg'), urls });
  Object.assign(it, { status: 'posted', posted: { at: new Date().toISOString(), by: 'api', ...res } });
  keep();
  tell({ type: 'state' });
  return it;
}

const LATE = 180;
/** Every minute: publish (autopilot) or send to the phone what is due. Anything over three hours late waits for the owner. */
async function tick() {
  const s = settings();
  if (s.paused || s.mode === 'plan') return;
  for (const it of items) {
    if (it.date !== today() || it.status === 'posted' || it.status === 'skipped' || it.sent || it.tried) continue;
    const late = minutesNow() - toMinutes(it.time);
    if (late < 0 || late > LATE) continue;
    // Autopilot posts ideas too; otherwise only what the owner approved.
    if (s.mode !== 'auto' && it.status !== 'approved') continue;
    if (stops(problems(it, d, s, prices)).length || real.dummy(build(it, d, s), d.real)) continue;
    try {
      if (s.mode === 'auto' && ig.canPublish()) await publish(it.id);
      else if (phone.hasTelegram()) {
        await make(it.id);
        await sendTelegram(it);
      }
    } catch (e) {
      it.tried = true;
      it.error = e.message;
      keep();
      tell({ type: 'state' });
    }
  }
}
async function sendTelegram(it) {
  const spec = build(it, d, settings());
  await phone.telegram({ dir: render.dirOf(it), files: it.made.files, caption: spec.caption, ai: spec.ai, title: it.id });
  it.sent = new Date().toISOString();
  keep();
  tell({ type: 'state' });
}

/* ------------------------------ api ------------------------------ */

const shotsDir = path.join(DATA, 'shots');
const listShots = () => (fs.existsSync(shotsDir) ? fs.readdirSync(shotsDir).filter((f) => f.endsWith('.jpg')).sort().reverse() : []);
const ctxNow = () => ({ orders: settings().orders, website: settings().website || d.brand.website, prices, d });
const EDITABLE = ['date', 'time', 'kind', 'format', 'params', 'texts', 'caption', 'status', 'music', 'v'];

const API = {
  'GET state': () => state(),
  'GET winniee': () => ({ ...first.data, ...load('winniee', first.data), real: d.real }),
  'POST sync': async () => {
    const r = await sync();
    if (r.data) { d = withReal(r.data); prices = knownPrices(d); }
    tell({ type: 'state' });
    return { fresh: r.fresh, error: r.error };
  },
  'POST settings': (b) => {
    const old = load('settings', {});
    const allowed = Object.fromEntries(Object.entries(b).filter(([k]) => k in DEFAULTS));
    if (allowed.mode === 'auto' && !ig.canPublish()) throw new Error('Connect Instagram first');
    save('settings', { ...old, ...allowed });
    tell({ type: 'state' });
    return settings();
  },
  'POST fill': (b) => {
    const from = b.from && b.from > today() ? b.from : today();
    const made = fill({ from, days: Math.min(62, Number(b.days) || 30), existing: items, d, settings: settings(), now: { date: today(), minutes: minutesNow() } });
    items.push(...made);
    keep();
    tell({ type: 'state' });
    return { added: made.length };
  },
  'POST opening': (b) => {
    const nine = opening({ from: b.from ?? today(), d, settings: settings(), existing: items }).filter((n) => !items.some((x) => x.id === n.id));
    items = items.filter((x) => !nine.some((n) => n.date === x.date && x.status === 'idea' && x.kind !== 'story' && !x.opening));
    items.push(...nine);
    keep();
    tell({ type: 'state' });
    return { added: nine.length };
  },
  'POST clear': () => {
    const before = items.length;
    items = items.filter((x) => x.date < today() || x.status !== 'idea');
    keep();
    tell({ type: 'state' });
    return { removed: before - items.length };
  },
  'POST new': (b) => {
    const f = format(b.format);
    if (!f?.kinds.includes(b.kind)) throw new Error('That format can’t be that kind of post');
    const date = b.date ?? today();
    let n = 1;
    while (items.some((x) => x.id === `${date}-${b.kind}-${n}`)) n++;
    const s = settings();
    const it = create({ id: `${date}-${b.kind}-${n}`, date, time: b.time ?? s.times[b.kind], kind: b.kind, formatId: b.format, d, settings: s, params: b.params ?? {}, pick: { date, day: d.days.find((x) => x.date >= date) } });
    items.push(it);
    keep();
    tell({ type: 'state' });
    return view(it, s);
  },
  'POST item': (b) => {
    const it = find(b.id);
    for (const k of EDITABLE) if (k in (b.patch ?? {})) it[k] = b.patch[k];
    if (it.status === 'posted' && !it.posted) it.posted = { at: new Date().toISOString(), by: 'hand' };
    if (it.status !== 'posted') delete it.posted;
    if ('status' in (b.patch ?? {}) || 'time' in (b.patch ?? {}) || 'date' in (b.patch ?? {})) { delete it.tried; delete it.error; }
    keep();
    tell({ type: 'state' });
    return view(it, settings());
  },
  'POST delete': (b) => {
    const it = find(b.id);
    items = items.filter((x) => x !== it);
    keep();
    fs.rmSync(render.dirOf(it), { recursive: true, force: true });
    tell({ type: 'state' });
    return {};
  },
  'POST make': async (b) => view(await make(b.id), settings()),
  'POST make-week': () => { makeWeek(); return {}; },
  'POST publish': async (b) => view(await publish(b.id), settings()),
  'POST phone': async (b) => {
    const list = (b.ids ?? [b.id]).map(find);
    for (const it of list) await make(it.id);
    const s = settings();
    if (b.by === 'telegram') {
      if (!phone.hasTelegram()) throw new Error('Telegram isn’t connected');
      for (const it of list) await sendTelegram(it);
      return { sent: true };
    }
    return phone.handoff(list.map((it) => { const spec = build(it, d, s); return { dir: render.dirOf(it), files: it.made.files, caption: spec.caption, ai: spec.ai }; }), () => tell({ type: 'phone' }));
  },
  'POST phone-close': () => { phone.closeHandoff(); return {}; },
  'POST reply': (b) => reply(b.text, { d, settings: settings(), channel: b.channel }),
  'POST ads': (b) => ({
    campaigns: ads.campaigns({ d, now: today(), focus: b.focus ?? {}, day: d.days.find((x) => x.date >= today() && daysBetween(today(), x.date) <= 45) }).map((c) => ({ ...c, ads: c.ads.map((a) => ({ ...a, ai: a.scene.scene === 'her', problems: ads.adProblems(a, ctxNow()) })) })),
    before: ads.beforeSpending(settings(), d), library: ads.LIBRARY,
  }),
  'POST ads-zip': async (b) => {
    const list = b.campaigns;
    const bad = list.flatMap((c) => c.ads.flatMap((a) => stops(ads.adProblems(a, ctxNow()))));
    if (bad.length) throw new Error(bad[0].say);
    const jobs = list.flatMap((c) => c.ads.flatMap((a, i) => ads.AD_SIZES.map(([n, size]) => ({ name: `${c.id}/${i + 1}-${a.key}-${n}.jpg`, spec: ads.adSpec(a, size) }))));
    const pics = await render.pictures(jobs.map((j) => j.spec));
    return { file: zip([...jobs.map((j, i) => ({ name: j.name, data: pics[i] })), { name: 'ads.csv', data: Buffer.from(ads.csv(list), 'utf8') }]), name: `winniee-ads-${today()}.zip` };
  },
  'POST shoot': async (b) => {
    if (!d.piece(b.slug)) throw new Error('Which piece?');
    const [w, h] = { feed: [1080, 1350], square: [1080, 1080], tall: [1080, 1920] }[b.shape] ?? [1080, 1350];
    const num = (x, lo, hi, def) => Math.min(hi, Math.max(lo, Number.isFinite(Number(x)) ? Number(x) : def));
    const o = { slug: b.slug, backdrop: String(b.backdrop).replace(/[^a-zA-Z]/g, ''), elevation: num(b.elevation, 12, 88, 60), azimuth: num(b.azimuth, -80, 80, 0), light: num(b.light, -180, 180, -35), zoom: num(b.zoom, 0.3, 1.2, 0.74), close: Boolean(b.close), w: b.draft ? w / 2 : w, h: b.draft ? h / 2 : h, ss: b.draft ? 1 : 1.5, draft: Boolean(b.draft) };
    const jpg = await render.photoShoot(o);
    if (b.draft) return { image: `data:image/jpeg;base64,${jpg.toString('base64')}` };
    fs.mkdirSync(shotsDir, { recursive: true });
    const name = `${b.slug}-${Date.now().toString(36)}.jpg`;
    fs.writeFileSync(path.join(shotsDir, name), jpg);
    return { name, shots: listShots() };
  },
  'POST real-delete': (b) => {
    real.remove(b.slug, b.src);
    d.real = real.list();
    tell({ type: 'state' });
    return d.real;
  },
  'GET shots': () => listShots(),
  'POST shot-delete': (b) => { fs.rmSync(path.join(shotsDir, path.basename(b.name)), { force: true }); return listShots(); },
  'POST zip': async (b) => {
    const list = items.filter((x) => b.ids.includes(x.id));
    for (const it of list) await make(it.id);
    const s = settings();
    const files = list.flatMap((it) => {
      const folder = `${it.date} ${it.time.replace(':', '.')} ${it.kind}`;
      const { caption, sticker, ai } = build(it, d, s);
      const note = [ai && 'AI label: on', sticker && `${sticker.type} sticker: ${sticker.text}`, caption].filter(Boolean).join(String.fromCharCode(10, 10));
      return [...it.made.files.map((f) => ({ name: `${folder}/${f}`, data: fs.readFileSync(path.join(render.dirOf(it), f)) })), ...(note ? [{ name: `${folder}/caption.txt`, data: Buffer.from(String.fromCharCode(0xfeff) + note, 'utf8') }] : [])];
    });
    return { file: zip(files), name: `winniee-${list[0]?.date ?? today()}.zip` };
  },
  'GET account': async () => (await ig.account().catch((e) => ({ error: e.message }))) ?? {},
};

/* ------------------------------ http ------------------------------ */

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8' };
const ROOTS = [
  ['/w/images/', path.join(WINNIEE, 'public/images')], ['/t/scripts/render/', path.join(WINNIEE, 'scripts/render')], ['/t/node_modules/three/', path.join(WINNIEE, 'node_modules/three')],
  ['/out/', OUT], ['/shots/', shotsDir], ['/real/', real.REAL], ['/', WEB],
];
function serveFile(url, req, res) {
  const p = decodeURIComponent(url.pathname);
  const [prefix, root] = ROOTS.find(([x]) => p.startsWith(x));
  const file = path.join(root, p === '/' ? 'index.html' : p.slice(prefix.length));
  if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return void res.writeHead(404).end();
  const size = fs.statSync(file).size;
  const head = { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': prefix === '/w/images/' || p.startsWith('/t/') || p.startsWith('/fonts/') ? 'max-age=3600' : 'no-cache' };
  if (url.searchParams.has('save')) head['content-disposition'] = `attachment; filename="${url.searchParams.get('save').replace(/[^\w. -]/g, '') || path.basename(file)}"`;
  const r = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
  if (r) {
    const a = Number(r[1]), b = r[2] ? Number(r[2]) : size - 1;
    res.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 });
    return void fs.createReadStream(file, { start: a, end: b }).pipe(res);
  }
  res.writeHead(200, { ...head, 'content-length': size });
  if (req.method === 'HEAD') return void res.end();
  fs.createReadStream(file).pipe(res);
}

/** A real photo or clip of a piece, sent as it is. */
async function takeReal(url, req, res) {
  const slug = url.searchParams.get('slug') ?? '', name = path.basename(url.searchParams.get('name') ?? '');
  const tmp = path.join(os.tmpdir(), `charcha-${process.pid}-${Date.now().toString(36)}${path.extname(name)}`);
  const say = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  try {
    if (!d.piece(slug)) throw new Error('Which piece?');
    let n = 0;
    const out = fs.createWriteStream(tmp);
    for await (const c of req) {
      if ((n += c.length) > 400e6) throw new Error('Too big');
      if (!out.write(c)) await once(out, 'drain');
    }
    out.end();
    await once(out, 'close');
    await real.add(slug, tmp, name);
    d.real = real.list();
    tell({ type: 'state' });
    say(200, d.real);
  } catch (e) {
    say(400, { error: e.message });
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const server = http.createServer(async (req, res) => {
  // Only this laptop's own browser: no other site may call in.
  if (!HOSTS.has(req.headers.host ?? '')) return void res.writeHead(403).end();
  const from = req.headers.origin;
  if (req.method !== 'GET' && req.method !== 'HEAD' && from && !HOSTS.has(from.replace(/^https?:\/\//, ''))) return void res.writeHead(403).end();
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (req.method === 'POST' && url.pathname.startsWith('/_frames/')) return render.takeFrame(url.pathname.slice(9), req, res);
  if (url.pathname === '/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    res.write(': hi\n\n');
    listeners.add(res);
    req.on('close', () => listeners.delete(res));
    return;
  }
  if (!url.pathname.startsWith('/api/')) return serveFile(url, req, res);
  if (req.method === 'POST' && url.pathname === '/api/real') return takeReal(url, req, res);
  const fn = API[`${req.method} ${url.pathname.slice(5)}`];
  if (!fn) return void res.writeHead(404).end();
  try {
    let body = {};
    if (req.method === 'POST') {
      const parts = [];
      let n = 0;
      for await (const c of req) {
        if ((n += c.length) > 4e6) throw new Error('Too big');
        parts.push(c);
      }
      if (n) body = JSON.parse(Buffer.concat(parts).toString('utf8'));
    }
    const out = await fn(body);
    if (out?.file instanceof Buffer) return void res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${out.name}"`, 'content-length': out.file.length }).end(out.file);
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(out ?? {}));
  } catch (e) {
    if (!e.status) console.error(`[${url.pathname}]`, e.message);
    res.writeHead(e.status ?? 400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: e.message }));
  }
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.log('Charcha is already running.');
    openBrowser();
    setTimeout(() => process.exit(0), 500);
  } else throw e;
});
function openBrowser() {
  if (!process.argv.includes('--open')) return;
  const u = `http://localhost:${PORT}`;
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', u], { windowsHide: true, stdio: 'ignore' });
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [u], { stdio: 'ignore' });
}
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Charcha: http://localhost:${PORT}${first.error ? `  (Winniee data from ${d.at.slice(0, 10)}: ${first.error})` : ''}`);
  openBrowser();
});
const timer = setInterval(() => tick().catch((e) => console.error('[tick]', e.message)), 60000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { clearInterval(timer); phone.closeHandoff(); await render.closeBrowser(); process.exit(0); });
