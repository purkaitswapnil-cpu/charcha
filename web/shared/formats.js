// Every kind of post Charcha can make. A format turns a few choices (which piece, who it's for)
// into words, a caption and scenes to draw. Words come from the catalogue, the gift lines, the
// hook bank and the lines below; nothing else. Works in the browser and in Node.
import { hasPrice, hash, inr, noSize, pickBy, priced } from './data.js';
import { addDays, dayMonthLong, daysBetween, orderBy } from './dates.js';
import { check } from './rules.js';
import { alts, compile, say, shown, showsDesign, usesModel, words } from './doc.js';

export const SIZES = { post: [1080, 1350], story: [1080, 1920], reel: [1080, 1920], 'ad-square': [1080, 1080], 'ad-feed': [1080, 1350], 'ad-tall': [1080, 1920] };
export const PILLARS = { find: 'Gift ideas', show: 'Pieces', help: 'Help', play: 'Play', hint: 'Hints', date: 'Dates' };
const THEMES = ['parchment', 'sage', 'champagne', 'forest'];

/* ------------------------------ words ------------------------------ */

const WHO = {
  wife: ['For your wife.', 'She remembers every date. Your turn.', 'For the one you come home to.'],
  girlfriend: ['For your girlfriend.', 'Better than another bouquet.', 'For her, from you.'],
  sister: ['For your sister.', 'For the one who knows all your secrets.', 'Sister, sorted.'],
  mother: ['For Ma.', 'For Ma, who never asks.', 'For the one who packed your tiffin.'],
  friend: ['For your best friend.', 'For the friend who feels like family.', 'For your person.'],
};
const WHEN = {
  birthday: ['Her birthday is coming.', 'Birthday gift, sorted.', 'Birthday in a week?'],
  anniversary: ['Anniversary coming up?', 'Another year of her.', 'Don’t forget it this year.'],
  festival: ['Festive gift, sorted.', 'Not another box of sweets.'],
  'just-because': ['No occasion needed.', 'Just because.', 'A gift for no reason.'],
  sorry: ['Say sorry properly.', 'You were wrong. Start here.', 'Sorry, but better.'],
};
const STUCK = ['What do I get her?', 'She said “nothing”. Get her this.', 'No idea what to get her?', 'Gifting her? Start here.'];
/** What picks between wordings: the item, and how often it has been shuffled. */
const v = (it) => `${it.seedId ?? it.id}~${it.v ?? 0}`;
/** The gift finder's picks, the rested ones first, best first among equals. */
const rested = (slugs, ctx, n) => [...slugs].map((s, i) => ({ s, r: Math.min(21, ctx.freshness(s)) - i * 1.5 })).sort((a, b) => b.r - a.r).slice(0, n).map((x) => x.s);
const PARTNER = ['wife', 'girlfriend'];
const WHO_TAG = { wife: '#GiftsForWife', girlfriend: '#GiftsForGirlfriend', sister: '#GiftsForSister', mother: '#GiftsForMom', friend: '#GiftsForHer' };
const CAT_TAG = { earrings: '#Earrings', necklaces: '#Necklaces', 'bracelets-and-bangles': '#Bangles', anklets: '#Anklets' };
export const CAT_WORD = { earrings: 'earrings', necklaces: 'necklace', 'bracelets-and-bangles': 'bracelet', anklets: 'anklet' };

const tags = (...list) => [...new Set(['#Winniee', '#ResinJewellery', ...list.filter(Boolean), '#DesignedInIndia'])].slice(0, 5).join(' ');
const lines = (...parts) => parts.flat().filter((x) => x !== null && x !== undefined && x !== false).join('\n');
const boxLine = (d) => (d.commerce.giftBox ? 'In a Winniee gift box, with your note. No prices inside.' : 'With your note, and no prices inside.');

/** What to ask for at the end. Nothing sells while orders are closed, and there is no bio link without a domain. */
export function cta(ctx, closed = 'Follow for launch day.') {
  if (ctx.settings.orders !== 'open') return closed;
  return ctx.website ? 'Shop: link in bio.' : 'Message us the name of the piece.';
}
const endScene = (ctx, text) => ({ scene: 'end', theme: 'forest', text: text ?? (ctx.settings.orders === 'open' ? (ctx.website ? 'Link in bio' : 'Message us the name') : 'Follow for launch day'), tagline: ctx.d.brand.tagline });

