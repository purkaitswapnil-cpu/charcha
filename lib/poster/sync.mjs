// The server's end of the hand-over: takes the laptop's list of approved posts, and says what it still needs and what has
// gone out. Runs for one exchange over SSH (`main.mjs sync`), beside the poster.
//
// In: one line of JSON { items, sending, daily, orders, website }, then the files of `sending`, one after another.
// Out: JSON { need: [ids], items: { id: { is, … } } }. The new list counts from the moment want.json is swapped in.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { LIMITS } from '../../web/shared/rules.js';
import { at, readJson, readState, writeJson } from './core.mjs';

const MOST = 300e6;
const ok = (x) => /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(x?.id ?? '') && ['reel', 'post'].includes(x.kind) && /^\d{4}-\d\d-\d\d$/.test(x.date) && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.time)
  && /^[0-9a-f]{8,64}$/.test(x.stamp) && typeof x.caption === 'string' && x.caption.length <= LIMITS.caption && Array.isArray(x.alt) && Array.isArray(x.files) && x.files.length > 0 && x.files.length <= 11
  && x.files.every((f) => /^[a-z0-9]+\.(jpg|mp4)$/i.test(f.name) && f.size > 0 && f.size <= MOST && /^[0-9a-f]{64}$/.test(f.sha));

/** What has become of each. */
const known = (dir) => Object.fromEntries(Object.entries(readState(dir).items).map(([id, s]) => [id, { is: s.is, stamp: s.stamp, due: s.due, at: s.at, post: s.post, permalink: s.permalink, error: s.error }]));

/** Reads a stream by the line and by the byte. */
function reader(stream) {
  const it = stream[Symbol.asyncIterator]();
  let rest = Buffer.alloc(0), over = false;
  const more = async () => { const { value, done } = await it.next(); if (done) { over = true; return false; } rest = rest.length ? Buffer.concat([rest, value]) : value; return true; };
  return {
    async line() {
      let i;
      while ((i = rest.indexOf(10)) < 0) if (rest.length > 4e6 || !(await more())) throw new Error('The list didn’t arrive whole');
      const s = rest.subarray(0, i).toString('utf8');
      rest = rest.subarray(i + 1);
      return s;
    },
    async *bytes(n) {
      while (n > 0) {
        if (!rest.length && (over || !(await more()))) throw new Error('A file didn’t arrive whole');
        const c = rest.subarray(0, Math.min(n, rest.length));
        rest = rest.subarray(c.length);
        n -= c.length;
        yield c;
      }
    },
  };
}

