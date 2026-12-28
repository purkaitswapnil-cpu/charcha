// Fills a stretch of days with ideas: which format, which pieces, which hook, at what time.
// Ideas only; pictures are made later (see render.mjs). Same inputs, same plan. Fairness, campaign
// nudges and hook resting follow the site's own planner (taarini/scripts/social/planner.mjs).
import { hash } from '../web/shared/data.js';
import { addDays, daysBetween, range, toMinutes, weekday } from '../web/shared/dates.js';
import { FORMATS, build, create, format, problemsIn } from '../web/shared/formats.js';
import { check, stops } from '../web/shared/rules.js';
import { STYLES, style, suggest } from '../web/shared/styles.js';

/** Which weekdays (0 = Sunday) get a kind, for a number per week. Evenings before and at the weekend first. */
const SPREAD = { reel: [2, 4, 6, 0, 5, 3, 1], post: [1, 3, 5, 0, 2, 4, 6], story: [1, 2, 4, 5, 0, 3, 6] };
const onDay = (kind, perWeek, day) => SPREAD[kind].slice(0, perWeek).includes(day);

/** How often each kind of content should come round. */
export const WEIGHTS = { find: 30, show: 30, help: 18, play: 14, hint: 5, date: 3 };

export const DEFAULTS = {
  orders: 'closed', mode: 'approve', paused: false, website: '', handle: '', bio: '', look: {},
  perWeek: { reel: 4, post: 3, story: 5 }, times: { reel: '19:30', post: '13:00', story: '10:00' },
  hinglish: true, styles: { find: true, show: true, help: true, play: true, hint: true, date: true },
  designs: { on: true, skip: [], tone: 'own' }, drive: true,
};
/** A design style for an item: one that suits it and has rested. list: the styles of what is planned, in order. */
function dress(item, d, settings, list) {
  const g = settings.designs ?? DEFAULTS.designs;
  if (!g.on) return item;
  const look = suggest({ seed: item.id, format: item.format, kind: item.kind, pieces: build(item, d, settings).slugs.map(d.piece), list, skip: g.skip ?? [] });
  if (look) { item.look = look; if (g.tone === 'brand') item.tone = 'brand'; list.push(look); }
  return item;
}
const inOrder = (items) => [...items].sort((a, b) => a.date.localeCompare(b.date) || toMinutes(a.time) - toMinutes(b.time)).map((x) => x.doc?.style?.look ?? x.look ?? null);

/** What has been used, and when, from items already planned or posted. */
function memory(items, d, settings) {
  const pieces = new Map(), formats = new Map(), pillars = [], hooks = new Map(), templates = new Map(), titles = new Map();
  const later = (m, k, date) => { if (!m.has(k) || m.get(k) < date) m.set(k, date); };
  const note = (it) => {
    const spec = build(it, d, settings);
    for (const s of spec.slugs) later(pieces, s, it.date);
    later(formats, `${it.kind}:${it.format}`, it.date);
    pillars.push({ date: it.date, kind: it.kind, pillar: format(it.format).pillar });
    if (it.params.hook) {
      later(hooks, it.params.hook, it.date);
      const h = d.hooks.find((x) => x.id === it.params.hook);
      if (h) later(templates, h.template, it.date);
    }
    if (spec.texts.title) later(titles, spec.texts.title, it.date);
  };
  items.forEach(note);
  return { pieces, formats, pillars, hooks, templates, titles, note };
}

const since = (map, key, date) => (map.has(key) ? Math.abs(daysBetween(map.get(key), date)) : 365);

