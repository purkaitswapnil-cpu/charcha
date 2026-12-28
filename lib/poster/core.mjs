// Posts what the owner approved, at its time, from the server: the laptop can be shut.
//
// Two lists can go out, and nothing else: approved posts the laptop handed over with their files (lib/outbox.mjs → sync.mjs),
// and reels put on the website that the owner approved on the phone (site.mjs, page.mjs). Half an hour before its time a post is uploaded to Instagram, where nobody can see it; at its time it is
// made public. Instagram is asked whether it went out before anything is tried again, so nothing is posted twice.
//
// want.json and files/ are written only by sync.mjs, state.json and the public folder only by this, web.json only by site.mjs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { addDays, minutesNow, toMinutes, today } from '../../web/shared/dates.js';

const MIN = 60e3, DAY = 864e5;
export const LEAD = 30 * MIN;
/** Later than this it waits for the owner. */
export const LATE = 180 * MIN;
/** Instagram drops an upload after a day. */
const STALE = 20 * 60 * MIN;
const TRIES = 12, WARN = 4;
export const REMIND = '17:00';

/** When an item is due. Its date and time are India's. */
export const dueAt = (it) => Date.parse(`${it.date}T${it.time}:00+05:30`);
export const clock = (hhmm) => { const m = toMinutes(hhmm), h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };

