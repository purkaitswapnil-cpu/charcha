// Designs to browse, from both brands. Charcha only shows them; they are never posted.
//   Winniee · reels: the pieces taken from the owner's reels (~/personal/Winniee/Business/designs/gallery, its photos in media/)
//   Winniee · new:   the batches of new designs (gallery/data.json "new", photos in gh/designs/new/<batch>/out/)
//   Noire · pieces and wire line: Noire's own catalogue (~/personal/Noire/Website/src/data/products.ts), read only
// `node lib/newdesigns.mjs` copies the photos in as webp pictures (big + small) under data/new/ and writes data/new/index.json.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DATA, ROOT, borrow } from './paths.mjs';

export const NEW = path.join(DATA, 'new');
const INDEX = path.join(NEW, 'index.json');
const HOME = os.homedir();
export const FROM = { winniee: path.join(HOME, 'personal/Winniee/Business/designs'), noire: path.join(HOME, 'personal/Noire/Website') };
let cache = { at: 0, list: [] };

/** Every design: { id, brand, group, name, category, colours, text, tag, photos: [{ src, thumb }] }. */
export function list() {
  try {
    const at = fs.statSync(INDEX).mtimeMs;
    if (at !== cache.at) {
      const j = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
      cache = { at, list: Array.isArray(j) ? [] : j.designs ?? [] };
    }
  } catch { cache = { at: 0, list: [] }; }
  return cache.list;
}

