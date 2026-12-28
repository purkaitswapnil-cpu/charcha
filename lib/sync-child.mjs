// Runs inside the Winniee site's folder with its own TypeScript loader, and prints everything
// Charcha needs as JSON. Reads only.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const mod = (p) => import(pathToFileURL(path.join(root, p)).href);
const json = (p, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
  } catch {
    return fallback;
  }
};

// The whole catalogue, with every piece's own words: since 26 Dec 2026 products.ts is a lighter copy without them.
const products = fs.existsSync(path.join(root, 'src/data/products-full.ts')) ? (await mod('src/data/products-full.ts')).fullProducts : (await mod('src/data/products.ts')).products;
const { looks, lookTotal } = await mod('src/data/looks.ts');
const { edits } = await mod('src/data/edits.ts');
const gifting = await mod('src/data/gifting.ts');
const occasions = await mod('src/data/occasions.ts');
const { commerce, site } = await mod('src/config/site.ts');
const { categories } = await mod('src/data/categories.ts');
const { CARE_CARD } = await mod('src/data/care.ts');
const worn = json('src/data/worn.json', {});
const ears = json('src/data/earrings-on-model.json', {});
const hooks = json('social/hooks/taarini-hooks.json', { hooks: [] }).hooks;
const facts = json('social/hooks/facts.json', { products: {} });
const campaigns = json('social/calendar/campaigns.json', { campaigns: [] }).campaigns.filter((c) => c.confirmed);
const brand = json('social/brand.json', {});
const music = json('social/music/catalog.json', {});

// Where the piece sits in its photo (the rest is exactly the page colour), so it can be placed and scaled.
const PAGE = [244, 240, 230];
let sharp = null;
try {
  sharp = createRequire(path.join(root, 'package.json'))('sharp');
} catch {}
async function bounds(file) {
  if (!sharp || !fs.existsSync(file)) return null;
  const W = 300;
  const H = 375;
  const { data } = await sharp(file).removeAlpha().resize(W, H, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  let x0 = W, y0 = H, x1 = 0, y1 = 0, top = false;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const d = Math.max(Math.abs(data[i] - PAGE[0]), Math.abs(data[i + 1] - PAGE[1]), Math.abs(data[i + 2] - PAGE[2]));
      if (d <= 12) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      if (y < 3 && d > 24) top = true;
    }
  }
  return { box: [x0 / W, y0 / H, (x1 + 1) / W, (y1 + 1) / H].map((n) => +n.toFixed(4)), top };
}

/**
 * A piece's own pictures, when the site keeps them elsewhere than /images/products/<slug>/. Since 25 Dec 2026 the shop sells
 * Charcha's designs: pictures made by AI, no 3D model. So they are treated like the designs in data/designs.
 */
function own(p) {
  const first = p.images?.find((i) => i.kind === 'product') ?? p.images?.[0];
  if (!first || first.src.startsWith(`/images/products/${p.slug}/`)) return {};
  const file = (src) => path.join(root, 'public', src), at = (k) => p.images.filter((i) => i.kind === k && fs.existsSync(file(i.src))).map((i) => `/w${i.src}`);
  if (!fs.existsSync(file(first.src))) return {};
  const small = first.src.replace(/\.webp$/, '-480.webp');
  const pics = { product: `/w${first.src}`, thumb: `/w${fs.existsSync(file(small)) ? small : first.src}`, detail: at('detail')[0] ?? null, styled: at('styled')[0] ?? null, her: at('on-model'), more: [] };
  return { design: true, shop: true, pictures: 'ai', pics: { ...pics, stamp: [pics.product, pics.detail, pics.styled, ...pics.her].filter(Boolean).map((x) => `${x}:${fs.statSync(file(x.slice(2))).size}`).join(',') } };
}

const list = [];
for (const p of products) {
  const b = await bounds(path.join(root, `public/images/products/${p.slug}/product.webp`));
  list.push({
    id: p.id, slug: p.slug, kind: p.kind, name: p.name, category: p.category, short: p.shortDescription, description: p.description,
    price: p.price, colour: p.colour, colours: p.colourFamilies, materials: p.materials, finish: p.finish, dimensions: p.dimensions,
    styling: p.stylingNote, availability: p.availability, styles: p.styles, tags: p.tags, featured: p.featured,
    variantLabel: p.variantLabel ?? null, variants: (p.variants ?? []).map((v) => ({ label: v.label, note: v.note ?? '', available: v.available })),
    gift: gifting.giftLine(p), facts: facts.products?.[p.slug] ?? {},
    bounds: b, worn: worn[p.slug] ?? null, ear: ears[p.slug] ?? null, tryOn: Boolean(ears[p.slug]), ...own(p),
  });
}

const picks = {};
for (const r of [null, ...gifting.RECIPIENTS.map((x) => x.id)]) {
  for (const o of [null, ...gifting.OCCASIONS.map((x) => x.id)]) {
    for (const b of gifting.BUDGETS) {
      const q = { recipient: r ?? undefined, occasion: o ?? undefined, budget: b.id };
      picks[[r ?? '', o ?? '', b.id].join('|')] = gifting.giftPicks(products, q, 9).map((p) => p.slug);
    }
  }
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const year = new Date().getFullYear();
const days = [
  ...occasions.OCCASIONS.flatMap((o) => [year, year + 1, year + 2].map((y) => ({ name: o.name, date: iso(o.on(y)) }))),
  ...occasions.DATED.map((d) => ({ name: d.name, date: d.date })),
].sort((a, b) => a.date.localeCompare(b.date));

process.stdout.write(JSON.stringify({
  at: new Date().toISOString(),
  brand: { name: site.name, tagline: site.tagline, website: brand.displayWebsite ?? '', handle: brand.instagramHandle ?? '', url: 'https://purkaitswapnil-cpu.github.io' },
  commerce: {
    freeShipping: commerce.freeShippingThreshold, shipping: commerce.standardShipping, dispatchDays: commerce.dispatchDays, madeToOrderDays: commerce.madeToOrderDays,
    deliveryDays: commerce.deliveryDays, days: commerce.days, exchangeDays: commerce.exchangeWindowDays, damagedHours: commerce.damagedReportHours, giftBox: commerce.giftBox,
  },
  categories: categories.map((c) => ({ handle: c.handle, name: c.name, singular: c.singular })),
  products: list,
  looks: looks.map((l) => ({ slug: l.slug, name: l.name, description: l.description, pieces: l.pieces, total: lookTotal(l) })),
  edits: edits.map((e) => ({ handle: e.handle, name: e.name, short: e.short, group: e.group, pieces: products.filter(e.match).map((p) => p.slug) })),
  gifting: { recipients: gifting.RECIPIENTS, occasions: gifting.OCCASIONS, budgets: gifting.BUDGETS.map((b) => ({ ...b, max: Number.isFinite(b.max) ? b.max : null })), notes: gifting.NOTE_IDEAS, picks },
  days, campaigns, hooks, music, care: CARE_CARD,
}));