export function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}
/** Written whole, on the disk before it takes the old one's place. */
export function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.tmp`, fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeFileSync(fd, JSON.stringify(value, null, 1)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}
/**
 * Gives each approved website reel its evening: the first one without a reel from the laptop, in the order they were
 * approved. One already on its way keeps its evening. web: [{ id, approved, … }]; want: the laptop's list.
 */
export function lineup({ want, web, states, now }) {
  const time = want.daily?.reel ?? '19:00', day = today(new Date(now));
  const taken = new Set(want.items.filter((x) => x.kind === 'reel').map((x) => x.date));
  const live = (st) => st && !['posted', 'failed', 'missed'].includes(st.is) && st.due && now <= st.due + LATE;
  for (const st of Object.values(states)) if (st.kind === 'reel' && st.is === 'posted') taken.add(today(new Date(st.due)));
  const out = [], rest = [];
  for (const x of web) {
    // Given a day in Charcha after all: that one counts.
    if (want.items.some((q) => q.id === x.id)) continue;
    const st = states[x.id];
    if (st?.is === 'posted') continue;
    const date = st?.due ? today(new Date(st.due)) : null;
    if (st?.is === 'asked' || st?.is === 'failed' || (live(st) && now >= st.due - LEAD && !taken.has(date))) { taken.add(date); out.push({ ...x, date, time: hhmm(st.due) }); } else rest.push(x);
  }
  let d = day;
  for (const x of rest.sort((a, b) => a.approved.localeCompare(b.approved))) {
    while (taken.has(d) || dueAt({ date: d, time }) <= now) d = addDays(d, 1);
    taken.add(d);
    out.push({ ...x, date: d, time });
  }
  return out;
}
const hhmm = (t) => { const m = minutesNow(new Date(t)); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

export const at = (dir) => ({ want: path.join(dir, 'want.json'), state: path.join(dir, 'state.json'), paused: path.join(dir, 'paused'), files: path.join(dir, 'files'), web: path.join(dir, 'web'), book: path.join(dir, 'web.json'), offers: path.join(dir, 'offers.json') });
export const readWant = (dir) => readJson(at(dir).want, { items: [], daily: {} });
export const readState = (dir) => ({ items: {}, said: {}, ...readJson(at(dir).state, {}) });

/**
 * dir: where the list and the files are; pub: the folder the web server shows at pubUrl; user: the Instagram account's id.
 * ig: lib/instagram.mjs; tell: sends the owner a message; up: is a public address there yet; web: the approved website reels; also: anything else to say in the daily message.
 */
export function poster({ dir, pub, pubUrl, user, ig, tell, up, web = () => [], also = () => null, now = Date.now, log = console.log }) {
  const where = at(dir), state = readState(dir);
  const keep = () => writeJson(where.state, state);
  const paused = () => fs.existsSync(where.paused);
  /** Everything approved, soonest first. */
  const list = () => { const want = readWant(dir); return { want, items: [...want.items, ...lineup({ want, web: web(), states: state.items, now: now() })].sort((a, b) => dueAt(a) - dueAt(b)) }; };
  const folder = (it) => (it.web ? path.join(where.web, it.home ?? it.id) : path.join(where.files, `${it.id}~${it.stamp}`));
  /** Still approved, still the same, not paused: asked again right before it goes public. */
  const wanted = (it) => !paused() && list().items.some((x) => x.id === it.id && x.stamp === it.stamp && dueAt(x) <= now());
  const name = (it) => `The ${clock(it.time)} ${it.kind}`;
  const hide = (st) => { if (st.key) fs.rmSync(path.join(pub, st.key), { recursive: true, force: true }); delete st.key; };

  const posted = async (it, st, id, permalink) => {
    Object.assign(st, { is: 'posted', at: new Date(now()).toISOString(), post: id ?? null, permalink: permalink ?? null });
    for (const k of ['error', 'it', 'hold', 'children']) delete st[k];
    hide(st);
    keep();
    log(`${it.id}: posted ${permalink ?? id ?? ''}`);
    await tell(`${name(it)} is on Instagram.${permalink ? ` ${permalink}` : ''}`);
  };
  /** What went wrong, and a longer wait each time. After about an hour of trying it's left for the owner. */
  const trouble = async (it, st, e) => {
    st.tries = (st.tries ?? 0) + 1;
    st.error = e.message;
    st.hold = now() + Math.min(10 * MIN, 5000 * 2 ** st.tries);
    log(`${it.id}: ${st.is}: ${e.message} (try ${st.tries})`);
    // One whose answer got lost may be out already: it's never given up on, or tried again, before Instagram has said.
    if (st.is === 'asked') {
      if (now() - st.asked < DAY) { keep(); return; }
      st.error = 'Check on Instagram whether it went out';
    } else if (st.tries < TRIES) {
      keep();
      if (st.tries === WARN) await tell(`${name(it)} is having trouble. Still trying. ${e.message}`);
      return;
    }
    st.is = 'failed';
    hide(st);
    keep();
    await tell(`${name(it)} didn’t go out. ${st.error}`);
  };
  const again = (st) => { hide(st); delete st.container; delete st.children; st.is = 'new'; };

  /** Did a post whose answer got lost go out? Finds its id by its caption. */
  const settle = async (it, st) => {
    const { status_code: s } = await ig.progress(st.container);
    if (s === 'PUBLISHED') {
      const found = (await ig.newest(user).catch(() => [])).find((x) => (x.caption ?? '') === it.caption);
      await posted(it, st, found?.id, found?.permalink);
    } else if (s === 'FINISHED') {
      // Instagram may still be at it: only after a minute is it safe to say it never happened.
      if (now() - st.asked >= MIN) { st.is = 'ready'; keep(); }
    } else if (s === 'ERROR' || s === 'EXPIRED') { again(st); keep(); }
  };

  /** One step forward for one item. Never waits on Instagram's side: it's asked again on the next round. */
  async function advance(it, st) {
    if (st.is === 'asked') return settle(it, st);
    // Changed since it was uploaded, or uploaded too long ago.
    if (st.stamp !== it.stamp || (st.begun && now() - st.begun > STALE)) { again(st); Object.assign(st, { stamp: it.stamp, tries: 0, begun: null }); }
    if (st.is === 'new') {
      const from = folder(it), files = it.files.map((f) => f.name);
      if (!st.key) st.key = crypto.randomBytes(16).toString('hex');
      keep();
      fs.mkdirSync(path.join(pub, st.key), { recursive: true });
      // Private where they're kept; here the web server has to read them.
      for (const f of files) { const to = path.join(pub, st.key, f); fs.copyFileSync(path.join(from, f), to); fs.chmodSync(to, 0o644); }
      const urls = Object.fromEntries(files.map((f) => [f, `${pubUrl}/${st.key}/${f}`]));
      for (const u of Object.values(urls)) if (!(await up(u))) throw new Error('Its public address isn’t answering');
      const made = await ig.begin({ user, spec: it, files: files.filter((f) => f !== 'cover.jpg'), urls });
      Object.assign(st, made, { is: made.children ? 'pictures' : 'upload', begun: now() });
      return keep();
    }
    if (st.is === 'pictures') {
      for (const c of st.children) if (!(await done(c))) return;
      st.container = await ig.join({ user, spec: it, children: st.children });
      st.is = 'upload';
      return keep();
    }
    if (st.is === 'upload') {
      if (!(await done(st.container))) return;
      Object.assign(st, { is: 'ready', tries: 0 });
      delete st.error;
      keep();
      log(`${it.id}: ready for ${it.time}`);
    }
    if (st.is === 'ready' && now() >= dueAt(it) && wanted(it)) {
      Object.assign(st, { is: 'asked', asked: now(), it: { id: it.id, kind: it.kind, date: it.date, time: it.time, caption: it.caption } });
      keep();
      let id;
      try { id = await ig.release(user, st.container); } catch (e) {
        await trouble(it, st, e);
        return;
      }
      await posted(it, st, id, await ig.link(id));
    }
  }
  const done = async (id) => {
    const { status_code: s, status } = await ig.progress(id);
    if (s === 'ERROR' || s === 'EXPIRED') throw Object.assign(new Error(`Instagram: ${status ?? s}`), { restart: true });
    return s === 'FINISHED';
  };

  /** Goes through the list once. Returns how long to wait before the next round. */
  async function round() {
    const { want, items } = list(), t = now();
    if (!paused()) {
      // What is due goes first, then what is next.
      const lost = Object.entries(state.items).filter(([id, st]) => st.is === 'asked' && !items.some((x) => x.id === id)).map(([, st]) => st.it);
      for (const it of [...lost, ...items]) {
        const due = dueAt(it);
        let st = state.items[it.id];
        if (st?.is === 'posted' || t < due - LEAD) continue;
        // Given another time or changed, it gets a fresh start.
        if ((st?.is === 'failed' || st?.is === 'missed') && (st.due !== due || st.stamp !== it.stamp)) st = null;
        if (st?.is === 'failed' || st?.is === 'missed') continue;
        if (!st) st = state.items[it.id] = { is: 'new', stamp: it.stamp, tries: 0 };
        if (st.due !== due) Object.assign(st, { due, tries: 0, hold: null, kind: it.kind });
        if (t > due + LATE && st.is !== 'asked') {
          Object.assign(st, { is: 'missed', error: st.error ?? 'Its time had passed' });
          hide(st);
          keep();
          await tell(`${name(it)} missed its time. ${st.error}`);
          continue;
        }
        if (st.hold && t < st.hold) continue;
        try { await advance(it, st); } catch (e) {
          if (e.restart) again(st);
          await trouble(it, st, e);
        }
      }
    }
    tidy(items);
    await remind(want, items);
    const next = Math.min(...items.map((it) => (state.items[it.id]?.is === 'ready' ? dueAt(it) - now() : Infinity)).filter((x) => x > 0));
    return Math.max(50, Math.min(10000, next));
  }

  /** Takes down public files nothing needs any more, and forgets posts after two months. */
  function tidy(items) {
    const ids = new Set(items.map((x) => x.id));
    let changed = false;
    for (const [id, st] of Object.entries(state.items)) {
      if (!ids.has(id) && st.key && st.is !== 'asked') { again(st); changed = true; }
      if (st.due && now() - st.due > 60 * DAY) { delete state.items[id]; changed = true; }
    }
    const keys = new Set(Object.values(state.items).map((x) => x.key));
    for (const k of fs.existsSync(pub) ? fs.readdirSync(pub) : []) if (/^[0-9a-f]{32}$/.test(k) && !keys.has(k)) fs.rmSync(path.join(pub, k), { recursive: true, force: true });
    if (changed) keep();
  }

  /** Once a day, two hours ahead: is there something for today and tomorrow, and does Instagram still let us in? */
  async function remind(want, items) {
    const day = today(new Date(now())), m = minutesNow(new Date(now()));
    if (m < toMinutes(REMIND) || m > toMinutes(REMIND) + 60 || state.said.remind === day) return;
    state.said.remind = day;
    keep();
    const say = [];
    if (paused()) say.push('Posting to Instagram is paused.');
    else for (const [date, word] of [[day, 'today'], [addDays(day, 1), 'tomorrow']]) {
      const none = Object.entries(want.daily ?? {}).filter(([kind]) => !items.some((x) => x.date === date && x.kind === kind) && !Object.values(state.items).some((s) => s.is === 'posted' && s.kind === kind && s.due && today(new Date(s.due)) === date));
      if (none.length) say.push(`Nothing approved for ${word}: ${none.map(([kind, time]) => `${kind} (${clock(time)})`).join(', ')}.`);
    }
    if (say.length && !paused()) say.push('Open Charcha on the laptop, approve, and wait for “On the server”.');
    const why = await ig.account().then((me) => (String(me.user_id) === String(user) ? null : 'The Instagram key is for another account.'), (e) => e.message);
    if (why) say.push(`Instagram can’t be reached: ${why}`);
    if (also()) say.push(also());
    if (say.length) await tell(say.join('\n'));
  }
  /** A fresh start for one that failed. */
  const retry = (id) => { delete state.items[id]; keep(); };
  return { round, state, list, paused, retry };
}
