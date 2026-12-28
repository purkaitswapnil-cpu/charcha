// What Winniee's words may never say, and what each platform allows. Everything that goes out is
// checked: captions, words on pictures, replies, ad text. Works in the browser and in Node.

const WORDS = [
  ['filler', /\b(demo|sample|placeholder|lorem)\b/i, 'Unfinished text'],
  ['handmade', /\bhand[- ]?(made|poured|crafted|painted)\b|\bby hand\b/i, 'Not claimed: handmade'],
  ['skin', /\bhypo-?allergenic|nickel[- ]?free|skin[- ]safe|allergy[- ]?free/i, 'Not claimed: skin safety'],
  ['water', /tarnish|water-?proof|water[- ]resistant|sweat-?proof|anti[- ]tarnish/i, 'Not claimed: waterproof or tarnish-free'],
  ['offer', /\bdiscounts?\b|\bsale\b|% ?off|\boffers?\b|\bcoupon|\bdeal\b|\bfree gift\b|limited time|only \d+ left|selling fast|last chance|hurry|\bwas ₹|\bmrp\b/i, 'No discounts or urgency'],
  ['proof', /\bbest[- ]?sell|\breviews?\b|\brated\b|\bratings?\b|\b\d(\.\d)? ?stars?\b|customers love|everyone loves|loved by|trending\b|as seen/i, 'No reviews or popularity claims'],
  ['metal', /\breal gold|solid gold|gold[- ]plated|\b(14|18|22|24) ?k\b|sterling|\bsilver\b(?![- ]?(?:tone|toned|colou?r|colou?red|finish)\b)/i, 'Not claimed: precious metal'],
  ['origin', /\bmade in india\b/i, 'Say “Designed in India”'],
  ['promise', /\bguarantee|\b100 ?%|money[- ]back|no\.? ?1\b|#1\b|cheapest|lowest price/i, 'Promise we can’t keep'],
];
const LINK = /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|in|org|net|io|shop|store|co)\b(?!\w)/i;
/** Coverr's clips must be credited like this (lib/flow/coverr.mjs). */
const CREDIT = 'Videos by Coverr (coverr.co)';
const SHOP = /\b(shop|order|buy) (now|today|it|yours|here|the)\b|\border by\b|\badd to (bag|cart)\b|\bavailable now\b|\bshop (at|via)\b|\bDM (us )?to order\b|(?<!made )\bto order\b/i;
const BIO = /link in (the |our )?bio/i;

export const LIMITS = { caption: 2200, hashtags: 5, alt: 1000, adText: 125, adHeadline: 40, adDescription: 30, dm: 1000 };

/**
 * Problems in a text. where: 'caption' | 'image' | 'ad' | 'dm' (Instagram message) | 'whatsapp'.
 * ctx: { orders: 'open' | 'closed', website: '', prices: Set }. stop: true means it must not go out.
 */
export function check(text, where, ctx) {
  const t = String(text ?? '');
  const out = [];
  const add = (id, say, stop = true) => out.push({ id, say, stop });
  for (const [id, re, say] of WORDS) {
    const m = t.match(re);
    if (m) add(id, `${say}: “${m[0].trim()}”`);
  }
  if (where !== 'whatsapp') {
    const site = ctx.website?.replace(/^https?:\/\//, '');
    const m = t.replaceAll(CREDIT, '').match(LINK);
    if (m && !(site && t.toLowerCase().includes(site.toLowerCase()))) add('link', 'No web address on Instagram yet');
    if (BIO.test(t) && !site) add('bio', 'No bio link yet');
  }
  if (ctx.orders !== 'open') {
    const m = t.match(SHOP);
    if (m) add('closed', `Orders are closed: “${m[0]}”`);
  }
  for (const m of t.matchAll(/₹\s?([\d,]+)/g)) {
    const n = Number(m[1].replace(/,/g, ''));
    if (n && ctx.prices && !ctx.prices.has(n)) add('price', `₹${m[1]} isn’t one of your prices`, false);
  }
  if (where === 'caption') {
    if (t.length > LIMITS.caption) add('long', `Caption over ${LIMITS.caption} characters`);
    const tags = t.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? [];
    if (tags.length > LIMITS.hashtags) add('tags', `Instagram allows ${LIMITS.hashtags} hashtags`);
  }
  if (where === 'dm' && new TextEncoder().encode(t).length > LIMITS.dm) add('long', `Message over ${LIMITS.dm} characters`);
  return out;
}

/** Ad text limits (Meta shows the rest behind “more”, so these are warnings). */
export function checkAd({ text, headline, description }, ctx) {
  const out = [...check(text, 'ad', ctx), ...check(headline, 'ad', ctx), ...check(description, 'ad', ctx)];
  if ((text ?? '').length > LIMITS.adText) out.push({ id: 'ad-text', say: `Text over ${LIMITS.adText}`, stop: false });
  if ((headline ?? '').length > LIMITS.adHeadline) out.push({ id: 'ad-headline', say: `Headline over ${LIMITS.adHeadline}`, stop: false });
  if ((description ?? '').length > LIMITS.adDescription) out.push({ id: 'ad-description', say: `Description over ${LIMITS.adDescription}`, stop: false });
  return out;
}

export const stops = (problems) => problems.filter((p) => p.stop);