/** A true on-screen hook for a piece: rested words first, a template at most weekly, no shopping words while closed. */
export function pickHook(d, mem, { slug, date, campaign, settings, seed, worn, still }) {
  const ctx = { orders: settings.orders, website: settings.website, prices: null };
  const pool = d.hooks.filter((h) => h.screen && h.fits === 'any' && h.template !== 'price-guess' && !(worn && /zoom|inside|look-/.test(h.template)) && !(still && /^(watch|wait|stop scrolling)/i.test(h.text)) && (h.product === slug || h.product === null) && (h.campaign === null || h.campaign === campaign?.id) && (settings.hinglish || h.lang === 'en') && !stops(check(h.text, 'caption', ctx)).length);
  const score = (h) => {
    const gap = Math.min(since(mem.hooks, h.id, date), since(mem.titles, h.text, date)), t = since(mem.templates, h.template, date);
    // Buyers are mostly men choosing for her, so lines that tell the reader to wear it come last.
    return (gap < 60 ? gap - 100 : 0) - (t < 7 ? 4 - t / 2 : 0) + (h.campaign ? (campaign?.hooks?.gift ? 2 : -3) : 0) + (h.product ? 3 : 0) - (h.trigger === 'proof' ? 1.5 : 0) - (/\b(wear|outfit|your (kurta|saree|look))\b/i.test(h.text) ? 2 : 0) - (h.lang === 'en' ? 0 : 0.6) + (hash(seed + h.id) % 1000) / 1000;
  };
  return pool.length ? pool.reduce((a, b) => (score(b) > score(a) ? b : a)).id : undefined;
}

/** Items for each day from `from`, leaving days and kinds that already have one alone. */
export function fill({ from, days, existing = [], d, settings, now = null, weights = WEIGHTS }) {
  const s = { ...DEFAULTS, ...settings };
  // How much of each kind of content to aim for: the usual mix, or the one the Funnel screen sets.
  const sumW = Object.values(weights).reduce((a, b) => a + (Number(b) || 0), 0) || 100;
  const items = [...existing];
  const mem = memory(items, d, s);
  const made = [], looks = inOrder(existing);
  for (const date of range(from, days)) {
    const campaign = d.campaigns.filter((c) => c.start <= date && date <= c.end).sort((a, b) => b.priority - a.priority)[0] ?? null;
    const day = d.days.find((x) => x.date >= date && daysBetween(date, x.date) <= 21) ?? null;
    for (const kind of ['post', 'reel', 'story']) {
      if (!onDay(kind, s.perWeek[kind] ?? 0, weekday(date))) continue;
      if (items.some((x) => x.date === date && x.kind === kind)) continue;
      // Nothing is planned for a time that has already gone.
      if (now && date === now.date && toMinutes(s.times[kind]) <= now.minutes) continue;
      const id = `${date}-${kind}`;
      const choose = () => {
        const reminder = day && [14, 7, 3, 1].includes(daysBetween(date, day.date)) && s.styles.date;
        const recent = mem.pillars.filter((p) => Math.abs(daysBetween(p.date, date)) <= 14);
        const pool = FORMATS.filter((f) => f.kinds.includes(kind) && s.styles[f.pillar] && (f.id !== 'date' || reminder));
        const score = (f) => {
          const target = (Number(weights[f.pillar]) || 0) / sumW;
          const share = recent.length ? recent.filter((p) => p.pillar === f.pillar).length / recent.length : 0;
          const same = mem.pillars.some((p) => p.pillar === f.pillar && Math.abs(daysBetween(p.date, date)) <= 1 && p.kind === kind);
          const gap = Math.min(30, since(mem.formats, `${kind}:${f.id}`, date));
          const anyKind = Math.min(...FORMATS.filter((x) => x.id === f.id).flatMap(() => ['post', 'reel', 'story'].map((k) => since(mem.formats, `${k}:${f.id}`, date))));
          const gifting = (campaign?.hooks?.gift || day) && f.pillar === 'find' ? 4 : 0;
          return (f.id === 'date' ? 100 : 0) + gap + (target - share) * 40 - (same ? 8 : 0) - (anyKind < 2 ? 10 : 0) + gifting + (hash(id + f.id) % 100) / 20;
        };
        return pool.reduce((a, b) => (score(b) > score(a) ? b : a));
      };
      const f = choose();
      const freshness = (slug) => Math.min(60, since(mem.pieces, slug, date));
      const freshest = (seed) => {
        const tags = new Set(campaign?.productTags ?? []);
        const rank = (p) => freshness(p.slug) + Math.min(3, [p.category, ...p.styles, ...p.tags].filter((t) => tags.has(t)).length) * 1.5 + (hash(seed + p.slug) % 100) / 50;
        return d.ours.reduce((a, b) => (rank(b) > rank(a) ? b : a)).slug;
      };
      const item = create({
        id, date, time: s.times[kind], kind, formatId: f.id, d, settings: s,
        pick: { freshness, freshest, rest: (title) => since(mem.titles, title, date), day, hookFor: (slug, seed, worn) => pickHook(d, mem, { slug, date, campaign, settings: s, seed, worn, still: kind !== 'reel' }) },
      });
      item.campaign = campaign?.id ?? null;
      // The same headline shouldn't come round within three weeks: try other wordings.
      for (let n = 1; n < 9; n++) {
        const title = build(item, d, s).texts.title;
        if (!title || since(mem.titles, title, date) >= 21) break;
        item.v = n;
      }
      dress(item, d, s, looks);
      items.push(item);
      made.push(item);
      mem.note(item);
    }
  }
  return made;
}