const recipientLabel = (d, id) => d.gifting.recipients.find((r) => r.id === id)?.label ?? '';
const budgetMax = (d, id) => d.gifting.budgets.find((b) => b.id === id)?.max ?? null;
const budgetLabel = (d, id) => (budgetMax(d, id) ? `Under ${inr(budgetMax(d, id))}` : '');
const theme = (item, n = 0) => item.params.theme ?? THEMES[(hash(item.seedId ?? item.id) + n) % 3];
const hookText = (item, d, fallback) => d.hooks.find((h) => h.id === item.params.hook)?.text ?? fallback;
const meaning = (p) => (p.facts.meaning && !/paint/i.test(p.facts.meaning) ? p.facts.meaning : p.description[0].split(/(?<=\.)\s/)[0]);
const pieceScene = (p, o = {}) => ({ scene: 'piece', slug: p.slug, text: p.name, sub: p.gift, price: hasPrice(p) ? inr(p.price) : '', ...o });

/* ------------------------------ formats ------------------------------ */

const F = [];
const add = (f) => F.push(f);

add({
  id: 'finder', name: 'Gift finder', pillar: 'find', kinds: ['post', 'reel', 'story'],
  fields: [{ key: 'recipient', type: 'recipient' }, { key: 'occasion', type: 'occasion' }, { key: 'budget', type: 'budget' }, { key: 'slugs', type: 'pieces', max: 4 }],
  start: (seed, d, ctx) => {
    const recipient = pickBy(d.gifting.recipients, `${seed}r`).id;
    const fits = d.gifting.occasions.filter((o) => o.id !== 'festival' && (PARTNER.includes(recipient) || !['anniversary', 'sorry'].includes(o.id)));
    const occasion = ctx.occasion ?? pickBy(fits, `${seed}o`).id;
    const budget = pickBy(d.gifting.budgets.filter((b) => b.max), `${seed}b`).id;
    return { recipient, occasion, budget, slugs: rested(picksUnder(d, recipient, occasion, budget), ctx, 3) };
  },
  texts: (it, d) => {
    const who = WHO[it.params.recipient] ?? [];
    const title = pickBy([...WHEN[it.params.occasion] ?? [], ...who, ...STUCK], v(it));
    const to = it.params.recipient === 'mother' ? 'Ma' : `your ${recipientLabel(d, it.params.recipient).toLowerCase()}`;
    return { title, sub: [!who.includes(title) && it.params.recipient && `For ${to}`, budgetLabel(d, it.params.budget)].filter(Boolean).join(' · ') };
  },
  scenes: (it, t, d, ctx, kind) => {
    const ps = it.params.slugs.map(d.piece).filter(Boolean);
    if (kind === 'story') return [{ scene: 'grid', theme: theme(it), text: t.title, sub: t.sub, pieces: ps.slice(0, 4).map((p) => p.slug), prices: true }];
    if (kind === 'reel') return [
      { scene: 'title', theme: theme(it), text: t.title, sub: t.sub, pieces: ps.map((p) => p.slug), beats: 4 },
      ...ps.map((p, i) => pieceScene(p, { theme: theme(it, i), n: i + 1, beats: 4 })),
      { scene: 'box', theme: 'champagne', slug: ps[0].slug, text: 'Boxed. With your note.', beats: 4 }, { ...endScene(ctx), beats: 4 },
    ];
    return [
      { scene: 'title', theme: theme(it), text: t.title, sub: t.sub, pieces: ps.map((p) => p.slug), swipe: true },
      ...ps.map((p, i) => pieceScene(p, { theme: theme(it, i + 1), n: i + 1 })),
      { scene: 'list', theme: 'forest', text: 'How it reaches her', items: ['In a gift box', 'With your note', 'No prices inside'] },
    ];
  },
  caption: (it, t, d, ctx) => {
    const ps = it.params.slugs.map(d.piece).filter(Boolean);
    return lines(t.title, '', ps.map((p, i) => `${i + 1}. ${priced(p)}. ${p.gift}`), '', boxLine(d), '', cta(ctx, 'Save this. You’ll need it.'), '', tags(WHO_TAG[it.params.recipient], '#GiftIdeas'));
  },
});