const str = (v, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

/** Colours named in a piece's words. Clear resin is left out: nearly every Winniee piece has it. */
const COLOURS = [
  ['red', /\b(red|scarlet|crimson|ruby|cherry|maroon)\b/], ['pink', /\b(pink|blush|magenta|fuchsia|rose(?![- ]?gold))\b/],
  ['orange', /\b(orange|marigold|coral|peach|amber|saffron|rust)\b/], ['yellow', /\b(yellow|buttercup|lemon|sunflower|mustard)\b/],
  ['green', /\b(green|emerald|mint|olive|sage|jade|fern)\b/], ['blue', /\b(blue|teal|aqua|turquoise|navy|cobalt|sapphire)\b/],
  ['purple', /\b(purple|violet|lavender|lilac|plum|amethyst|mauve)\b/], ['white', /\b(white|pearl|ivory)\b/],
  ['black', /\b(black|onyx|jet|gunmetal)\b/], ['brown', /\b(brown|bronze|copper|tan|chocolate)\b/],
  ['gold', /\b(gold|golden)\b/], ['silver', /\b(silver)\b/],
];
export function coloursIn(...texts) {
  const t = texts.flat().filter(Boolean).join(' ').toLowerCase();
  return COLOURS.filter(([, rx]) => rx.test(t)).map(([c]) => c);
}
const CATEGORY = { 'bracelets-and-bangles': 'bracelets', bangles: 'bracelets', bracelet: 'bracelets', necklace: 'necklaces', earring: 'earrings', ring: 'rings', anklet: 'anklets' };
const category = (c) => { const k = str(c, 40).toLowerCase(); return CATEGORY[k] ?? k; };

async function picture(sharp, src, big, small) {
  if (fs.existsSync(big) && fs.existsSync(small) && fs.statSync(big).mtimeMs >= fs.statSync(src).mtimeMs) return 0;
  fs.mkdirSync(path.dirname(big), { recursive: true });
  await sharp(src).resize(1080, 1350, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(big);
  await sharp(src).resize(360, 450, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 72 }).toFile(small);
  return 1;
}

/** Winniee: the reel pieces first, then the new designs, newest batch first. */
async function winniee(sharp, from, keep) {
  const gallery = JSON.parse(fs.readFileSync(path.join(from, 'gallery/data.json'), 'utf8'));
  const charcha = path.join(DATA, 'designs'), out = [];
  let made = 0;
  for (const it of gallery.items ?? []) {
    const slug = str(it.slug, 80);
    if (!/^[a-z0-9-]+$/.test(slug) || gallery.wrong?.[slug]) continue;
    let facts = {};
    try { facts = JSON.parse(fs.readFileSync(path.join(charcha, slug, 'design.json'), 'utf8')); } catch { /* none */ }
    const photos = [];
    for (const p of it.photos ?? []) {
      const src = path.join(from, 'gallery', p.src), kind = str(p.kind, 40).replace(/[^a-z0-9-]/g, '');
      if (!kind || !fs.existsSync(src)) continue;
      const rel = `reels/${slug}/${kind}`;
      made += await picture(sharp, src, path.join(NEW, `${rel}.webp`), path.join(NEW, `${rel}-s.webp`));
      keep.add(`${rel}.webp`); keep.add(`${rel}-s.webp`);
      photos.push({ src: `/new/${rel}.webp`, thumb: `/new/${rel}-s.webp`, kind });
    }
    if (!photos.length) continue;
    const variants = (it.photos ?? []).map((p) => /^variant-(.+)$/.exec(p.kind)?.[1]).filter(Boolean);
    out.push({
      id: `w-${slug}`, brand: 'winniee', group: 'reels', name: str(it.name, 80), category: category(it.category),
      colours: coloursIn(facts.colour, facts.colours, it.name, it.short, variants), text: str(it.short), tag: '', photos,
    });
  }
  const root = path.join(from, 'gh/designs/new'), facts = {};
  try { for (const b of fs.readdirSync(root)) { try { Object.assign(facts, JSON.parse(fs.readFileSync(path.join(root, b, 'designs.json'), 'utf8'))); } catch { /* no list */ } } } catch { /* batches not here */ }
  const fresh = [];
  for (const g of gallery.new ?? []) {
    const id = str(g.id, 40);
    if (!/^b\d{2}-\d{4}$/.test(id)) continue;
    const src = path.join(root, id.slice(0, 3), 'out', id, 'product.png'), big = path.join(NEW, `${id}.webp`), small = path.join(NEW, `${id}-s.webp`);
    if (fs.existsSync(src)) made += await picture(sharp, src, big, small);
    if (!fs.existsSync(big)) continue;
    keep.add(`${id}.webp`); keep.add(`${id}-s.webp`);
    const f = facts[id] ?? {}, what = str(g.what ?? f.what);
    fresh.push({
      id, brand: 'winniee', group: 'new', name: cap(str(g.kind ?? f.kind, 60)), category: category(g.category ?? f.category),
      colours: coloursIn(what, f.metal), text: cap(what), tag: id, photos: [{ src: `/new/${id}.webp`, thumb: `/new/${id}-s.webp`, kind: 'product' }],
    });
  }
  fresh.sort((a, b) => b.id.localeCompare(a.id));
  return { list: [...out, ...fresh], made };
}

/** Noire: its catalogue, read by running its own TypeScript; a design shows once its photos exist. */
async function noire(from, keep) {
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(ROOT, 'lib/noire-child.mjs'), from], { encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status !== 0) throw new Error(`Noire's catalogue couldn't be read: ${(r.stderr || '').trim().split('\n').pop()}`);
  const out = [];
  let made = 0;
  for (const p of JSON.parse(r.stdout)) {
    const slug = str(p.slug, 80);
    if (!/^[a-z0-9-]+$/.test(slug)) continue;
    const photos = [];
    for (const i of p.images ?? []) {
      const src = path.join(from, 'public', i.src), name = path.basename(i.src).replace(/\.\w+$/, '');
      if (!/^\/images\/products\//.test(i.src) || !fs.existsSync(src)) continue;
      const rel = `noire/${slug}/${name}`, big = path.join(NEW, `${rel}.webp`), small = path.join(NEW, `${rel}-s.webp`);
      const ready = path.join(path.dirname(src), `${name}-480.webp`);
      if (!fs.existsSync(big) || fs.statSync(big).mtimeMs < fs.statSync(src).mtimeMs) {
        fs.mkdirSync(path.dirname(big), { recursive: true });
        fs.copyFileSync(src, big);
        fs.copyFileSync(fs.existsSync(ready) ? ready : src, small);
        made++;
      }
      keep.add(`${rel}.webp`); keep.add(`${rel}-s.webp`);
      photos.push({ src: `/new/${rel}.webp`, thumb: `/new/${rel}-s.webp`, kind: str(i.kind, 20) });
    }
    if (!photos.length) continue;
    out.push({
      id: `n-${slug}`, brand: 'noire', group: p.line === 'wire' ? 'wire' : 'pieces', name: str(p.name, 80), category: category(p.category),
      colours: coloursIn(p.finish === 'black-gold' ? 'black gold' : p.finish, p.colours, p.look), text: str(p.short), tag: str(p.id, 20), photos,
    });
  }
  return { list: out, made };
}

/** Brings both brands in. A brand whose folder is missing keeps what was brought in before. */
export async function bring({ winnieeFrom = FROM.winniee, noireFrom = FROM.noire } = {}) {
  const sharp = borrow('sharp');
  if (!sharp) throw new Error('sharp wasn’t found in the site’s node_modules');
  fs.mkdirSync(NEW, { recursive: true });
  const before = list(), keep = new Set(), designs = [];
  let made = 0;
  for (const [brand, run] of [['winniee', () => winniee(sharp, winnieeFrom, keep)], ['noire', () => noire(noireFrom, keep)]]) {
    try {
      const r = await run(); designs.push(...r.list); made += r.made;
    } catch (e) {
      console.error(`${brand}: ${e.message}; keeping the last import`);
      for (const d of before.filter((x) => x.brand === brand)) { designs.push(d); for (const p of d.photos) { keep.add(p.src.slice(5)); keep.add(p.thumb.slice(5)); } }
    }
  }
  // Pictures of designs that are gone.
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  for (const f of walk(NEW)) { const rel = path.relative(NEW, f).split(path.sep).join('/'); if (rel.endsWith('.webp') && !keep.has(rel)) fs.rmSync(f); }
  fs.writeFileSync(INDEX, JSON.stringify({ at: new Date().toISOString(), designs }));
  const count = (b, g) => designs.filter((d) => d.brand === b && (!g || d.group === g)).length;
  return { winniee: count('winniee'), reels: count('winniee', 'reels'), new: count('winniee', 'new'), noire: count('noire'), pieces: count('noire', 'pieces'), wire: count('noire', 'wire'), made };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = await bring();
  console.log(`Winniee ${r.winniee} (reels ${r.reels}, new ${r.new}) · Noire ${r.noire} (pieces ${r.pieces}, wire ${r.wire}) · ${r.made} pictures made`);
}
