// Ad packs: three campaigns of five ads, each in three sizes, with text inside Meta's limits and
// tagged links. Nothing is sent to Meta; the pack is uploaded by hand.
import { hash, inr } from '../web/shared/data.js';
import { SIZES } from '../web/shared/formats.js';
import { compile, showsDesign, usesModel, words } from '../web/shared/doc.js';
import { checkAd, check } from '../web/shared/rules.js';

export const AD_SIZES = [['square', 'ad-square'], ['feed', 'ad-feed'], ['tall', 'ad-tall']];
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const clip = (s, n) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/[\s.,:;]+\S*$/, '')}…`);

/** The five ads of a campaign. c: { id, name, pieces: [slug], who, title, line, max } */
function five(c, d) {
  const ps = c.pieces.map(d.piece);
  const [p, q = p, r = q] = ps;
  const open = p.ear || p.worn ? [{ scene: 'her', slug: p.slug, text: c.title, sub: `${p.name}, ${inr(p.price)}` }] : [{ scene: 'photo', slug: p.slug, photo: 'detail', text: c.title }];
  const box = d.commerce.giftBox ? 'In a gift box, with your note.' : 'With your note on a card.';
  const note = d.gifting.notes.find((n) => n.occasion === c.note) ?? d.gifting.notes[0];
  const words = note.lines.find((l) => !/flower/i.test(l) || q.styles.includes('botanical')) ?? note.lines[0];
  const ad = (key, name, scene, text, headline, description) => ({ key, name, scene, text, headline: clip(headline, 40), description: clip(description, 30), first: `Hi Winniee, I saw your ad. ${p.name}, please.` });
  return [
    ad('question', 'The question', { scene: 'title', theme: 'sage', text: c.title, sub: c.sub, pieces: ps.slice(0, 3).map((x) => x.slug) }, `${c.title} ${c.line}`, c.title, c.sub || box),
    ad('piece', 'The piece', { scene: 'piece', theme: 'parchment', slug: p.slug, text: p.name, sub: p.gift, price: inr(p.price) }, `${p.gift} ${box}`, `${p.name}`, inr(p.price)),
    ad('her', 'On her', open[0], `${p.gift} ${c.line}`, c.title, `${inr(p.price)}`),
    ad('grid', 'The choice', { scene: 'grid', theme: 'champagne', text: c.grid ?? c.title, pieces: [...new Set([p, q, r, ...ps.slice(3)].map((x) => x.slug))].slice(0, 4), prices: true }, `${c.line} ${ps.slice(0, 3).map((x) => inr(x.price)).join(', ')}.`, c.grid ?? c.title, box),
    ad('note', 'The note', { scene: 'note', theme: 'sage', text: words, slug: q.slug }, `“${words}” Your words on a card, with ${q.name}.`, 'Your words, on a card', `${inr(q.price)}`),
  ];
}

/** Three campaigns to choose from, or three around a piece, look, budget or person. focus: { slug, recipient, budget, look } */
export function campaigns({ d, now, focus = {}, day }) {
  const own = focus.slug ? [focus.slug] : focus.look ? d.look(focus.look).pieces : [];
  const fill = (list) => [...new Set([...own, ...list])].slice(0, 4);
  const b = focus.budget ?? '1499';
  const who = focus.recipient ?? 'wife';
  const whoLine = { wife: 'For your wife.', girlfriend: 'For your girlfriend.', sister: 'For your sister.', mother: 'For Ma.', friend: 'For your best friend.' }[who];
  const limit = d.gifting.budgets.find((x) => x.id === (focus.budget ?? '999'))?.max ?? 999;
  const under = inr(limit);
  const cheap = fill(d.picks(null, 'just-because', focus.budget ?? '999')).filter((s) => d.piece(s).price < limit);
  const list = [
    { id: 'for-her', name: whoLine, title: 'What do I get her?', sub: whoLine, line: 'Three picks, no guessing.', note: 'Anniversary', pieces: fill(d.picks(who, null, b)), audience: 'Men, 22–45, India' },
    { id: 'under', name: `Under ${under}`, title: `Gifts under ${under}.`, sub: '', grid: `Under ${under}.`, line: 'Small price. Real thought.', note: 'Just because', pieces: cheap.length ? cheap : d.forSale.filter((p) => p.price < limit).slice(0, 4).map((p) => p.slug), audience: 'Men, 18–35, India' },
    day
      ? { id: slugify(day.name), name: day.name, title: `${day.name} is close.`, sub: 'Gift her something to wear.', line: 'Sorted early.', note: 'Birthday', pieces: fill(d.picks(who, 'festival', b)), audience: 'Men, 22–45, India' }
      : { id: 'birthday', name: 'Her birthday', title: 'Her birthday is coming.', sub: whoLine, line: 'Sorted early.', note: 'Birthday', pieces: fill(d.picks(who, 'birthday', b)), audience: 'Men, 22–45, India' },
  ];
  return list.map((c) => ({ ...c, ads: five(c, d).map((a, i) => ({ ...a, id: `${c.id}-${i + 1}`, link: adLink(d, c, a, i) })) }));
}

const adLink = (d, c, a, i) => {
  const path = a.scene.slug ? `/products/${a.scene.slug}` : '/gifts';
  return `${d.brand.website ? `https://${d.brand.website.replace(/^https?:\/\//, '')}` : d.brand.url}${path}?utm_source=instagram&utm_medium=paid_social&utm_campaign=${c.id}&utm_content=${a.key}-${i + 1}`;
};

/** An ad drawn in one size. */
/** What an ad's picture is kept under once it has been edited: the same ad in the same shape. */
export const adKey = (ad, size) => `${hash(JSON.stringify(ad.scene)).toString(36)}-${size}`;
export const adSpec = (ad, size, d, docs = {}) => ({ kind: size, size: SIZES[size], doc: docs[adKey(ad, size)] ?? compile({ kind: size, size: SIZES[size], scenes: [{ ...ad.scene, i: 0 }] }, d) });

/** Edited pictures of an ad. */
export const adDocs = (ad, docs) => AD_SIZES.map(([, size]) => docs[adKey(ad, size)]).filter(Boolean);
export function adProblems(ad, ctx) {
  const drawn = [ad.scene.text, ad.scene.sub, ad.scene.price].filter(Boolean).join('\n');
  const under = [...`${drawn}\n${ad.text}\n${ad.headline}`.matchAll(/under ₹([\d,]+)/gi)].map((m) => Number(m[1].replace(/,/g, '')));
  const dear = ctx.d ? [ad.scene.slug, ...(ad.scene.pieces ?? [])].filter(Boolean).map(ctx.d.piece).filter((p) => under.some((n) => p.price >= n)).map((p) => ({ id: 'under', say: `${p.name} isn’t under that`, stop: true })) : [];
  const own = ctx.docs && ctx.d ? adDocs(ad, ctx.docs).flatMap((x) => check(words(x, ctx.d), 'image', ctx)) : [];
  return [...checkAd(ad, ctx), ...check(drawn, 'image', ctx), ...own, ...dear].filter((p, i, a) => a.findIndex((x) => x.say === p.say) === i);
}

/** What must be true before spending money. */
export function beforeSpending(settings, d) {
  return [
    settings.orders === 'open' ? null : 'Orders are closed',
    settings.website || d.brand.website ? null : 'No domain yet',
    settings.handle ? null : 'No Instagram account yet',
    d.forSale.every((p) => d.real?.[p.slug]?.length) ? null : 'Placeholder pieces',
  ].filter(Boolean);
}

export function csv(list) {
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const rows = [['Campaign', 'Audience', 'Ad', 'Primary text', 'Headline', 'Description', 'First message', 'Link', 'Square', 'Feed', 'Tall']];
  for (const c of list) c.ads.forEach((a, i) => rows.push([c.name, c.audience, a.name, a.text, a.headline, a.description, a.first, a.link, ...AD_SIZES.map(([n]) => `${c.id}/${i + 1}-${a.key}-${n}.jpg`)]));
  return `﻿${rows.map((r) => r.map(q).join(',')).join('\r\n')}\r\n`;
}

/** Public Ad Library searches (Meta's API doesn't return Indian shop ads). */
export const LIBRARY = ['resin jewellery', 'gift for her', 'jewellery gift', 'resin earrings', 'anniversary gift'].map((q) => ({ q, url: `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=IN&q=${encodeURIComponent(q)}&search_type=keyword_unordered` }));
export const adAi = (ad, docs, d = null) => ad.scene.scene === 'her' || adDocs(ad, docs).some(usesModel) || Boolean(d && adDocs(ad, docs).some((x) => showsDesign(x, d)));
export const seedOf = (s) => hash(s);