/** Takes files off the stream into `to`, all of them or none. */
async function take(io, files, to) {
  const tmp = fs.mkdtempSync(path.join(path.dirname(to), '.in-'));
  try {
    for (const f of files) {
      const sum = crypto.createHash('sha256'), out = fs.openSync(path.join(tmp, f.name), 'wx', 0o600);
      try { for await (const c of io.bytes(f.size)) { sum.update(c); fs.writeSync(out, c); } fs.fsyncSync(out); } finally { fs.closeSync(out); }
      if (sum.digest('hex') !== f.sha) throw new Error(`${f.name} was damaged on the way`);
    }
    fs.rmSync(to, { recursive: true, force: true });
    fs.renameSync(tmp, to);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

export async function receive(dir, input) {
  const where = at(dir), io = reader(input), head = JSON.parse(await io.line());
  if (!Array.isArray(head.items) || head.items.some((x) => !ok(x)) || new Set(head.items.map((x) => x.id)).size !== head.items.length) throw new Error('That list can’t be read');
  fs.mkdirSync(where.files, { recursive: true, mode: 0o700 });
  const home = (x) => path.join(where.files, `${x.id}~${x.stamp}`);
  for (const id of head.sending ?? []) {
    const x = head.items.find((q) => q.id === id);
    if (!x) throw new Error('A file without its post');
    await take(io, x.files, home(x));
  }
  // Only whole posts count. The rest is asked for.
  const have = head.items.filter((x) => x.files.every((f) => fs.statSync(path.join(home(x), f.name), { throwIfNoEntry: false })?.size === f.size));
  const daily = Object.fromEntries(Object.entries(head.daily ?? {}).filter(([k, v]) => ['reel', 'post'].includes(k) && /^\d\d:\d\d$/.test(v)));
  writeJson(where.want, { at: new Date().toISOString(), daily, orders: head.orders === 'open' ? 'open' : 'closed', website: String(head.website ?? '').slice(0, 200), items: have.map(({ id, kind, date, time, stamp, caption, alt, ai, files }) => ({ id, kind, date, time, stamp, caption, alt: alt.map(String), ai: Boolean(ai), files })) });
  const keep = new Set(head.items.map((x) => path.basename(home(x))));
  for (const f of fs.readdirSync(where.files)) if (!keep.has(f) && !(f.startsWith('.in-') && Date.now() - fs.statSync(path.join(where.files, f)).mtimeMs < 36e5)) fs.rmSync(path.join(where.files, f), { recursive: true, force: true });
  return { need: head.items.filter((x) => !have.includes(x)).map((x) => x.id), items: known(dir) };
}

/** How many reels wait on the phone page at a time, and the room the server keeps free. */
const WAITING = 30, ROOM = 3e9;
const fine = (x) => /^[a-z0-9][a-z0-9-]{0,79}$/i.test(x?.id ?? '') && !x.id.startsWith('web-') && /^[0-9a-f]{16}$/.test(x.ver ?? '') && typeof x.caption === 'string' && typeof x.title === 'string';
/**
 * Finished reels the laptop offers (lib/finished.mjs). They're kept here; the poster puts them on the phone page.
 * In: one line { offers: [{ id, ver, title, caption, ai }], over: [ids], sending: { id, ver, files } | null }, then its files.
 */
export async function offered(dir, input, { room = () => { const s = fs.statfsSync(dir); return s.bavail * s.bsize; } } = {}) {
  const where = at(dir), io = reader(input), head = JSON.parse(await io.line()), file = where.offers;
  if (!Array.isArray(head.offers) || !Array.isArray(head.over) || head.offers.some((x) => !fine(x))) throw new Error('Those reels can’t be read');
  const had = readJson(file, { offers: [] }).offers, book = readJson(where.book, { items: {} }).items, states = readState(dir).items;
  const s = head.sending, list = head.offers.map((x) => ({ id: x.id, ver: x.ver, title: x.title.slice(0, 200), caption: x.caption.slice(0, LIMITS.caption), ai: Boolean(x.ai), files: had.find((h) => h.id === x.id && h.ver === x.ver)?.files ?? null }));
  const home = (x) => path.join(where.web, `${x.id}~${x.ver}`);
  fs.mkdirSync(where.web, { recursive: true, mode: 0o700 });
  if (s) {
    const x = list.find((q) => q.id === s.id && q.ver === s.ver), ok = s.files?.length && s.files.every((f) => ['reel.mp4', 'cover.jpg'].includes(f.name) && f.size > 0 && f.size <= MOST && /^[0-9a-f]{64}$/.test(f.sha));
    if (!x || !ok || s.files[0].name !== 'reel.mp4') throw new Error('That reel can’t be read');
    if (room() - s.files.reduce((n, f) => n + f.size, 0) < ROOM) throw new Error('Its disk is nearly full');
    await take(io, s.files, home(x));
    x.files = s.files.map(({ name, size, sha }) => ({ name, size, sha }));
  }
  // Decided ones aren't asked for again, unless the reel was made again since a yes.
  const open = (x) => !['asked', 'posted'].includes(states[x.id]?.is) && (!Object.hasOwn(book, x.id) || (book[x.id].is !== 'skipped' && book[x.id].ver !== x.ver));
  const here = (x) => Boolean(x.files) && fs.existsSync(path.join(home(x), 'reel.mp4'));
  const waiting = new Set([...Object.keys(book).filter((id) => book[id].is === 'new'), ...list.filter((x) => open(x) && here(x)).map((x) => x.id)]);
  const need = list.filter((x) => open(x) && !here(x)).map((x) => x.id).slice(0, Math.max(0, WAITING - waiting.size));
  writeJson(file, { at: new Date().toISOString(), coming: need.length, over: head.over.map(String).slice(0, 5000), offers: list });
  return { need, waiting: waiting.size, items: known(dir) };
}
