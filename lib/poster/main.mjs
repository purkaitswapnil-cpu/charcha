// The server that posts to Instagram at set times. Installed by ops/poster (Instagram.cmd on the laptop).
//   daemon   runs all the time       sync     takes the laptop's approved posts (from lib/outbox.mjs, over SSH)
//   offer    takes the laptop's finished reels, for a yes on the phone page
//   check    whose key is this?      status   what is coming, in words
//   pause | resume                   code     a one-time link to set the phone page's password
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DIR = (process.env.CHARCHA_DATA ??= '/var/lib/winniee-poster');
// The phone page's sign-in is the online copy's, with its own password.
process.env.CHARCHA_ONLINE = '1';
delete process.env.CHARCHA_PUBLIC;
const ig = await import('../instagram.mjs');
const { at, clock, dueAt, poster, readJson, readState, writeJson } = await import('./core.mjs');
const { dayMonth, today } = await import('../../web/shared/dates.js');

const env = (k) => process.env[k]?.trim() || '';
const cmd = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...x) => console.log(...x);
const HOST = env('POSTER_HOST');

async function tell(text) {
  log('say:', text);
  if (!env('TELEGRAM_BOT_TOKEN') || !env('TELEGRAM_CHAT_ID')) return;
  await fetch(`${env('TELEGRAM_API') || 'https://api.telegram.org'}/bot${env('TELEGRAM_BOT_TOKEN')}/sendMessage`, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: env('TELEGRAM_CHAT_ID'), text: `Winniee: ${text}`, disable_web_page_preview: true }) })
    .then(async (r) => { if (!r.ok) log('Telegram:', r.status); }, (e) => log('Telegram:', e.message));
}

/** The key from the settings, or the newer one Instagram gave for it. */
const keyFile = path.join(DIR, 'key.json'), sum = (x) => crypto.createHash('sha256').update(x).digest('hex');
function useKey() {
  const k = readJson(keyFile, null), given = env('IG_ACCESS_TOKEN');
  if (k && k.from === sum(given)) process.env.IG_ACCESS_TOKEN = k.key;
  return k?.from === sum(given) ? k : writeKey({ from: sum(given), key: given, at: Date.now() });
}
const writeKey = (k) => { writeJson(keyFile, k); return k; };
/** Once a week, long before the 60 days are up. */
async function renew(k) {
  if (Date.now() - k.at < 7 * 864e5 || Date.now() < (k.next ?? 0)) return k;
  try {
    const r = await ig.renew();
    process.env.IG_ACCESS_TOKEN = r.access_token;
    log('key renewed');
    return writeKey({ from: k.from, key: r.access_token, at: Date.now() });
  } catch (e) {
    log('key not renewed:', e.message);
    if (Date.now() - k.at > 45 * 864e5) await tell(`The Instagram key stops working in about two weeks and can’t be renewed. Make a new one: Instagram.cmd key. ${e.message}`);
    return writeKey({ ...k, next: Date.now() + 12 * 36e5 });
  }
}

const COMMANDS = {
  async daemon() {
    const user = env('IG_USER_ID');
    if (!user || !env('IG_ACCESS_TOKEN') || !HOST) throw new Error('Not set up. Run Instagram.cmd on the laptop.');
    const pub = path.join(DIR, 'public'), { site } = await import('./site.mjs'), { page } = await import('./page.mjs');
    let k = useKey();
    const web = site({ dir: DIR, feeds: env('SITE_FEEDS').split(',').map((x) => x.trim()).filter(Boolean), tell, page: `https://${HOST}`, log });
    const p = poster({
      dir: DIR, pub, pubUrl: env('POSTER_FILES') || `https://${HOST}/f`, user, ig, tell, log, web: web.approved, also: web.problem,
      up: (u) => fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(20000) }).then((r) => r.ok, () => false),
    });
    const server = await page({ poster: p, site: web, port: Number(env('PORT') || 8791), host: HOST, account: () => env('IG_USERNAME'), pause: (on) => (on ? fs.writeFileSync(at(DIR).paused, '') : fs.rmSync(at(DIR).paused, { force: true })) });
    log(`posting to @${env('IG_USERNAME') || user}`);
    let going = true, wake = () => {};
    for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { going = false; server.close(); server.closeAllConnections(); wake(); });
    // The website is looked at on its own clock, so a slow download never holds up a post.
    const every = Number(env('SITE_EVERY_MS') || 5 * 60e3), looks = setInterval(() => look(), every);
    const look = () => web.look().then(() => web.tidy(p.state.items)).catch((e) => log('website:', e.message));
    look();
    while (going) {
      let wait = 10000;
      try { await web.adopt(); wait = await p.round(); k = await renew(k); } catch (e) { log('round:', e.message); }
      if (going) await Promise.race([sleep(wait), new Promise((r) => (wake = r))]);
    }
    clearInterval(looks);
  },
  async sync() {
    const { receive } = await import('./sync.mjs');
    const r = await receive(DIR, process.stdin);
    process.stdout.write(`${JSON.stringify({ ...r, account: env('IG_USERNAME') || null, paused: fs.existsSync(at(DIR).paused) })}\n`);
  },
  async offer() {
    const { offered } = await import('./sync.mjs');
    process.stdout.write(`${JSON.stringify({ ...(await offered(DIR, process.stdin)), page: `https://${HOST}` })}\n`);
  },
  async check() {
    const me = await ig.account();
    if (!me?.user_id) throw new Error('No key');
    process.stdout.write(`${me.user_id} ${me.username} ${me.account_type ?? ''}\n`);
  },
  async status() {
    const want = readJson(at(DIR).want, { items: [] }).items, st = readState(DIR).items, web = Object.values(readJson(path.join(DIR, 'web.json'), { items: {} }).items);
    if (fs.existsSync(at(DIR).paused)) log('PAUSED: nothing goes out.');
    log(`From the laptop, approved: ${want.filter((x) => st[x.id]?.is !== 'posted').length}`);
    for (const x of [...want].sort((a, b) => dueAt(a) - dueAt(b))) log(`  ${dayMonth(x.date)} ${clock(x.time)} ${x.kind}: ${st[x.id]?.is ?? 'waiting'}${st[x.id]?.error ? ` (${st[x.id].error})` : ''}`);
    log(`On the phone page: ${web.filter((x) => x.is === 'new').length} to decide, ${web.filter((x) => x.is === 'approved').length} approved. https://${HOST}`);
    for (const s of Object.values(st).filter((x) => x.is === 'posted').sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5)) log(`  Posted ${dayMonth(today(new Date(s.at)))}: ${s.permalink ?? s.kind}`);
  },
  pause() { fs.writeFileSync(at(DIR).paused, ''); log('Paused. Nothing goes out.'); },
  resume() { fs.rmSync(at(DIR).paused, { force: true }); log('On again.'); },
  code() {
    const code = crypto.randomBytes(20).toString('hex');
    fs.writeFileSync(path.join(DIR, 'setup-code'), code, { mode: 0o600 });
    log(`https://${HOST}/setup?code=${code}`);
  },
};
if (!Object.hasOwn(COMMANDS, cmd ?? '')) { console.error('daemon | sync | offer | check | status | pause | resume | code'); process.exit(2); }
try { await COMMANDS[cmd](); } catch (e) { console.error(e.message); process.exitCode = 1; }
