// Reels waiting for the owner's yes or no on the phone page: those put on the website (its editor's Videos section, listed at
// /feeds/reels.json) are fetched, and finished ones from the laptop are taken in (sync.mjs, offered). Nothing here goes out by itself.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { LIMITS, check, stops } from '../../web/shared/rules.js';
import { at, readJson, readState, readWant, writeJson } from './core.mjs';

const MOST = 100e6;
const CATEGORY = { earrings: '#Earrings', necklaces: '#Necklaces', 'bracelets-and-bangles': '#Bangles', anklets: '#Anklets', rings: '#Rings' };
const text = (x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : '');
const end = (s) => (s && !/[.!?…]$/.test(s) ? `${s}.` : s);

/** Words for a reel, from what the website says about it. Lines Winniee's rules don't allow are left out. */
export function captionFor(r, ctx) {
  const p = r.product ?? {}, fine = (s) => s && !stops(check(s, 'caption', ctx)).length;
  const title = [text(r.caption), text(p.name) ? `Meet ${text(p.name)}` : '', 'See how it catches the light'].map(end).find(fine);
  const about = [text(p.name) && !title.includes(text(p.name)) ? end(text(p.name)) : '', end(text(p.short))].filter(fine).join(' ');
  const tags = ['#Winniee', '#ResinJewellery', CATEGORY[p.category], '#GiftsForHer', '#DesignedInIndia'].filter(Boolean).slice(0, LIMITS.hashtags).join(' ');
  return [title, about, 'Save this for later.', tags].filter(Boolean).join('\n\n');
}

