// New designs: product photos of pieces the owner might make, made in batches outside Charcha (~/personal/winniee/designs).
// Charcha only shows them. `node lib/newdesigns.mjs [designs folder]` copies them in as small webp pictures with an index.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { DATA, borrow } from './paths.mjs';

export const NEW = path.join(DATA, 'new');
const INDEX = path.join(NEW, 'index.json');
let cache = { at: 0, list: [] };

/** Every new design, newest batch first: { id, batch, category, kind, shape, metal, inside, what }. */
export function list() {
  try {
    const at = fs.statSync(INDEX).mtimeMs;
    if (at !== cache.at) cache = { at, list: JSON.parse(fs.readFileSync(INDEX, 'utf8')) };
  } catch { cache = { at: 0, list: [] }; }
  return cache.list;
}

const str = (v, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Copies the batches in. from: the designs folder with gallery/data.json and gh/designs/new/<batch>/. */
export async function bring(from) {
  const sharp = borrow('sharp');
  if (!sharp) throw new Error('sharp wasn’t found in the site’s node_modules');
  const gallery = JSON.parse(fs.readFileSync(path.join(from, 'gallery/data.json'), 'utf8'));
  const root = path.join(from, 'gh/designs/new'), facts = {};
  for (const b of fs.readdirSync(root)) {
    try { Object.assign(facts, JSON.parse(fs.readFileSync(path.join(root, b, 'designs.json'), 'utf8'))); } catch { /* no list */ }
  }
  fs.mkdirSync(NEW, { recursive: true });
  const out = [];
  let made = 0;
  for (const g of gallery.new ?? []) {
    const id = str(g.id, 40);
    if (!/^b\d{2}-\d{4}$/.test(id)) continue;
    const batch = id.slice(0, 3), src = path.join(root, batch, 'out', id, 'product.png');
    if (!fs.existsSync(src)) continue;
    const big = path.join(NEW, `${id}.webp`), small = path.join(NEW, `${id}-s.webp`), at = fs.statSync(src).mtimeMs;
    if (!fs.existsSync(big) || fs.statSync(big).mtimeMs < at) {
      await sharp(src).resize(1080, 1080, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(big);
      await sharp(src).resize(360, 360, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 72 }).toFile(small);
      made++;
    }
    const f = facts[id] ?? {};
    out.push({ id, batch, category: str(g.category ?? f.category, 40), kind: str(g.kind ?? f.kind, 60), shape: str(f.shape, 40), metal: str(f.metal, 40), inside: str(f.inside, 40), what: str(g.what ?? f.what) });
  }
  out.sort((a, b) => b.batch.localeCompare(a.batch) || a.id.localeCompare(b.id));
  const keep = new Set(out.flatMap((x) => [`${x.id}.webp`, `${x.id}-s.webp`]));
  for (const f of fs.readdirSync(NEW)) if (f.endsWith('.webp') && !keep.has(f)) fs.rmSync(path.join(NEW, f));
  fs.writeFileSync(INDEX, JSON.stringify(out));
  return { designs: out.length, made };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const from = process.argv[2] ?? path.join(os.homedir(), 'personal/winniee/designs');
  const r = await bring(from);
  console.log(`${r.designs} new designs, ${r.made} pictures made`);
}