/**
 * Suggestions: posts, reels and stories ready to make, as asked for or as suits. kind, formatId, look and slug are the
 * owner's choices where there are any (look 'brand': Winniee's own); everything else is chosen. Nothing is saved.
 */
export function ideas({ n = 8, kind = null, formatId = null, look = null, tone = null, slug = null, date, seed = 0, existing = [], d, settings }) {
  const s = { ...DEFAULTS, ...settings }, mem = memory(existing, d, s), looks = inOrder(existing), out = [], ctx = { orders: s.orders, website: s.website || d.brand.website, prices: null };
  const day = d.days.find((x) => x.date >= date) ?? null, skip = s.designs?.skip ?? [];
  const titles = new Set(), used = new Map();
  for (let i = 0, tries = 0; out.length < n && tries < n * 8; i++, tries++) {
    const id = `idea-${seed}-${i}`, k = kind ?? ['reel', 'post', 'reel', 'story', 'post', 'reel', 'post', 'story'][out.length % 8];
    const pool = FORMATS.filter((f) => f.kinds.includes(k) && (formatId ? f.id === formatId : s.styles[f.pillar]) && (f.id !== 'date' || day) && (!slug || formatId || f.fields.some((x) => x.type === 'piece')) && !(slug && f.id === 'guess' && !d.piece(slug)?.price));
    if (!pool.length) { if (kind || !formatId) break; continue; }
    const f = pool.reduce((a, b) => { const v = (x) => Math.min(30, since(mem.formats, `${k}:${x.id}`, date)) * 0.4 - (used.get(x.id) ?? 0) * 14 + (hash(id + x.id) % 100) / 8; return v(b) > v(a) ? b : a; });
    const freshness = (x) => Math.min(60, since(mem.pieces, x, date)), freshest = (q) => slug ?? d.ours.reduce((a, b) => (freshness(b.slug) + (hash(q + b.slug + seed) % 100) / 4 > freshness(a.slug) + (hash(q + a.slug + seed) % 100) / 4 ? b : a)).slug;
    const params = slug ? Object.fromEntries(f.fields.filter((x) => x.type === 'piece' && x.key !== 'b').map((x) => [x.key, slug])) : {};
    let item;
    try { item = create({ id, date, time: s.times[k], kind: k, formatId: f.id, d, settings: s, params, pick: { date, freshness, freshest, rest: (t) => since(mem.titles, t, date), day, hookFor: (x, q, worn) => pickHook(d, mem, { slug: x, date, campaign: null, settings: s, seed: q, worn, still: k !== 'reel' }) } }); } catch { continue; }
    item.v = hash(`${seed}v${i}`) % 7;
    let spec = build(item, d, s);
    for (let v = 0; v < 6 && spec.texts.title && titles.has(spec.texts.title); v++) { item.v += 1; spec = build(item, d, s); }
    if (stops(problemsIn(spec, d, ctx)).length) continue;
    titles.add(spec.texts.title);
    used.set(f.id, (used.get(f.id) ?? 0) + 1);
    if (look && look !== 'brand') item.look = style(look)?.id;
    else if (!look) { const own = suggest({ seed: id, format: f.id, kind: k, pieces: spec.slugs.map(d.piece), list: looks, skip }); if (own) { item.look = own; looks.push(own); } }
    if (item.look && (tone ?? s.designs?.tone) === 'brand') item.tone = 'brand';
    item.lookSeed = item.look ? hash(`${seed}l${i}`) % 900 : undefined;
    for (const p of spec.slugs) mem.pieces.set(p, date);
    if (item.params.hook) mem.hooks.set(item.params.hook, date);
    if (spec.texts.title) mem.titles.set(spec.texts.title, date);
    out.push(item);
  }
  return out;
}
/** New styles for what is planned and not yet touched: a mix, one style, or Winniee's own. The opening nine stay as they are. */
export function restyle({ items, mode, from, d, settings }) {
  const s = { ...DEFAULTS, ...settings }, looks = [];
  let n = 0;
  for (const it of [...items].sort((a, b) => a.date.localeCompare(b.date) || toMinutes(a.time) - toMinutes(b.time))) {
    if (it.date < from || it.status !== 'idea' || it.doc || it.opening) { looks.push(it.doc?.style?.look ?? it.look ?? null); continue; }
    delete it.look;
    delete it.tone;
    if (mode === 'mix') dress(it, d, { ...s, designs: { ...s.designs, on: true } }, looks);
    else { if (style(mode)) { it.look = mode; if (s.designs?.tone === 'brand') it.tone = 'brand'; } looks.push(it.look ?? null); }
    n++;
  }
  return n;
}
export const STYLE_IDS = STYLES.map((x) => x.id);

