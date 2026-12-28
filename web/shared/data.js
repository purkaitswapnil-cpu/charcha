// Small helpers over the Winniee snapshot (data/winniee.json). Works in the browser and in Node.

/** A price, or nothing for a piece that has none yet. */
export const inr = (n) => (typeof n === 'number' && Number.isFinite(n) ? '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n) : '');
/** Has it a price? Designs to be have none until the owner gives one. */
export const hasPrice = (p) => typeof p?.price === 'number' && p.price > 0;
/** Its name, and its price when it has one. */
export const priced = (p) => (hasPrice(p) ? `${p.name}, ${inr(p.price)}` : p.name);
/** The pictures of designs, by slug: their own files instead of /images/products/<slug>/ on the site. */
const DESIGN = new Map();

/** A stable number for a string, for choices that should not change between runs. */
export const hash = (s) => [...String(s)].reduce((h, c) => Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0, 2166136261);
/** One of a list, chosen by a seed. */
export const pickBy = (list, seed) => list[hash(seed) % list.length];

export function index(data) {
  const bySlug = new Map(data.products.map((p) => [p.slug, p]));
  for (const p of data.products) if (p.design && p.pics) DESIGN.set(p.slug, p.pics);
  return {
    ...data,
    bySlug,
    piece: (slug) => bySlug.get(slug),
    look: (slug) => data.looks.find((l) => l.slug === slug),
    live: data.products.filter((p) => p.availability !== 'sold-out'),
    /** What Charcha picks by itself: not designs whose pictures are someone else's (reference screenshots). */
    ours: data.products.filter((p) => p.availability !== 'sold-out' && !(p.design && p.pictures === 'reference')),
    /** What can be priced, compared or put under a budget. */
    forSale: data.products.filter((p) => p.availability !== 'sold-out' && hasPrice(p)),
    /** Gift finder picks: up to five pieces, best first. */
    picks: (recipient, occasion, budget) => data.gifting.picks[[recipient ?? '', occasion ?? '', budget ?? 'any'].join('|')] ?? [],
  };
}

/** True when the wearer's size doesn't matter: no options, or only a chain length. */
export const noSize = (p) => !p.variants.length || p.category === 'necklaces';

/** Every price that may be printed: pieces, looks, budgets, shipping. */
export function knownPrices(data) {
  const out = new Set([data.commerce.freeShipping, data.commerce.shipping, 500, 1000, 1500, 2000]);
  for (const p of data.products) if (hasPrice(p)) out.add(p.price);
  for (const l of data.looks) out.add(l.total);
  for (const b of data.gifting.budgets) if (b.max) out.add(b.max);
  return out;
}

const own = (slug, k, site) => (DESIGN.has(slug) ? DESIGN.get(slug)[k] ?? DESIGN.get(slug).product : site);
export const photo = {
  product: (slug) => own(slug, 'product', `/w/images/products/${slug}/product.webp`),
  detail: (slug) => own(slug, 'detail', `/w/images/products/${slug}/detail.webp`),
  styled: (slug) => own(slug, 'styled', `/w/images/products/${slug}/styled.webp`),
  thumb: (slug) => own(slug, 'thumb', `/w/images/products/${slug}/product-480.webp`),
  her: (slug) => (DESIGN.has(slug) ? DESIGN.get(slug).her[0] ?? null : `/w/images/model/on-her/${slug}.webp`),
  /** A design's own pictures of her wearing it. */
  hers: (slug) => DESIGN.get(slug)?.her ?? [],
  /** All of a design's own pictures. */
  all: (slug) => (DESIGN.has(slug) ? [DESIGN.get(slug).product, DESIGN.get(slug).detail, DESIGN.get(slug).styled, ...DESIGN.get(slug).her, ...DESIGN.get(slug).more].filter(Boolean) : []),
  portrait: '/w/images/model/portrait.webp',
  ear: (slug) => `/w/images/model/earrings/${slug}.webp`,
  worn: (slug) => (DESIGN.has(slug) ? DESIGN.get(slug).her[0] ?? null : `/w/images/model/worn/${slug}.webp`),
};