add({
  id: 'budget', name: 'Under a price', pillar: 'find', kinds: ['post', 'reel', 'story'],
  fields: [{ key: 'budget', type: 'budget' }, { key: 'slugs', type: 'pieces', max: 4 }],
  start: (seed, d, ctx) => {
    const budget = pickBy(d.gifting.budgets.filter((b) => b.max), `${seed}b`).id;
    const max = budgetMax(d, budget);
    const pool = [...d.forSale.filter((p) => p.price < max)].sort((a, b) => ctx.freshness(b.slug) - ctx.freshness(a.slug) || hash(seed + a.slug) - hash(seed + b.slug));
    const slugs = [];
    for (const p of pool) if (slugs.length < 4 && !slugs.some((s) => d.piece(s).category === p.category)) slugs.push(p.slug);
    for (const p of pool) if (slugs.length < 4 && !slugs.includes(p.slug)) slugs.push(p.slug);
    return { budget, slugs };
  },
  texts: (it, d) => {
    const u = `under ${inr(budgetMax(d, it.params.budget) ?? 999)}`;
    return { title: pickBy([`Gifts ${u}.`, `${it.params.slugs.length} gifts ${u}.`, `For her, ${u}.`, `Good gifts, ${u}.`], v(it)), sub: '' };
  },
  scenes: (it, t, d, ctx, kind) => {
    const ps = it.params.slugs.map(d.piece).filter(Boolean);
    if (kind === 'reel') return [
      { scene: 'grid', theme: theme(it), text: t.title, pieces: ps.map((p) => p.slug), beats: 4 },
      ...ps.map((p, i) => pieceScene(p, { theme: theme(it, i), beats: 3 })), { ...endScene(ctx), beats: 4 },
    ];
    const grid = { scene: 'grid', theme: theme(it), text: t.title, sub: t.sub, pieces: ps.map((p) => p.slug), prices: true };
    return kind === 'story' ? [grid] : [{ ...grid, swipe: true }, ...ps.map((p, i) => pieceScene(p, { theme: theme(it, i + 1) }))];
  },
  caption: (it, t, d, ctx) => lines(t.title, '', it.params.slugs.map(d.piece).filter(Boolean).map((p) => `• ${priced(p)}`), '', boxLine(d), '', cta(ctx, 'Save this for later.'), '', tags('#GiftsForHer', '#GiftIdeas')),
});

add({
  id: 'her', name: 'On her', pillar: 'show', kinds: ['post', 'reel', 'story'], ai: true,
  fields: [{ key: 'slug', type: 'piece' }, { key: 'hook', type: 'hook' }],
  start: (seed, d, ctx) => ({ slug: ctx.freshest(seed), hook: ctx.hookFor?.(ctx.freshest(seed), seed, true) }),
  texts: (it, d) => ({ title: hookText(it, d, d.piece(it.params.slug).gift), sub: priced(d.piece(it.params.slug)) }),
  scenes: (it, t, d, ctx, kind) => {
    const p = d.piece(it.params.slug);
    if (kind === 'story') return [{ scene: 'her', slug: p.slug, text: t.title, sub: t.sub }];
    if (kind === 'reel') return [
      { scene: 'her', slug: p.slug, text: t.title, zoom: true, beats: 6 },
      { scene: 'photo', slug: p.slug, photo: 'detail', sub: p.name, beats: 4 },
      pieceScene(p, { theme: theme(it), beats: 4 }), { ...endScene(ctx), beats: 4 },
    ];
    return [{ scene: 'her', slug: p.slug, text: t.title, swipe: true }, { scene: 'photo', slug: p.slug, photo: 'detail', text: p.short }, pieceScene(p, { theme: theme(it) })];
  },
  caption: (it, t, d, ctx) => { const p = d.piece(it.params.slug); return lines(t.title, '', `${priced(p)}. ${p.short}`, '', cta(ctx), '', tags(CAT_TAG[p.category], '#GiftsForHer')); },
});

add({
  id: 'macro', name: 'Close up', pillar: 'show', kinds: ['post', 'reel', 'story'],
  fields: [{ key: 'slug', type: 'piece' }, { key: 'hook', type: 'hook' }],
  start: (seed, d, ctx) => ({ slug: ctx.freshest(seed), hook: ctx.hookFor?.(ctx.freshest(seed), seed) }),
  texts: (it, d) => ({ title: hookText(it, d, d.piece(it.params.slug).gift), sub: priced(d.piece(it.params.slug)) }),
  scenes: (it, t, d, ctx, kind) => {
    const p = d.piece(it.params.slug);
    if (kind === 'story') return [{ scene: 'photo', slug: p.slug, photo: 'detail', text: t.title, sub: t.sub }];
    if (kind === 'reel') return [
      { scene: 'turn', slug: p.slug, cam: 'macro', text: t.title, beats: 6 },
      { scene: 'turn', slug: p.slug, cam: 'sweep', sub: p.name, price: hasPrice(p) ? inr(p.price) : '', beats: 6 },
      { ...endScene(ctx), beats: 4 },
    ];
    return [{ scene: 'photo', slug: p.slug, photo: 'detail', text: t.title, swipe: true }, { scene: 'photo', slug: p.slug, photo: 'styled' }, pieceScene(p, { theme: theme(it) })];
  },
  caption: (it, t, d, ctx) => { const p = d.piece(it.params.slug); return lines(t.title, '', `${priced(p)}. ${p.description[0]}`, '', cta(ctx), '', tags(CAT_TAG[p.category], '#ResinArt')); },
});