/** What the owner asked for (28 Dec 2026), set when the server that posts is connected: a reel at 7:00 pm and a post at 7:30 pm, every day. */
export const EVENINGS = { perWeek: { reel: 7, post: 7 }, times: { reel: '19:00', post: '19:30' } };
/** Gives each day's reel and post their time. What is posted, the opening nine and a second one on a day stay as they are. Returns how many moved. */
export function toTimes(items, { from, times, only = null }) {
  let n = 0;
  const seen = new Set();
  for (const it of [...items].sort((a, b) => toMinutes(a.time) - toMinutes(b.time))) {
    const k = `${it.date}:${it.kind}`;
    if (it.date < from || !times[it.kind] || it.opening || ['posted', 'skipped'].includes(it.status) || seen.has(k)) continue;
    seen.add(k);
    if (it.time === times[it.kind] || (only && it.time !== only[it.kind])) continue;
    it.time = times[it.kind];
    n++;
  }
  return n;
}

/** Problems that would stop an item going out. */
export function problems(item, d, settings, prices) {
  const spec = build(item, d, settings);
  const ctx = { orders: settings.orders, website: settings.website || d.brand.website, prices };
  return problemsIn(spec, d, ctx);
}

/** The first nine for a new account: what visitors see on the profile before anything else. */
export const OPENING = [
  ['post', 'how'], ['reel', 'chat'], ['post', 'finder'], ['reel', 'macro'], ['post', 'look'], ['reel', 'her'], ['post', 'budget'], ['reel', 'which'], ['post', 'card'],
];
export function opening({ from, d, settings, existing = [] }) {
  const s = { ...DEFAULTS, ...settings };
  const mem = memory(existing, d, s);
  return OPENING.map(([kind, formatId], i) => {
    const date = addDays(from, Math.floor(i / 3));
    const id = `open-${i + 1}-${from}`;
    const freshness = (slug) => Math.min(60, since(mem.pieces, slug, date));
    const freshest = (seed) => d.ours.reduce((a, b) => (freshness(b.slug) + (hash(seed + b.slug) % 100) / 50 > freshness(a.slug) + (hash(seed + a.slug) % 100) / 50 ? b : a)).slug;
    const item = create({ id, date, time: ['10:00', '13:00', '19:30'][i % 3], kind, formatId, d, settings: s, pick: { freshness, freshest, hookFor: (slug, seed, worn) => pickHook(d, mem, { slug, date, campaign: null, settings: s, seed, worn, still: kind !== 'reel' }) } });
    item.opening = true;
    mem.note(item);
    return item;
  });
}
