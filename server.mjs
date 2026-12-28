// Charcha's server: on this laptop it serves the app, keeps the plan, makes files and publishes when asked.
// Online (CHARCHA_ONLINE=1, lib/online.mjs) it only shows what the laptop made, behind the owner's password.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import { once } from 'node:events';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DATA, OUT, PORT, WEB, WINNIEE, borrow, ffmpeg, hasWinniee, soundfont } from './lib/paths.mjs';
import { load, save } from './lib/store.mjs';
import { sync } from './lib/sync.mjs';
import { DEFAULTS, EVENINGS, STYLE_IDS, fill, ideas, opening, problems, restyle, toTimes } from './lib/plan.mjs';
import { style as design } from './web/shared/styles.js';
import * as render from './lib/render.mjs';
import * as ads from './lib/ads.mjs';
import * as phone from './lib/phone.mjs';
import * as ig from './lib/instagram.mjs';
import * as finished from './lib/finished.mjs';
import * as outbox from './lib/outbox.mjs';
import { reply } from './lib/replies.mjs';
import { zip } from './lib/zip.mjs';
import * as real from './lib/real.mjs';
import * as media from './lib/media.mjs';
import * as nobg from './lib/nobg.mjs';
import * as engine from './lib/mask.mjs';
import * as drive from './lib/drive.mjs';
import * as toBe from './lib/designs.mjs';
import * as newDesigns from './lib/newdesigns.mjs';
import * as online from './lib/online.mjs';
import { FLOW_API, serveCharacterImage, serveHookVideo, serveMusicAudio, serveReelVideo } from './lib/flow/studio-api.mjs';
import { pictures } from './web/engine/layers.js';
import { photo } from './web/shared/data.js';
import { bankLine, clean, colour, compile, convert, files as docFiles, swap, swapParams } from './web/shared/doc.js';
import { KIND_OF, cleanFunnel, formatFor, specFor, suggestPieces, weightsFor } from './web/shared/funnel.js';
import { index, knownPrices } from './web/shared/data.js';
import { addDays, daysBetween, minutesNow, toMinutes, today } from './web/shared/dates.js';
import { SIZES, build, create, format } from './web/shared/formats.js';
import { check, stops } from './web/shared/rules.js';

/* ------------------------------ state ------------------------------ */

const first = await sync();
if (!first.data) {
  console.error(`Charcha can’t find the Winniee site at ${WINNIEE}. Set WINNIEE_DIR in .env.`);
  process.exit(1);
}
// The site's pieces, then the owner's designs to be.
let site = first.data, designSig = toBe.signature();
const withReal = (data) => index({ ...data, products: [...data.products, ...toBe.list(new Set(data.products.map((p) => p.slug)))], real: real.list(), fonts: media.fonts(), look: load('settings', {}).look ?? {} });
let d = withReal(first.data);
let prices = knownPrices(d);
let items = load('plan', []);
const settings = () => {
  const s = { ...DEFAULTS, ...load('settings', {}) };
  return { ...s, perWeek: { ...DEFAULTS.perWeek, ...s.perWeek }, times: { ...DEFAULTS.times, ...s.times }, styles: { ...DEFAULTS.styles, ...s.styles }, designs: { ...DEFAULTS.designs, ...s.designs } };
};
const keep = () => save('plan', items.sort((a, b) => a.date.localeCompare(b.date) || toMinutes(a.time) - toMinutes(b.time) || a.id.localeCompare(b.id)));
/** The owner's funnel, or the starting point if it was never saved. */
const funnel = () => cleanFunnel(load('funnel', null));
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
  return { ...it, look: it.doc?.style?.look ?? it.look ?? null, name: format(it.format).name, pillar: format(it.format).pillar, title: spec.texts.title ?? spec.texts.one ?? format(it.format).name, caption: spec.caption, ownCaption: Boolean(it.caption), textKeys: spec.texts, ai: spec.ai, sticker: spec.sticker, slugs: spec.slugs, problems: problems(it, d, s, prices), held: real.held(spec, d), ready: render.isMade(it, d, s), making: busy.get(it.id) ?? null, server: served.has(it.id) };
};
function state() {
  const s = settings();
  return {
    online: online.ON, today: today(), now: minutesNow(), settings: s, items: items.map((it) => view(it, s)),
    brand: d.brand, days: d.days.filter((x) => x.date >= today()).slice(0, 4),
    on: {
      winniee: hasWinniee(), draw: Boolean(borrow('playwright')), video: Boolean(ffmpeg()), music: Boolean(soundfont()),
      instagram: ig.hasToken(), host: ig.hasHost(), publish: ig.canPublish() && !posts(), telegram: phone.hasTelegram(), drive: drive.status(),
      server: posts() ? { account: handed.account, at: handed.at, error: handed.error, paused: handed.paused, to: [...served.values()].sort().at(-1) ?? null, reels: { waiting: shown.waiting, page: shown.page, error: shown.error, busy: shown.busy } } : null,
    },
    synced: d.at,
  };
}

/* ------------------------------ cut-outs ------------------------------ */