add({
  id: 'story', name: 'What it means', pillar: 'show', kinds: ['post'],
  fields: [{ key: 'slug', type: 'piece' }],
  start: (seed, d, ctx) => ({ slug: ctx.freshest(seed) }),
  texts: (it, d) => { const p = d.piece(it.params.slug); return { title: meaning(p), line: p.description[0].split(/(?<=\.)\s/).slice(1).find((x) => x.length < 95) ?? p.short }; },
  scenes: (it, t, d) => {
    const p = d.piece(it.params.slug);
    return [{ scene: 'title', theme: theme(it), text: t.title, pieces: [p.slug], swipe: true }, { scene: 'photo', slug: p.slug, photo: 'detail', text: t.line }, pieceScene(p, { theme: theme(it, 1) })];
  },
  caption: (it, t, d, ctx) => { const p = d.piece(it.params.slug); return lines(p.description[0], '', priced(p), '', cta(ctx), '', tags(CAT_TAG[p.category], '#ResinArt')); },
});

add({
  id: 'look', name: 'A look', pillar: 'show', kinds: ['post', 'reel'],
  fields: [{ key: 'look', type: 'look' }],
  start: (seed, d, ctx) => ({ look: [...d.looks].sort((a, b) => ctx.rest(`The ${b.name} look.`) - ctx.rest(`The ${a.name} look.`) || hash(seed + a.slug) - hash(seed + b.slug))[0].slug }),
  texts: (it, d) => { const l = d.look(it.params.look); return { title: `The ${l.name} look.`, sub: `${l.pieces.length} pieces · ${inr(l.total)}` }; },
  scenes: (it, t, d, ctx, kind) => {
    const ps = d.look(it.params.look).pieces.map(d.piece);
    const all = { scene: 'look', theme: theme(it), text: t.title, sub: t.sub, pieces: ps.map((p) => p.slug) };
    if (kind === 'reel') return [{ ...all, build: true, beats: ps.length + 4 }, ...ps.slice(0, 3).map((p, i) => pieceScene(p, { theme: theme(it, i + 1), beats: 3 })), { ...endScene(ctx), beats: 4 }];
    return [{ ...all, swipe: true }, ...ps.map((p, i) => pieceScene(p, { theme: theme(it, i + 1) }))];
  },
  caption: (it, t, d, ctx) => { const l = d.look(it.params.look); return lines(`${t.title} ${l.pieces.length} pieces, ${inr(l.total)} together.`, '', l.pieces.map((s) => `• ${priced(d.piece(s))}`), '', cta(ctx, 'Which one first?'), '', tags('#JewelleryLook', '#GiftsForHer')); },
});

add({
  id: 'which', name: 'This or that', pillar: 'play', kinds: ['post', 'reel', 'story'],
  fields: [{ key: 'a', type: 'piece' }, { key: 'b', type: 'piece' }],
  start: (seed, d, ctx) => {
    const a = ctx.freshest(seed);
    const pool = d.ours.filter((p) => p.slug !== a && p.category === d.piece(a).category);
    return { a, b: [...pool].sort((x, y) => ctx.freshness(y.slug) - ctx.freshness(x.slug) || hash(seed + x.slug) - hash(seed + y.slug))[0].slug };
  },
  texts: (it) => ({ title: pickBy(['Which one would she pick?', 'Pick one for her.', 'Which one is her?', 'A or B for her?', 'Only one. Which?', 'Her pick: A or B?'], v(it)) }),
  scenes: (it, t, d, ctx, kind) => {
    const { a, b } = it.params;
    const v = { scene: 'versus', a, b, text: t.title };
    if (kind === 'story') return [{ ...v, sticker: 'low' }];
    if (kind === 'reel') return [{ ...v, beats: 4 }, pieceScene(d.piece(a), { theme: 'sage', letter: 'A', beats: 4 }), pieceScene(d.piece(b), { theme: 'champagne', letter: 'B', beats: 4 }), { ...v, text: 'A or B?', beats: 6 }];
    return [v, pieceScene(d.piece(a), { theme: 'sage', letter: 'A' }), pieceScene(d.piece(b), { theme: 'champagne', letter: 'B' })];
  },
  sticker: (it, d) => ({ type: 'Poll', text: d.piece(it.params.a).name.split(' ')[0] + ' or ' + d.piece(it.params.b).name.split(' ')[0] }),
  caption: (it, t, d) => lines(t.title, '', `A. ${priced(d.piece(it.params.a))}`, `B. ${priced(d.piece(it.params.b))}`, '', 'Comment A or B.', '', tags(CAT_TAG[d.piece(it.params.a).category], '#ThisOrThat')),
});

