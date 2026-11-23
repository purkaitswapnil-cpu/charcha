// Fills a stretch of days with ideas: which format, which pieces, which hook, at what time.
// Ideas only; pictures are made later (see render.mjs). Same inputs, same plan. Fairness, campaign
// nudges and hook resting follow the site's own planner (taarini/scripts/social/planner.mjs).
import { hash } from '../web/shared/data.js';
import { addDays, daysBetween, range, toMinutes, weekday } from '../web/shared/dates.js';
import { FORMATS, build, create, format, problemsIn } from '../web/shared/formats.js';
import { check, stops } from '../web/shared/rules.js';

/** Which weekdays (0 = Sunday) get a kind, for a number per week. Evenings before and at the weekend first. */
const SPREAD = { reel: [2, 4, 6, 0, 5, 3, 1], post: [1, 3, 5, 0, 2, 4, 6], story: [1, 2, 4, 5, 0, 3, 6] };
const onDay = (kind, perWeek, day) => SPREAD[kind].slice(0, perWeek).includes(day);

/** How often each kind of content should come round. */
export const WEIGHTS = { find: 30, show: 30, help: 18, play: 14, hint: 5, date: 3 };

export const DEFAULTS = {
  orders: 'closed', mode: 'approve', paused: false, website: '', handle: '', bio: '', look: {},
  perWeek: { reel: 4, post: 3, story: 5 }, times: { reel: '19:30', post: '13:00', story: '10:00' },
  hinglish: true, styles: { find: true, show: true, help: true, play: true, hint: true, date: true },
};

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
export function fill({ from, days, existing = [], d, settings, now = null }) {
  const s = { ...DEFAULTS, ...settings };
  const items = [...existing];
  const mem = memory(items, d, s);
  const made = [];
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
          const target = WEIGHTS[f.pillar] / 100;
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
        return d.live.reduce((a, b) => (rank(b) > rank(a) ? b : a)).slug;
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
      items.push(item);
      made.push(item);
      mem.note(item);
    }
  }
  return made;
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
    const freshest = (seed) => d.live.reduce((a, b) => (freshness(b.slug) + (hash(seed + b.slug) % 100) / 50 > freshness(a.slug) + (hash(seed + a.slug) % 100) / 50 ? b : a)).slug;
    const item = create({ id, date, time: ['10:00', '13:00', '19:30'][i % 3], kind, formatId, d, settings: s, pick: { freshness, freshest, hookFor: (slug, seed, worn) => pickHook(d, mem, { slug, date, campaign: null, settings: s, seed, worn, still: kind !== 'reel' }) } });
    item.opening = true;
    mem.note(item);
    return item;
  });
}