/** A picture's cut-out, made if it isn't yet. */
async function cutNow(src) {
  const had = Boolean(nobg.look(src, d));
  const c = await nobg.cut(src, d, render);
  if (!had && src.startsWith('/real/')) { d.real = real.list(); tell({ type: 'state' }); }
  return c;
}
/** Everything a document shows without its background, before it's drawn. */
const ensure = (doc) => Promise.all(pictures(doc, d).map(cutNow));
const cutsNow = () => nobg.all(nobg.made(), d);
/** The shop's own pictures of the pieces, one by one, while nothing else is going on. Of the site's thousands of designs, only the planned ones. */
async function readyCuts() {
  const planned = new Set(items.filter((x) => x.date >= today()).flatMap((x) => { try { return build(x, d, settings()).slugs; } catch { return []; } }));
  for (const p of d.live) if (!d.real?.[p.slug]?.length && (planned.has(p.slug) || !p.shop)) await cutNow(photo.product(p.slug));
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
    await ensure(build(it, d, s).doc);
    const made = await render.make(it, d, s, (p) => {
      busy.set(id, p);
      if (p - last > 0.03 || p === 1) { last = p; tell({ type: 'making', id, p }); }
    });
    it.made = { ...made, at: new Date().toISOString() };
    delete it.error;
    keep();
    if (s.drive) toDrive(it).catch((e) => console.error('[drive]', e.message));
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

/** Keeps an item's finished files in the owner's Google Drive, if it's connected. */
async function toDrive(it) {
  if (!drive.connected() || !it.made) return false;
  const dir = render.dirOf(it), files = [...it.made.files, 'caption.txt'].map((f) => path.join(dir, f)).filter((f) => fs.existsSync(f));
  const done = await drive.keep({ id: it.id, date: it.date, time: it.time, kind: it.kind, name: format(it.format).name, style: design(it.doc?.style?.look ?? it.look)?.name ?? null, stamp: it.made.stamp }, files);
  if (done) tell({ type: 'state' });
  return done;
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
  if (real.held(build(it, d, s), d)) throw new Error('It needs real photos of the piece first');
  // One place posts, so nothing goes out twice.
  if (posts() && it.kind !== 'story') throw new Error('The server posts to Instagram. Approve it and it goes out at its time');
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
/** New or changed designs to be, picked up without a restart. */
function designsNow() {
  const sig = toBe.signature();
  if (sig === designSig) return;
  designSig = sig;
  d = withReal(site);
  prices = knownPrices(d);
  tell({ type: 'state' });
}
/** Every minute: publish (autopilot) or send to the phone what is due. Anything over three hours late waits for the owner. */
async function tick() {
  designsNow();
  handOver();
  offerReels();
  const s = settings();
  if (s.paused || s.mode === 'plan') return;
  for (const it of items) {
    if (it.date !== today() || it.status === 'posted' || it.status === 'skipped' || it.sent || it.tried) continue;
    // Reels and posts go out from the server.
    if (posts() && it.kind !== 'story') continue;
    const late = minutesNow() - toMinutes(it.time);
    if (late < 0 || late > LATE) continue;
    // Autopilot posts ideas too; otherwise only what the owner approved.
    if (s.mode !== 'auto' && it.status !== 'approved') continue;
    if (stops(problems(it, d, s, prices)).length || real.held(build(it, d, s), d)) continue;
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

/* ------------------------------ the server that posts ------------------------------ */

const posts = () => outbox.on() && !online.ON;
/** What the server has, by id: the day it goes out. */
const served = new Map();
const handed = { account: null, at: null, error: null, paused: false, sig: '', busy: false, again: false };
let soonHand;
/** After a change: a moment later, so approving a week is one hand-over. */
const handSoon = () => { if (!posts()) return; clearTimeout(soonHand); soonHand = setTimeout(handOver, 1500); };

/** Keeps the server's list the same as what is approved here: reels and posts for the next two weeks. Then notes what went out. */
async function handOver() {
  if (!posts()) return;
  if (handed.busy) { handed.again = true; return; }
  handed.busy = true;
  try {
    const s = settings(), to = addDays(today(), outbox.AHEAD - 1), now = minutesNow(), list = [];
    const due = s.paused || s.mode === 'plan' ? [] : items.filter((it) => it.kind !== 'story' && it.status === 'approved' && it.date >= today() && it.date <= to && !(it.date === today() && now - toMinutes(it.time) > LATE));
    for (const it of due) {
      if (stops(problems(it, d, s, prices)).length || real.held(build(it, d, s), d)) continue;
      try { await make(it.id); } catch { continue; }
      // It may have been changed while its files were made.
      if (it.status === 'approved' && render.isMade(it, d, s)) list.push(outbox.parcel(it, build(it, d, s), render.dirOf(it)));
    }
    const about = { daily: Object.fromEntries(['reel', 'post'].filter((k) => s.perWeek[k] >= 7).map((k) => [k, s.times[k]])), orders: s.orders, website: s.website || d.brand.website || '' };
    const sig = JSON.stringify([about, list.map((x) => [x.id, x.date, x.time, x.stamp])]);
    // Nothing new: only ask what went out, every five minutes.
    if (sig === handed.sig && !handed.error && Date.now() - Date.parse(handed.at) < 5 * 60e3) return;
    const r = await outbox.hand(list, about);
    served.clear();
    for (const x of list) served.set(x.id, x.date);
    Object.assign(handed, { account: r.account, paused: r.paused, at: new Date().toISOString(), error: null, sig });
    for (const [id, x] of Object.entries(r.items)) {
      const it = items.find((q) => q.id === id);
      if (!it || it.status === 'posted') continue;
      if (x.is === 'posted') { Object.assign(it, { status: 'posted', posted: { at: x.at, by: 'api', id: x.post, permalink: x.permalink } }); delete it.error; served.delete(id); }
      else if (x.error && it.status === 'approved' && list.some((q) => q.id === id && q.stamp === x.stamp)) it.error = x.error;
      else if (it.error && served.has(id)) delete it.error;
    }
    keep();
  } catch (e) {
    handed.error = e.message;
    console.error('[server]', e.message);
  } finally {
    handed.busy = false;
    tell({ type: 'state' });
    if (handed.again) { handed.again = false; handSoon(); }
  }
}
/** Finished reels that aren't on Instagram go to the phone page, for a yes there: Flow Studio's and Charcha's own. */
const shown = { waiting: 0, coming: 0, page: null, error: null, sig: '', at: 0, busy: false };
async function offerReels() {
  if (!posts() || shown.busy) return;
  shown.busy = true;
  try {
    const s = settings(), flow = finished.flowReels();
    const mine = finished.planReels(items, {
      coming: (it) => it.date > today() || (it.date === today() && minutesNow() - toMinutes(it.time) <= LATE), dirOf: render.dirOf,
      look: (it) => { const spec = build(it, d, s); return { spec, fresh: render.isMade(it, d, s), held: real.held(spec, d) }; },
    });
    const reels = [...flow.reels, ...mine.reels], over = [...flow.over, ...mine.over];
    const sig = JSON.stringify([reels.map((x) => [x.id, x.ver, x.caption]), over]);
    if (sig === shown.sig && !shown.error && !shown.coming && Date.now() - shown.at < 5 * 60e3) return;
    if (!reels.length && !over.length) return;
    const r = await outbox.offer(reels, over);
    for (const [id, x] of Object.entries(r.items)) if (x.is === 'posted' && reels.some((q) => q.id === id)) finished.posted(id, x);
    Object.assign(shown, { waiting: r.waiting, coming: r.need.length, page: r.page, error: null, sig, at: Date.now() });
  } catch (e) {
    shown.error = e.message;
    console.error('[reels]', e.message);
  } finally {
    shown.busy = false;
    tell({ type: 'state' });
  }
}
/** Once, when the server is first connected: the times and days the owner asked for. */
function evenings() {
  const s = load('settings', {});
  if (!posts() || s.evenings) return;
  save('settings', { ...s, evenings: true, perWeek: { ...settings().perWeek, ...EVENINGS.perWeek }, times: { ...settings().times, ...EVENINGS.times } });
  toTimes(items, { from: today(), times: EVENINGS.times });
  keep();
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
/** How a photo is to be taken, within limits. */
function shootOf(b) {
  const [w, h] = { feed: [1080, 1350], square: [1080, 1080], tall: [1080, 1920] }[b.shape] ?? [1080, 1350];
  const num = (x, lo, hi, def) => Math.min(hi, Math.max(lo, Number.isFinite(Number(x)) ? Number(x) : def));
  return { slug: b.slug, shape: ['feed', 'square', 'tall'].includes(b.shape) ? b.shape : 'feed', backdrop: b.backdrop === 'none' || render.CLOTHS.includes(b.backdrop) ? b.backdrop : 'ivory', elevation: num(b.elevation, 12, 88, 60), azimuth: num(b.azimuth, -80, 80, 0), light: num(b.light, -180, 180, -35), zoom: num(b.zoom, 0.3, 1.2, 0.74), close: Boolean(b.close), w, h, ss: 1.5, draft: false };
}
/** A piece with nothing behind it, as one see-through PNG. */
async function clearShot(o) {
  const m = await render.photoMatte({ slug: o.slug, w: o.w, h: o.h, elevation: o.elevation, azimuth: o.azimuth, light: o.light, zoom: o.zoom, close: o.close, px: o.px });
  return { m, png: await nobg.flatten(borrow('sharp'), m) };
}
/** A design to be is photographed from its own packshot, cut out first. */
const readyToShoot = async (slug) => { if (d.piece(slug)?.design) { const c = await cutNow(photo.product(slug)); if (c.why) throw new Error('Its picture couldn’t be cut out'); } };
async function takeShot(o) {
  await readyToShoot(o.slug);
  let jpg;
  if (o.backdrop === 'none') {
    // Kept on plain paper too, for the shelf; what is used is its cut-out.
    const sharp = borrow('sharp'), { png } = await clearShot(o);
    const inner = await sharp(png).resize({ width: Math.round(o.w * 0.86), height: Math.round(o.h * 0.86), fit: 'inside' }).toBuffer();
    jpg = await sharp({ create: { width: o.w, height: o.h, channels: 3, background: '#f4f0e6' } }).composite([{ input: inner }]).jpeg({ quality: 93 }).toBuffer();
  } else jpg = await render.photoShoot(o);
  fs.mkdirSync(shotsDir, { recursive: true });
  // A shot of a real piece says so in its name; the rest are of stand-ins.
  const name = `${o.slug}-${Date.now().toString(36)}${o.backdrop === 'none' ? '-cut' : ''}${d.real?.[o.slug]?.some((m) => m.cut) ? '-real' : ''}.jpg`;
  fs.writeFileSync(path.join(shotsDir, name), jpg);
  const { slug, w, h, ss, draft, px, ...how } = o;
  fs.writeFileSync(path.join(shotsDir, name.replace(/\.jpg$/, '.json')), JSON.stringify(how));
  await cutNow(`/shots/${name}`);
  return name;
}
const adDocs = () => load('ad-docs', {});
const ctxNow = () => ({ orders: settings().orders, website: settings().website || d.brand.website, prices, d, docs: adDocs() });
const EDITABLE = ['date', 'time', 'kind', 'format', 'params', 'texts', 'caption', 'status', 'music', 'v', 'look', 'tone', 'lookSeed'];
/** The brand's fonts and colours for everything made. */
function cleanLook(x) {
  const font = (v) => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 60) || undefined : undefined);
  const colors = Object.fromEntries(Object.entries(x.colors ?? {}).filter(([k, v]) => colour(k, null) === k && k[0] !== '#' && /^#[0-9a-f]{6}$/i.test(v)));
  return { ...(font(x.head) ? { head: font(x.head) } : {}), ...(font(x.body) ? { body: font(x.body) } : {}), ...(Object.keys(colors).length ? { colors } : {}) };
}
const designs = () => load('designs', []);
const hookFor = (t, from, to) => bankLine(d.hooks, t, from, to, (x) => !stops(check(x, 'caption', { orders: settings().orders, website: settings().website, prices: null })).length);

const API = {
  'GET state': () => state(),
  'GET winniee': () => ({ ...first.data, ...load('winniee', first.data), products: d.products, real: d.real, fonts: d.fonts, look: d.look, cuts: cutsNow() }),
  // A picture with nothing behind it: made the first time it's wanted.
  'GET cut': async (q) => {
    if (!nobg.fileOf(q.src)) return { src: q.src, why: 'not' };
    // Online, only what was cut on the laptop.
    if (online.ON) return cutsNow()[q.src] ?? { src: q.src, why: 'not' };
    return cutNow(q.src);
  },
  'POST sync': async () => {
    const r = await sync();
    if (r.data) { site = r.data; d = withReal(r.data); prices = knownPrices(d); }
    tell({ type: 'state' });
    return { fresh: r.fresh, error: r.error };
  },
  'POST settings': (b) => {
    const old = load('settings', {});
    const allowed = Object.fromEntries(Object.entries(b).filter(([k]) => k in DEFAULTS));
    if (allowed.mode === 'auto' && !ig.canPublish()) throw new Error('Connect Instagram first');
    if (allowed.look) allowed.look = cleanLook(allowed.look);
    if (allowed.designs) allowed.designs = { on: allowed.designs.on !== false, skip: (allowed.designs.skip ?? []).filter((x) => STYLE_IDS.includes(x)), tone: allowed.designs.tone === 'brand' ? 'brand' : 'own' };
    // What is planned at the old time moves to the new one.
    const was = settings().times;
    save('settings', { ...old, ...allowed });
    if (allowed.times && posts() && toTimes(items, { from: today(), times: settings().times, only: was })) keep();
    handSoon();
    if (allowed.look) d.look = allowed.look;
    tell({ type: 'state' });
    return settings();
  },
  'POST fill': (b) => {
    const from = b.from && b.from > today() ? b.from : today();
    const fu = funnel();
    const made = fill({ from, days: Math.min(62, Number(b.days) || 30), existing: items, d, settings: settings(), now: { date: today(), minutes: minutesNow() }, ...(fu.planByMix ? { weights: weightsFor(fu.mixes[fu.mix]) } : {}) });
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
  // Suggestions, drawn by the app; nothing is kept until one is taken.
  'POST ideas': (b) => ideas({ n: Math.min(24, Number(b.n) || 8), kind: ['post', 'reel', 'story'].includes(b.kind) ? b.kind : null, formatId: format(b.format)?.id ?? null, look: b.look === 'brand' ? 'brand' : design(b.look)?.id ?? null, tone: b.tone === 'brand' ? 'brand' : b.tone === 'own' ? 'own' : null, slug: d.piece(b.slug)?.slug ?? null, date: /^\d{4}-\d\d-\d\d$/.test(b.date ?? '') ? b.date : today(), seed: Number(b.seed) || 0, existing: items, d, settings: settings() }),
  'POST restyle': (b) => {
    const n = restyle({ items, mode: b.mode === 'mix' || design(b.mode) ? b.mode : 'brand', from: today(), d, settings: settings() });
    keep();
    tell({ type: 'state' });
    return { changed: n };
  },
  'POST new': async (b) => {
    let date = b.date ?? today();
    const s = settings();
    // A suggestion that was taken. next: on the first day from there without one of its kind.
    if (b.idea) {
      const x = b.idea, f = format(x.format);
      if (!f?.kinds.includes(x.kind)) throw new Error('That format can’t be that kind of post');
      if (b.next) while (items.some((q) => q.date === date && q.kind === x.kind && q.status !== 'skipped')) date = addDays(date, 1);
      let n = 1;
      while (items.some((q) => q.id === `${date}-${x.kind}-${n}`)) n++;
      const it = create({ id: `${date}-${x.kind}-${n}`, date, time: b.time ?? s.times[x.kind], kind: x.kind, formatId: f.id, d, settings: s, params: x.params && typeof x.params === 'object' ? x.params : {}, pick: { date, day: d.days.find((q) => q.date >= date) } });
      Object.assign(it, { v: Number(x.v) || 0, texts: {}, look: design(x.look)?.id, tone: x.tone === 'brand' ? 'brand' : undefined, lookSeed: Number(x.lookSeed) || undefined, seedId: String(x.id ?? '').slice(0, 40) });
      items.push(it);
      keep();
      tell({ type: 'state' });
      return view(it, s);
    }
    const id = (kind) => { let n = 1; while (items.some((x) => x.id === `${date}-${kind}-${n}`)) n++; return `${date}-${kind}-${n}`; };
    // From one of the owner's designs: its pieces are put in, in order.
    if (b.design) {
      const g = designs().find((x) => x.id === b.design);
      if (!g) throw new Error('Not found');
      let doc = structuredClone(g.doc), params = g.params ?? {};
      for (const [i, slug] of (b.slugs ?? []).entries()) {
        if (!d.piece(slug) || doc.slots[i] === undefined || doc.slots[i] === slug) continue;
        params = swapParams(params, doc.slots[i], slug);
        const r = swap(doc, i, slug, d, hookFor);
        doc = r.doc;
        // Its studio photos are taken again, of the new piece.
        for (const x of r.again) {
          let how = {};
          try { how = JSON.parse(fs.readFileSync(path.join(shotsDir, path.basename(x.src).replace(/\.jpg$/, '.json')), 'utf8')); } catch { /* taken before they remembered */ }
          const src = `/shots/${await takeShot(shootOf({ ...how, slug }))}`;
          for (const sc of doc.scenes) for (const l of [...sc.layers, sc.bg]) if (l?.src === x.src) l.src = src;
        }
      }
      doc = clean(doc, d, SIZES);
      if (params.hook && d.hooks.find((x) => x.id === params.hook)?.product && !doc.slots.includes(d.hooks.find((x) => x.id === params.hook).product)) delete params.hook;
      const it = { id: id(doc.kind), date, time: b.time ?? s.times[doc.kind], kind: doc.kind, format: g.format ?? 'macro', params, texts: {}, caption: g.caption || null, status: 'idea', doc };
      items.push(it);
      keep();
      tell({ type: 'state' });
      return view(it, s);
    }
    if (b.copy) {
      const from = find(b.copy);
      const it = { ...structuredClone(from), id: id(from.kind), date, status: 'idea' };
      for (const k of ['made', 'posted', 'sent', 'tried', 'error', 'opening']) delete it[k];
      items.push(it);
      keep();
      tell({ type: 'state' });
      return view(it, s);
    }
    const f = format(b.format);
    if (!f?.kinds.includes(b.kind)) throw new Error('That format can’t be that kind of post');
    const it = create({ id: id(b.kind), date, time: b.time ?? s.times[b.kind], kind: b.kind, formatId: b.format, d, settings: s, params: b.params ?? {}, pick: { date, day: d.days.find((x) => x.date >= date) } });
    if (design(b.look)) { it.look = b.look; if (b.tone === 'brand') it.tone = 'brand'; }
    items.push(it);
    keep();
    tell({ type: 'state' });
    return view(it, s);
  },
  // The marketing funnel: stages, the mix, the plays (recipes for posts), keywords, profile and paid.
  'GET funnel': () => funnel(),
  'POST funnel': (b) => {
    const f = cleanFunnel(b.funnel);
    save('funnel', f);
    tell({ type: 'funnel' });
    return f;
  },
  'POST funnel-reset': () => { save('funnel', null); tell({ type: 'funnel' }); return funnel(); },
  // A play made into a post in the plan, with the pieces chosen, then opened in the editor.
  'POST funnel-make': (b) => {
    const play = funnel().plays.find((x) => x.id === b.play);
    if (!play) throw Object.assign(new Error('Not found'), { status: 404 });
    if (play.needs?.some((n) => n === 'filmed' || n === 'layout' || n === 'buyer')) throw new Error('This one can’t be made in Charcha yet');
    const s = settings(), kind = KIND_OF[play.kind] ?? 'post', formatId = formatFor(play);
    const slugs = (Array.isArray(b.slugs) ? b.slugs : []).filter((x) => d.piece(x)).slice(0, 4);
    const pieces = slugs.length >= play.pieces ? slugs : [...slugs, ...suggestPieces(play, d, Number(b.seed) || 0).filter((x) => !slugs.includes(x))].slice(0, play.pieces);
    let date = /^\d{4}-\d\d-\d\d$/.test(b.date ?? '') && b.date >= today() ? b.date : today();
    if (b.next) while (items.some((q) => q.date === date && q.kind === kind && q.status !== 'skipped')) date = addDays(date, 1);
    let n = 1;
    while (items.some((q) => q.id === `${date}-${kind}-${n}`)) n++;
    const spec = specFor(play, pieces, d, { orders: s.orders, today: date, seed: Number(b.seed) || 0 });
    const doc = clean(compile({ kind, size: SIZES[kind], scenes: spec.scenes }, d), d, SIZES);
    if (!doc) throw new Error('Couldn’t draw that play');
    const it = create({ id: `${date}-${kind}-${n}`, date, time: b.time ?? s.times[kind], kind, formatId, d, settings: s, pick: { date, day: d.days.find((q) => q.date >= date) } });
    Object.assign(it, { texts: {}, doc, caption: spec.caption || null, funnel: { stage: play.stage, play: play.id } });
    items.push(it);
    keep();
    tell({ type: 'state' });
    return view(it, s);
  },
  'POST item': (b) => {
    const it = find(b.id);
    for (const k of EDITABLE) if (k in (b.patch ?? {})) it[k] = b.patch[k];
    if ('doc' in (b.patch ?? {})) {
      if (b.patch.doc === null) delete it.doc;
      else {
        const doc = clean(b.patch.doc, d, SIZES);
        if (!doc) throw new Error('Couldn’t read that post');
        it.doc = doc;
        it.kind = doc.kind;
      }
    } else if (it.doc && 'kind' in (b.patch ?? {}) && it.doc.kind !== it.kind) it.doc = clean(convert(it.doc, it.kind, SIZES), d, SIZES);
    if (it.status === 'posted' && !it.posted) it.posted = { at: new Date().toISOString(), by: 'hand' };
    if (it.status !== 'posted') delete it.posted;
    if ('status' in (b.patch ?? {}) || 'time' in (b.patch ?? {}) || 'date' in (b.patch ?? {})) { delete it.tried; delete it.error; }
    keep();
    handSoon();
    tell({ type: 'state' });
    return view(it, settings());
  },
  'POST delete': (b) => {
    const it = find(b.id);
    items = items.filter((x) => x !== it);
    keep();
    fs.rmSync(render.dirOf(it), { recursive: true, force: true });
    handSoon();
    tell({ type: 'state' });
    return {};
  },
  'POST make': async (b) => view(await make(b.id), settings()),
  'POST hand-over': async () => { handed.sig = ''; await handOver(); if (handed.error) throw new Error(handed.error); return {}; },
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
    campaigns: ads.campaigns({ d, now: today(), focus: b.focus ?? {}, day: d.days.find((x) => x.date >= today() && daysBetween(today(), x.date) <= 45) }).map((c) => ({ ...c, ads: c.ads.map((a) => ({ ...a, ai: ads.adAi(a, adDocs(), d), keys: Object.fromEntries(ads.AD_SIZES.map(([, z]) => [z, ads.adKey(a, z)])), problems: ads.adProblems(a, ctxNow()) })) })), docs: adDocs(),
    before: ads.beforeSpending(settings(), d), library: ads.LIBRARY,
  }),
  'POST ad-doc': (b) => {
    const all = adDocs(), key = String(b.key ?? '');
    if (!/^[a-z0-9]+-ad-(square|feed|tall)$/.test(key)) throw new Error('Which ad?');
    if (b.doc === null) delete all[key];
    else {
      const doc = clean(b.doc, d, SIZES);
      if (!doc) throw new Error('Couldn’t read that ad');
      all[key] = doc;
    }
    save('ad-docs', Object.fromEntries(Object.entries(all).slice(-240)));
    return { doc: all[key] ?? null };
  },
  'POST ads-zip': async (b) => {
    const list = b.campaigns;
    const bad = list.flatMap((c) => c.ads.flatMap((a) => stops(ads.adProblems(a, ctxNow()))));
    if (bad.length) throw new Error(bad[0].say);
    const jobs = list.flatMap((c) => c.ads.flatMap((a, i) => ads.AD_SIZES.map(([n, size]) => ({ name: `${c.id}/${i + 1}-${a.key}-${n}.jpg`, spec: ads.adSpec(a, size, d, adDocs()) }))));
    for (const j of jobs) await ensure(j.spec.doc);
    const pics = await render.pictures(jobs.map((j) => j.spec));
    return { file: zip([...jobs.map((j, i) => ({ name: j.name, data: pics[i] })), { name: 'ads.csv', data: Buffer.from(ads.csv(list), 'utf8') }]), name: `winniee-ads-${today()}.zip` };
  },
  'POST shoot': async (b) => {
    if (!d.piece(b.slug)) throw new Error('Which piece?');
    const o = shootOf(b);
    await readyToShoot(o.slug);
    if (b.draft && o.backdrop === 'none') return { image: `data:image/png;base64,${(await clearShot({ ...o, px: 620 })).png.toString('base64')}` };
    if (b.draft) return { image: `data:image/jpeg;base64,${(await render.photoShoot({ ...o, w: o.w / 2, h: o.h / 2, ss: 1, draft: true })).toString('base64')}` };
    const name = await takeShot(o);
    return { name, shots: listShots(), cut: nobg.look(`/shots/${name}`, d) };
  },
  // The same photo of another piece: its angle, its light and its cloth.
  'POST shoot-like': async (b) => {
    if (!d.piece(b.slug)) throw new Error('Which piece?');
    const name = path.basename(String(b.src ?? ''));
    let how = {};
    try { how = JSON.parse(fs.readFileSync(path.join(shotsDir, name.replace(/\.jpg$/, '.json')), 'utf8')); } catch { /* taken before they remembered */ }
    return { src: `/shots/${await takeShot(shootOf({ ...how, slug: b.slug }))}` };
  },
  'GET designs': () => designs(),
  'GET new-designs': () => newDesigns.list(),
  'POST design-save': (b) => {
    const doc = clean(b.doc, d, SIZES);
    if (!doc) throw new Error('Couldn’t read that post');
    const list = designs();
    const g = { id: `d${Date.now().toString(36)}`, name: String(b.name ?? '').trim().slice(0, 40) || 'My design', kind: doc.kind, format: format(b.format)?.id, params: b.params && typeof b.params === 'object' ? b.params : {}, caption: String(b.caption ?? '').slice(0, 2200), doc };
    save('designs', [g, ...list].slice(0, 60));
    tell({ type: 'state' });
    return g;
  },
  'POST design-delete': (b) => { save('designs', designs().filter((x) => x.id !== b.id)); tell({ type: 'state' }); return {}; },
  'GET media': () => media.list(),
  'POST media-delete': (b) => {
    if (items.some((it) => it.doc && docFiles(it.doc).includes(b.src)) || designs().some((g) => docFiles(g.doc).includes(b.src))) throw new Error('It’s used in a post');
    media.remove(b.src);
    nobg.remove(b.src);
    return media.list();
  },
  'POST font-delete': (b) => { media.removeFont(b.family); d.fonts = media.fonts(); tell({ type: 'state' }); return d.fonts; },
  'GET cloths': () => render.CLOTHS,
  'POST real-delete': (b) => {
    real.remove(b.slug, b.src);
    d.real = real.list();
    tell({ type: 'state' });
    return d.real;
  },
  'GET shots': () => listShots(),
  'POST shot-delete': (b) => {
    const f = path.basename(b.name);
    if (items.some((it) => it.doc && docFiles(it.doc).includes(`/shots/${f}`))) throw new Error('It’s used in a post');
    for (const x of [f, f.replace(/\.jpg$/, '.json')]) fs.rmSync(path.join(shotsDir, x), { force: true });
    nobg.remove(`/shots/${f}`);
    return listShots();
  },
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
  // Google Drive: where the owner allows it, and everything made so far.
  'POST drive-connect': () => ({ url: drive.signIn() }),
  'POST drive-off': () => { drive.disconnect(); tell({ type: 'state' }); return {}; },
  'POST drive-all': async () => {
    if (!drive.connected()) throw new Error('Google Drive isn’t connected');
    let n = 0;
    for (const it of items.filter((x) => x.made && render.isMade(x, d, settings()))) if (await toDrive(it)) { n++; tell({ type: 'drive', n }); }
    return { kept: n };
  },
  'GET account': async () => (online.ON ? {} : (await ig.account().catch((e) => ({ error: e.message }))) ?? {}),
  ...FLOW_API,
};

/* ------------------------------ http ------------------------------ */

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8' };
const ROOTS = [
  ['/w/images/', path.join(WINNIEE, 'public/images')], ['/t/scripts/render/', path.join(WINNIEE, 'scripts/render')], ['/t/node_modules/three/', path.join(WINNIEE, 'node_modules/three')],
  ['/out/', OUT], ['/shots/', shotsDir], ['/real/', real.REAL], ['/media/', media.MEDIA], ['/fonts-own/', media.FONTS], ['/cloth/', media.CLOTH], ['/nobg/', nobg.NOBG], ['/designs/', toBe.DESIGNS], ['/new/', newDesigns.NEW], ['/', WEB],
];
async function serveFile(url, req, res) {
  const p = decodeURIComponent(url.pathname);
  // A cloth's picture is made the first time it's wanted.
  const c = p.match(/^\/cloth\/(\w+)\.jpg$/)?.[1];
  if (c && !online.ON && render.CLOTHS.includes(c) && !fs.existsSync(path.join(media.CLOTH, `${c}.jpg`))) {
    const jpg = await render.cloth(c).catch((e) => { console.error('[cloth]', e.message); return null; });
    if (jpg) { fs.mkdirSync(media.CLOTH, { recursive: true }); fs.writeFileSync(path.join(media.CLOTH, `${c}.jpg`), jpg); }
  }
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

/** A photo, clip or font, sent as it is: a real one of a piece, or the owner's own for any post. */
async function takeFile(url, req, res) {
  const what = url.pathname.slice(5), slug = url.searchParams.get('slug') ?? '', name = path.basename(url.searchParams.get('name') ?? '');
  const tmp = path.join(os.tmpdir(), `charcha-${process.pid}-${Date.now().toString(36)}${path.extname(name)}`);
  const say = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  try {
    if (what === 'real' && !d.piece(slug)) throw new Error('Which piece?');
    let n = 0;
    const out = fs.createWriteStream(tmp);
    for await (const c of req) {
      if ((n += c.length) > 400e6) throw new Error('Too big');
      if (!out.write(c)) await once(out, 'drain');
    }
    out.end();
    await once(out, 'close');
    if (what === 'media') {
      const m = await media.add(tmp, name);
      // Its cut-out starts at once; the picture can be used meanwhile.
      if (!m.clip) cutNow(m.src);
      return say(200, m);
    }
    if (what === 'font') {
      const family = media.addFont(tmp, name);
      d.fonts = media.fonts();
      tell({ type: 'state' });
      return say(200, { family, fonts: d.fonts });
    }
    const src = await real.add(slug, tmp, name);
    if (!/\.mp4$/.test(src)) cutNow(src);
    d.real = real.list();
    tell({ type: 'state' });
    say(200, d.real);
  } catch (e) {
    say(400, { error: e.message });
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`, ...(online.ON && online.HOST ? [online.HOST] : [])]);
const server = http.createServer(async (req, res) => {
  // Only this laptop's own browser: no other site may call in.
  if (!HOSTS.has(req.headers.host ?? '')) return void res.writeHead(403).end();
  const from = req.headers.origin;
  if (req.method !== 'GET' && req.method !== 'HEAD' && from && !HOSTS.has(from.replace(/^https?:\/\//, ''))) return void res.writeHead(403).end();
  const url = new URL(req.url, `http://localhost:${PORT}`);
  // Online: signed in, and looking only.
  if (online.ON) {
    if (await online.gate(req, res, url)) return;
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(403, { 'content-type': 'application/json' }).end('{"error":"The online copy is for looking. Make and change things on the laptop."}');
  }
  if (req.method === 'POST' && url.pathname.startsWith('/_frames/')) return render.takeFrame(url.pathname.slice(9), req, res);
  if (url.pathname === '/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    res.write(': hi\n\n');
    listeners.add(res);
    req.on('close', () => listeners.delete(res));
    return;
  }
  // Google, saying yes or no.
  if (url.pathname === '/google' && !online.ON) {
    const said = await drive.finish(Object.fromEntries(url.searchParams)).then(() => 'Connected. You can close this.', (e) => e.message);
    tell({ type: 'state' });
    const esc = String(said).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    return void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<meta charset="utf-8"><title>Charcha</title><body style="font:20px system-ui;padding:60px;background:#f4f0e6;color:#302d28">${esc}<p><a href="http://localhost:${PORT}/#setup">Charcha</a>`);
  }
  if (!url.pathname.startsWith('/api/')) return serveFile(url, req, res).catch((e) => { console.error(url.pathname, e.message); if (!res.headersSent) res.writeHead(500).end(); });
  if (req.method === 'GET' && url.pathname === '/api/flow/character-image') return void serveCharacterImage(url, res);
  if (req.method === 'GET' && url.pathname === '/api/flow/hook-video') return void serveHookVideo(url, res);
  if (['GET', 'HEAD'].includes(req.method) && url.pathname === '/api/flow/reel-video') return void serveReelVideo(url, res, req);
  if (req.method === 'GET' && url.pathname === '/api/flow/music-audio') return void serveMusicAudio(url, res);
  if (req.method === 'POST' && ['/api/real', '/api/media', '/api/font'].includes(url.pathname)) return takeFile(url, req, res);
  const fn = API[`${req.method} ${url.pathname.slice(5)}`];
  if (!fn) return void res.writeHead(404).end();
  try {
    let body = Object.fromEntries(url.searchParams);
    if (req.method === 'POST') {
      body = {};
      const parts = [];
      let n = 0;
      const limit = url.pathname === '/api/flow/hooks' ? 35e6 : url.pathname === '/api/flow/character-image' ? 15e6 : 4e6;
      for await (const c of req) {
        if ((n += c.length) > limit) throw new Error('Too big');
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
  if (!process.argv.includes('--open') && !process.argv.includes('--open-flow')) return;
  const u = `http://localhost:${PORT}${process.argv.includes('--open-flow') ? '/flow.html' : ''}`;
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', u], { windowsHide: true, stdio: 'ignore' });
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [u], { stdio: 'ignore' });
}
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Charcha: http://localhost:${PORT}${first.error ? `  (Winniee data from ${d.at.slice(0, 10)}: ${first.error})` : ''}`);
  openBrowser();
});
// Online nothing is cut, made, published or sent: the laptop does that.
if (!online.ON) setTimeout(() => readyCuts().catch((e) => console.error('[cut-outs]', e.message)), 4000).unref();
evenings();
handSoon();
if (posts()) setTimeout(offerReels, 3000).unref();
const timer = online.ON ? null : setInterval(() => tick().catch((e) => console.error('[tick]', e.message)), 60000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { clearInterval(timer); phone.closeHandoff(); engine.close(); await render.closeBrowser(); process.exit(0); });