add({
  id: 'guess', name: 'Guess the price', pillar: 'play', kinds: ['reel', 'story'],
  fields: [{ key: 'slug', type: 'piece' }],
  // Only a piece with a price can have it guessed.
  start: (seed, d, ctx) => { const s = ctx.freshest(seed); return { slug: hasPrice(d.piece(s)) ? s : [...d.forSale].sort((a, b) => ctx.freshness(b.slug) - ctx.freshness(a.slug) || hash(seed + a.slug) - hash(seed + b.slug))[0].slug }; },
  texts: () => ({ title: 'Guess the price.' }),
  scenes: (it, t, d, ctx, kind) => {
    const p = d.piece(it.params.slug);
    if (kind === 'story') return [{ scene: 'photo', slug: p.slug, photo: 'detail', text: t.title, sticker: 'low' }];
    return [{ scene: 'photo', slug: p.slug, photo: 'detail', text: t.title, beats: 5 }, { scene: 'guess', theme: 'sage', slug: p.slug, text: p.name, price: inr(p.price), beats: 8 }, { ...endScene(ctx), beats: 4 }];
  },
  sticker: (it, d) => {
    const p = d.piece(it.params.slug);
    const others = [...new Set(d.forSale.map((x) => x.price))].filter((x) => x !== p.price).sort((a, b) => Math.abs(a - p.price) - Math.abs(b - p.price)).slice(0, 2);
    return { type: 'Quiz', text: [p.price, ...others].sort((a, b) => a - b).map(inr).join('  ') };
  },
  caption: (it, t, d, ctx) => { const p = d.piece(it.params.slug); return lines(t.title, '', `${p.name}. ${p.short}`, '', 'Guess before it shows.', '', tags(CAT_TAG[p.category], '#GiftsForHer')); },
});

add({
  id: 'card', name: 'What to write', pillar: 'help', kinds: ['post', 'reel', 'story'],
  fields: [{ key: 'note', type: 'note' }, { key: 'slug', type: 'piece' }],
  start: (seed, d, ctx) => ({ note: pickBy(d.gifting.notes.map((n, i) => ({ n, i })).filter((x) => x.n.occasion !== 'Rakhi'), seed).i, slug: ctx.freshest(seed) }),
  texts: (it, d) => {
    const n = d.gifting.notes[it.params.note] ?? d.gifting.notes[0];
    // A line about flowers only goes with a piece that has them.
    const ls = n.lines.filter((l) => !/flower/i.test(l) || d.piece(it.params.slug).styles.includes('botanical'));
    return { title: pickBy(['Card blank? Steal a line.', 'What to write on the card.', 'Steal this line.', 'Not sure what to write?'], v(it)), note: ls[0] ?? n.lines[0], note2: ls[1] ?? '' };
  },
  scenes: (it, t, d, ctx, kind) => {
    const p = d.piece(it.params.slug);
    const occasion = (d.gifting.notes[it.params.note] ?? d.gifting.notes[0]).occasion;
    if (kind === 'story') return [{ scene: 'note', theme: 'sage', text: t.note, sub: occasion, slug: p.slug }];
    if (kind === 'reel') return [{ scene: 'note', theme: 'champagne', text: t.note, sub: t.title, slug: p.slug, write: true, beats: 9 }, { scene: 'box', theme: 'sage', slug: p.slug, text: p.name, beats: 6 }, { ...endScene(ctx, 'Your words, on a card'), beats: 4 }];
    return [
      { scene: 'title', theme: theme(it), text: t.title, sub: occasion, pieces: [p.slug], swipe: true },
      { scene: 'note', theme: 'sage', text: t.note }, ...(t.note2 ? [{ scene: 'note', theme: 'champagne', text: t.note2 }] : []),
      pieceScene(p, { theme: 'parchment', sub: 'Goes with a card in your words.' }),
    ];
  },
  caption: (it, t, d, ctx) => lines(t.title, '', [`“${t.note}”`, t.note2 && `“${t.note2}”`].filter(Boolean), '', boxLine(d), '', cta(ctx, 'Save one for later.'), '', tags('#GiftsForHer', '#GiftIdeas')),
});

