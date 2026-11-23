// Small helpers over the Winniee snapshot (data/winniee.json). Works in the browser and in Node.

export const inr = (n) => '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n);

/** A stable number for a string, for choices that should not change between runs. */
export const hash = (s) => [...String(s)].reduce((h, c) => Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0, 2166136261);
/** One of a list, chosen by a seed. */
export const pickBy = (list, seed) => list[hash(seed) % list.length];

export function index(data) {
  const bySlug = new Map(data.products.map((p) => [p.slug, p]));
  return {
    ...data,
    bySlug,
    piece: (slug) => bySlug.get(slug),
    look: (slug) => data.looks.find((l) => l.slug === slug),
    live: data.products.filter((p) => p.availability !== 'sold-out'),
    /** Gift finder picks: up to five pieces, best first. */
    picks: (recipient, occasion, budget) => data.gifting.picks[[recipient ?? '', occasion ?? '', budget ?? 'any'].join('|')] ?? [],
  };
}

/** True when the wearer's size doesn't matter: no options, or only a chain length. */
export const noSize = (p) => !p.variants.length || p.category === 'necklaces';

/** Every price that may be printed: pieces, looks, budgets, shipping. */
export function knownPrices(data) {
  const out = new Set([data.commerce.freeShipping, data.commerce.shipping, 500, 1000, 1500, 2000]);
  for (const p of data.products) out.add(p.price);
  for (const l of data.looks) out.add(l.total);
  for (const b of data.gifting.budgets) if (b.max) out.add(b.max);
  return out;
}

export const photo = {
  product: (slug) => `/w/images/products/${slug}/product.webp`,
  detail: (slug) => `/w/images/products/${slug}/detail.webp`,
  styled: (slug) => `/w/images/products/${slug}/styled.webp`,
  thumb: (slug) => `/w/images/products/${slug}/product-480.webp`,
  her: (slug) => `/w/images/model/on-her/${slug}.webp`,
  portrait: '/w/images/model/portrait.webp',
  ear: (slug) => `/w/images/model/earrings/${slug}.webp`,
  worn: (slug) => `/w/images/model/worn/${slug}.webp`,
};