/** dir: the poster's folder; feeds: addresses of the website's list, best first; tell: a message to the owner; page: the phone page. */
export function site({ dir, feeds, tell, page, now = Date.now, log = console.log }) {
  const where = at(dir), file = where.book, book = { items: {}, ...readJson(file, {}) };
  const keep = () => writeJson(file, book);
  const ctx = () => { const w = readWant(dir); return { orders: w.orders ?? 'closed', website: w.website ?? '', prices: null }; };
  const home = (id) => path.join(where.web, book.items[id]?.home ?? id);
  const drop = (id) => { fs.rmSync(home(id), { recursive: true, force: true }); delete book.items[id]; };
  let trouble = null, busy = false;

  /** Every reel any of the addresses lists, by its own name, so the site's two copies count once. */
  async function listed() {
    const all = new Map();
    let read = 0, why = '';
    for (const feed of feeds) {
      try {
        const res = await fetch(feed, { signal: AbortSignal.timeout(30000), headers: { 'cache-control': 'no-cache' } });
        const json = res.ok ? await res.json() : null;
        if (!Array.isArray(json?.reels)) throw new Error(`${res.status}`);
        read++;
        for (const r of json.reels) {
          if (typeof r?.src !== 'string' || !/^\/videos\/uploads\/[\w.-]+\.mp4$/i.test(r.src)) continue;
          const id = `web-${crypto.createHash('sha256').update(r.src).digest('hex').slice(0, 12)}`;
          if (!all.has(id)) all.set(id, { ...r, id, url: new URL(r.src, feed).href });
        }
      } catch (e) { why = e.message; }
    }
    if (!read) throw new Error(why);
    return all;
  }
  async function fetchTo(url, to) {
    const res = await fetch(url, { signal: AbortSignal.timeout(300000) });
    if (!res.ok) throw new Error(`${res.status}`);
    const sum = crypto.createHash('sha256'), tmp = `${to}.tmp`;
    let size = 0, head = Buffer.alloc(0);
    const out = fs.openSync(tmp, 'w', 0o600);
    try {
      for await (const c of res.body) {
        if ((size += c.length) > MOST) throw new Error('Too big');
        if (head.length < 12) head = Buffer.concat([head, Buffer.from(c)]);
        sum.update(c);
        fs.writeSync(out, c);
      }
    } finally { fs.closeSync(out); }
    if (head.toString('latin1', 4, 8) !== 'ftyp') { fs.rmSync(tmp, { force: true }); throw new Error('Not an MP4'); }
    fs.renameSync(tmp, to);
    return { size, sha: sum.digest('hex') };
  }

  /** Looks for new reels on the website. */
  async function look() {
    if (busy || !feeds.length) return;
    busy = true;
    try {
      let all;
      try { all = await listed(); } catch (e) { trouble ??= { at: now() }; trouble.why = e.message; log(`website: ${e.message}`); return; }
      trouble = null;
      // Taken off the website before it was decided: gone from here too.
      for (const [id, x] of Object.entries(book.items)) if (x.is === 'new' && !x.ver && !all.has(id)) { drop(id); keep(); }
      const fresh = [];
      for (const [id, r] of all) {
        if (book.items[id]) continue;
        try {
          fs.mkdirSync(home(id), { recursive: true, mode: 0o700 });
          const got = await fetchTo(r.url, path.join(home(id), 'reel.mp4'));
          book.items[id] = { is: 'new', found: new Date(now()).toISOString(), caption: captionFor(r, ctx()), ai: !r.customer, customer: Boolean(r.customer), files: [{ name: 'reel.mp4', ...got }] };
          keep();
          fresh.push(id);
          log(`${id}: found on the website`);
        } catch (e) { fs.rmSync(home(id), { recursive: true, force: true }); log(`${id}: ${e.message}`); }
      }
      if (fresh.length) await tell(`${fresh.length === 1 ? 'A new reel is' : `${fresh.length} new reels are`} on the website. Approve ${fresh.length === 1 ? 'it' : 'them'} for Instagram: ${page}`);
    } finally { busy = false; }
  }
  /** Puts what the laptop sent on the page. A reel made again needs a new yes; one turned down on the laptop goes. */
  async function adopt() {
    const mtime = fs.statSync(where.offers, { throwIfNoEntry: false })?.mtimeMs;
    if (!mtime) return;
    if (mtime !== seen) {
      const { offers, over, coming } = readJson(where.offers, { offers: [], over: [] }), states = readState(dir).items, mine = new Set(offers.map((x) => x.id));
      const out = (id) => ['asked', 'posted'].includes(states[id]?.is);
      for (const [id, x] of Object.entries(book.items)) if (x.ver && !out(id) && x.is !== 'skipped' && (over.includes(id) || (x.is === 'new' && !mine.has(id)))) drop(id);
      for (const x of offers) {
        const had = Object.hasOwn(book.items, x.id) ? book.items[x.id] : null;
        if (!x.files || out(x.id) || had?.is === 'skipped' || had?.ver === x.ver) continue;
        if (had) drop(x.id);
        book.items[x.id] = { is: 'new', found: new Date(now()).toISOString(), title: x.title, caption: x.caption, ai: x.ai, ver: x.ver, home: `${x.id}~${x.ver}`, files: x.files };
        book.news = true;
      }
      // Older versions nobody needs.
      const used = new Set([...Object.entries(book.items).map(([id, x]) => x.home ?? id), ...offers.map((x) => `${x.id}~${x.ver}`)]);
      for (const f of fs.existsSync(where.web) ? fs.readdirSync(where.web) : []) if (f.includes('~') && !used.has(f)) fs.rmSync(path.join(where.web, f), { recursive: true, force: true });
      keep();
      [seen, more] = [mtime, coming];
    }
    // Said once they're all here (or the laptop was shut halfway), and at most once a day.
    if (!book.news || (more && now() - mtime < 30 * 60e3) || now() - (book.told ?? 0) < 20 * 36e5) return;
    const n = Object.values(book.items).filter((x) => x.is === 'new' && x.ver).length;
    Object.assign(book, { news: false, ...(n ? { told: now() } : {}) });
    keep();
    if (n) await tell(`${n === 1 ? 'A finished reel is' : `${n} finished reels are`} waiting for your yes: ${page}`);
  }
  let seen = null, more = 0;
  const get = (id) => { const x = Object.hasOwn(book.items, id) ? book.items[id] : null; if (!x) throw new Error('Not found'); return x; };
  return {
    look,
    adopt,
    book,
    /** Why these words can't go out, if they can't. */
    wrong: (caption) => stops(check(caption, 'caption', ctx()))[0]?.say ?? null,
    file: (id) => (Object.hasOwn(book.items, id) ? path.join(home(id), 'reel.mp4') : null),
    /** The approved ones, as the poster wants them. */
    approved: () => Object.entries(book.items).filter(([, x]) => x.is === 'approved').map(([id, x]) => ({ id, web: true, home: x.home, kind: 'reel', approved: x.approved, stamp: x.stamp, caption: x.caption, alt: [], ai: x.ai, files: x.files })),
    approve(id, { caption, ai }) {
      const x = get(id), words = String(caption ?? '').replace(/\r\n/g, '\n').trim(), bad = stops(check(words, 'caption', ctx()));
      if (!words) throw new Error('Write a caption');
      if (bad.length) throw new Error(bad[0].say);
      Object.assign(x, { is: 'approved', caption: words, ai: Boolean(ai), approved: new Date(now()).toISOString() });
      x.stamp = crypto.createHash('sha256').update(JSON.stringify([x.caption, x.ai, x.files])).digest('hex').slice(0, 16);
      keep();
    },
    skip(id) { get(id).is = 'skipped'; keep(); },
    back(id) { get(id).is = 'new'; keep(); },
    /** Files of what is finished with go after a week; its name stays, so it isn't found again. */
    tidy(states) {
      for (const [id, x] of Object.entries(book.items)) {
        const over = states[id]?.is === 'posted' ? Date.parse(states[id].at) : x.is === 'skipped' ? Date.parse(x.found) : null;
        if (over && now() - over > 7 * 864e5) fs.rmSync(home(id), { recursive: true, force: true });
      }
    },
    /** Said once a day if the website couldn't be read for a day. */
    problem: () => (trouble && now() - trouble.at > 864e5 ? `The website’s reels couldn’t be read (${trouble.why}).` : null),
  };
}