add({
  id: 'how', name: 'How gifting works', pillar: 'help', kinds: ['post', 'story'],
  fields: [{ key: 'slug', type: 'piece' }],
  start: (seed, d, ctx) => ({ slug: ctx.freshest(seed) }),
  texts: () => ({ title: 'Gifting her, made easy.' }),
  scenes: (it, t, d, ctx, kind) => {
    const p = d.piece(it.params.slug);
    const list = { scene: 'list', theme: 'forest', text: t.title, items: ['In a gift box', 'With your note', 'No prices inside', `Wrong size? Exchange in ${d.commerce.exchangeDays} days`] };
    return kind === 'story' ? [list] : [list, { scene: 'box', theme: 'champagne', slug: p.slug, text: 'What she opens.' }, pieceScene(p, { theme: 'sage' })];
  },
  caption: (it, t, d, ctx) => lines(t.title, '', boxLine(d), `Wrong size? Unworn necklaces, bracelets, bangles and anklets can be exchanged within ${d.commerce.exchangeDays} days.`, `Free shipping across India from ${inr(d.commerce.freeShipping)}.`, '', cta(ctx, 'Save this for later.'), '', tags('#GiftsForHer', '#GiftIdeas')),
});

add({
  id: 'nosize', name: 'No size to guess', pillar: 'help', kinds: ['post', 'reel'],
  fields: [{ key: 'slugs', type: 'pieces', max: 4 }],
  start: (seed, d, ctx) => {
    const pool = d.ours.filter((p) => noSize(p)).sort((a, b) => ctx.freshness(b.slug) - ctx.freshness(a.slug) || hash(seed + a.slug) - hash(seed + b.slug));
    const slugs = [];
    for (const p of pool) if (slugs.length < 3 && !slugs.some((s) => d.piece(s).category === p.category)) slugs.push(p.slug);
    return { slugs };
  },
  texts: () => ({ title: 'No size to guess.', sub: '' }),
  scenes: (it, t, d, ctx, kind) => {
    const ps = it.params.slugs.map(d.piece).filter(Boolean);
    const head = { scene: 'title', theme: theme(it), text: t.title, sub: t.sub, pieces: ps.map((p) => p.slug) };
    if (kind === 'reel') return [{ ...head, beats: 4 }, ...ps.map((p, i) => pieceScene(p, { theme: theme(it, i), beats: 4 })), { ...endScene(ctx), beats: 4 }];
    return [{ ...head, swipe: true }, ...ps.map((p, i) => pieceScene(p, { theme: theme(it, i + 1) }))];
  },
  caption: (it, t, d, ctx) => lines(t.title, '', it.params.slugs.map(d.piece).filter(Boolean).map((p) => `• ${priced(p)}`), '', boxLine(d), '', cta(ctx, 'Save this for later.'), '', tags('#GiftsForHer', '#GiftIdeas')),
});

add({
  id: 'match', name: 'Match her style', pillar: 'help', kinds: ['post'],
  fields: [{ key: 'slugs', type: 'pieces', max: 4 }],
  start: (seed, d, ctx) => ({ slugs: d.ours.filter((p) => p.facts.outfits?.length).sort((a, b) => ctx.freshness(b.slug) - ctx.freshness(a.slug) || hash(seed + a.slug) - hash(seed + b.slug)).slice(0, 3).map((p) => p.slug) }),
  texts: () => ({ title: 'Look at what she wears.', sub: 'Then pick.' }),
  scenes: (it, t, d) => [
    { scene: 'title', theme: theme(it), text: t.title, sub: t.sub, pieces: it.params.slugs, swipe: true },
    ...it.params.slugs.map(d.piece).filter(Boolean).map((p, i) => pieceScene(p, { theme: theme(it, i + 1), sub: `With ${p.facts.outfits?.[0] ?? 'anything'}` })),
  ],
  caption: (it, t, d, ctx) => lines(`${t.title} ${t.sub}`, '', it.params.slugs.map(d.piece).filter(Boolean).map((p) => `• With ${p.facts.outfits?.[0]}: ${priced(p)}`), '', cta(ctx, 'Save this for later.'), '', tags('#StylingTips', '#GiftsForHer')),
});

add({
  id: 'hint', name: 'Send a hint', pillar: 'hint', kinds: ['post', 'story'],
  fields: [{ key: 'slug', type: 'piece' }],
  start: (seed, d, ctx) => ({ slug: ctx.freshest(seed) }),
  texts: (it) => ({ title: pickBy(['Send this to him.', 'Drop the hint.', 'He asked. Send this.', 'Subtle enough?'], v(it)) }),
  scenes: (it, t, d) => { const p = d.piece(it.params.slug); return [{ scene: 'photo', slug: p.slug, photo: 'detail', text: t.title, sub: priced(p) }]; },
  caption: (it, t, d) => { const p = d.piece(it.params.slug); return lines(t.title, '', `${priced(p)}. ${p.gift}`, '', 'Share it with the one who should know.', '', tags(CAT_TAG[p.category], '#GiftsForHer')); },
});

add({
  id: 'date', name: 'Date reminder', pillar: 'date', kinds: ['post', 'story'],
  fields: [{ key: 'day', type: 'day' }, { key: 'slugs', type: 'pieces', max: 3 }],
  start: (seed, d, ctx) => ({ day: ctx.day?.date ?? d.days.find((x) => x.date >= ctx.date)?.date, slugs: rested(d.picks(null, null, '999'), ctx, 3) }),
  texts: (it, d) => {
    const day = d.days.find((x) => x.date === it.params.day);
    const n = daysBetween(it.date, it.params.day);
    return { title: day?.name ?? '', sub: n > 1 ? `${n} days to go.` : n === 1 ? 'Tomorrow.' : 'Today.' };
  },
  scenes: (it, t, d, ctx, kind) => {
    const head = { scene: 'date', theme: 'sage', date: it.params.day, text: t.title, sub: t.sub, pieces: it.params.slugs, sticker: kind === 'story' ? 'low' : undefined };
    return kind === 'story' ? [head] : [{ ...head, swipe: true }, ...it.params.slugs.map(d.piece).filter(Boolean).map((p, i) => pieceScene(p, { theme: theme(it, i) }))];
  },
  sticker: (it, d) => ({ type: 'Countdown', text: d.days.find((x) => x.date === it.params.day)?.name ?? '' }),
  caption: (it, t, d, ctx) => {
    const by = orderBy(it.params.day, d.commerce.days);
    const order = ctx.settings.orders === 'open' && by >= it.date ? `Order by ${dayMonthLong(by)} to have it in time.` : null;
    return lines(`${t.title} is on ${dayMonthLong(it.params.day)}. ${t.sub}`, '', it.params.slugs.map(d.piece).filter(Boolean).map((p) => `• ${priced(p)}`), '', order, cta(ctx, 'Save this for later.'), '', tags('#GiftsForHer', '#GiftIdeas'));
  },
});

add({
  id: 'chat', name: 'What do I get her', pillar: 'find', kinds: ['reel'],
  fields: [{ key: 'recipient', type: 'recipient' }, { key: 'occasion', type: 'occasion' }, { key: 'budget', type: 'budget' }, { key: 'slugs', type: 'pieces', max: 3 }],
  start: (seed, d, ctx) => F.find((f) => f.id === 'finder').start(seed, d, ctx),
  texts: (it, d) => {
    const who = it.params.recipient === 'mother' ? 'Ma' : `my ${recipientLabel(d, it.params.recipient).toLowerCase()}`;
    const when = { birthday: 'Her birthday’s coming.', anniversary: 'It’s our anniversary.', festival: 'For the festival.', 'just-because': 'No reason. Just want to.', sorry: 'I messed up.' }[it.params.occasion] ?? 'For her.';
    const occasion = ['anniversary', 'sorry'].includes(it.params.occasion) && !['wife', 'girlfriend'].includes(it.params.recipient) ? 'Want to surprise her.' : when;
    return { title: pickBy(['What do I get her?', 'What do I gift her?', 'Gifting her? Ask us.'], v(it)), one: `Need a gift for ${who}.`, two: 'What’s the occasion?', three: occasion, four: 'Budget?', five: `${budgetLabel(d, it.params.budget) || 'Anything nice'}.`, six: 'These three.' };
  },
  scenes: (it, t, d, ctx) => {
    const ps = it.params.slugs.map(d.piece).filter(Boolean).slice(0, 3);
    return [
      { scene: 'chat', text: t.title, messages: [{ me: true, text: t.one }, { text: t.two }, { me: true, text: t.three }, { text: t.four }, { me: true, text: t.five }], beats: 7 },
      { scene: 'look', theme: theme(it), text: t.six, pieces: ps.map((p) => p.slug), beats: 4 },
      ...ps.map((p, i) => pieceScene(p, { theme: theme(it, i), n: i + 1, beats: 3 })), { ...endScene(ctx), beats: 4 },
    ];
  },
  caption: (it, t, d, ctx) => lines('What do I get her?', '', it.params.slugs.map(d.piece).filter(Boolean).map((p, i) => `${i + 1}. ${priced(p)}. ${p.gift}`), '', boxLine(d), '', cta(ctx, 'Save this. You’ll need it.'), '', tags(WHO_TAG[it.params.recipient], '#GiftIdeas')),
});

add({
  id: 'ask', name: 'Ask', pillar: 'play', kinds: ['story'],
  fields: [{ key: 'slug', type: 'piece' }],
  start: (seed, d, ctx) => ({ slug: ctx.freshest(seed) }),
  texts: (it) => ({ title: pickBy(['Who are you gifting next?', 'What’s the hardest part of gifting her?', 'Earrings or necklace for her?', 'Hints or surprises?'], v(it)) }),
  scenes: (it, t) => [{ scene: 'title', theme: theme(it), text: t.title, pieces: [it.params.slug], sticker: 'mid' }],
  sticker: () => ({ type: 'Question', text: 'Tell us' }),
  caption: () => '',
});

export const FORMATS = F;
export const format = (id) => F.find((f) => f.id === id);

/* ------------------------------ items ------------------------------ */

const ctxOf = (d, settings, extra = {}) => ({ d, settings, website: settings.website ?? d.brand.website, ...extra });

/** Everything about one item: its words (with the owner's edits on top), caption, scenes and sticker. */
export function build(item, d, settings) {
  const f = format(item.format);
  const ctx = ctxOf(d, settings);
  const texts = { ...f.texts(item, d, ctx), ...(item.texts ?? {}) };
  // A headline changed on the picture is the caption's first line too.
  const head = item.doc?.scenes[0]?.layers.find((l) => l.id === 'title' && l.type === 'text' && !l.hide);
  if (head) texts.title = say(head.text, item.doc, d, head).replace(/\s+/g, ' ').trim() || texts.title;
  // A photo from the studio replaces the first close-up.
  let own = item.params.src;
  const scenes = f.scenes(item, texts, d, ctx, item.kind).map((s, i) => (own && s.scene === 'photo' && s.photo === 'detail' ? { ...s, i, src: own, ...((own = null), {}) } : { ...s, i }));
  const caption = item.kind === 'story' ? '' : item.caption ?? f.caption(item, texts, d, ctx);
  // Once it has been edited, the post is its own document; until then the format makes one.
  const doc = item.doc ?? compile({ kind: item.kind, size: SIZES[item.kind], scenes }, d);
  if (!item.doc && item.look) doc.style = { look: item.look, ...(item.tone === 'brand' ? { tone: 'brand' } : {}), ...(item.lookSeed ? { seed: item.lookSeed } : {}) };
  return {
    kind: item.kind, size: SIZES[item.kind], format: f.id, texts, doc, caption, ai: usesModel(doc) || showsDesign(doc, d), slugs: shown(doc),
    sticker: item.kind === 'story' && f.sticker ? f.sticker(item, d) : null, alt: alts(doc, d), words: words(doc, d),
  };
}

/** Gift finder picks that really are under the budget. */
export const picksUnder = (d, recipient, occasion, budget) => { const max = budgetMax(d, budget) ?? Infinity; return d.picks(recipient, occasion, budget).filter((s) => hasPrice(d.piece(s)) && d.piece(s).price < max); };

/** Every word that will be drawn, for the rules. */
export const drawnText = (spec) => spec.words;

/** Everything wrong with what an item says. */
export function problemsIn(spec, d, ctx) {
  const drawn = drawnText(spec);
  const out = [...check(drawn, 'image', ctx), ...(spec.caption ? check(spec.caption, 'caption', ctx) : [])];
  for (const m of `${drawn}\n${spec.caption}`.matchAll(/under ₹([\d,]+)/gi)) {
    const n = Number(m[1].replace(/,/g, ''));
    for (const p of spec.slugs.map(d.piece)) if (p && (!hasPrice(p) || p.price >= n)) out.push({ id: 'under', say: hasPrice(p) ? `${p.name} isn’t under ₹${m[1]}` : `${p.name} has no price yet`, stop: true });
  }
  if (spec.format === 'guess') for (const p of spec.slugs.map(d.piece)) if (p && !hasPrice(p)) out.push({ id: 'guess', say: `${p.name} has no price to guess`, stop: true });
  return out.filter((p, i, a) => a.findIndex((x) => x.say === p.say) === i);
}

/** A new item of a format with everything chosen. ctx: { date, freshest, freshness, hookFor, day, occasion }. */
export function create({ id, date, time, kind, formatId, d, settings, pick = {}, params = {} }) {
  const f = format(formatId);
  const ctx = {
    date, freshness: () => 0, rest: () => 0, freshest: (seed) => pickBy(d.ours, seed).slug, ...pick,
  };
  return { id, date, time, kind, format: formatId, params: { ...f.start(id, d, ctx), ...params }, texts: {}, caption: null, status: 'idea', made: null };
}

export { addDays };
