// Designs to be: pieces the owner plans to make, which are not on the site. Each is a folder in data/designs/<slug>
// with design.json (shaped like a product, no price yet) and its pictures: product, detail, styled, her-*.
// They are never added to the site. Posts with their AI pictures carry Instagram's AI label; screenshots kept for reference never go out.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './paths.mjs';

export const DESIGNS = path.join(DATA, 'designs');
const PIC = /\.(jpe?g|png|webp)$/i, SLUG = /^[a-z0-9][a-z0-9-]{1,60}$/;
const CATEGORIES = ['earrings', 'necklaces', 'bracelets-and-bangles', 'anklets'];
const str = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const strs = (v, n = 20, max = 300) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, n) : []);
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

/** What is in the folder, file by file, so a change is noticed. */
export function signature() {
  if (!fs.existsSync(DESIGNS)) return '';
  const out = [];
  for (const slug of fs.readdirSync(DESIGNS).sort()) {
    const dir = path.join(DESIGNS, slug);
    try { for (const f of fs.readdirSync(dir).sort()) { const s = fs.statSync(path.join(dir, f)); out.push(`${slug}/${f}:${s.size}:${Math.round(s.mtimeMs)}`); } } catch { /* not a folder */ }
  }
  return out.join('|');
}

/** Every design with a design.json and at least its product picture, as pieces. taken: the site's own slugs. */
export function list(taken = new Set()) {
  if (!fs.existsSync(DESIGNS)) return [];
  const out = [];
  for (const slug of fs.readdirSync(DESIGNS).sort()) {
    const dir = path.join(DESIGNS, slug);
    if (!SLUG.test(slug) || taken.has(slug) || !fs.statSync(dir).isDirectory()) continue;
    const j = read(path.join(dir, 'design.json'));
    if (!j || !str(j.name)) continue;
    const files = fs.readdirSync(dir).filter((f) => PIC.test(f)), at = (f) => `/designs/${slug}/${f}`;
    const one = (name) => files.find((f) => f.replace(PIC, '').toLowerCase() === name);
    if (!one('product')) continue;
    const stamp = files.map((f) => { const s = fs.statSync(path.join(dir, f)); return `${f}:${s.size}:${Math.round(s.mtimeMs)}`; }).join(',');
    const pics = {
      product: at(one('product')), detail: one('detail') ? at(one('detail')) : null, styled: one('styled') ? at(one('styled')) : null,
      her: files.filter((f) => /^her[-_]/i.test(f)).sort().map(at), more: files.filter((f) => !/^(product|detail|styled|her[-_])/i.test(f)).sort().map(at), stamp,
    };
    const facts = j.facts && typeof j.facts === 'object' ? j.facts : {};
    const short = str(j.short) || str(j.name);
    out.push({
      ...j,
      id: str(j.id) || `design-${slug}`, slug, kind: str(j.kind) || 'product', name: str(j.name, 80), category: CATEGORIES.includes(j.category) ? j.category : 'earrings',
      short, description: strs(j.description, 8, 900).length ? strs(j.description, 8, 900) : [short], gift: str(j.gift) || short,
      styles: strs(j.styles), tags: strs(j.tags), materials: strs(j.materials), colours: strs(j.colours), colour: str(j.colour),
      facts: { ...facts, meaning: str(facts.meaning), outfits: strs(facts.outfits) },
      // A price only once the owner has given one.
      price: typeof j.price === 'number' && j.price > 0 && j.price < 1e6 ? Math.round(j.price) : null,
      // reference: screenshots of someone else's piece, kept as drafts; otherwise made-up pictures (AI).
      pictures: j.pictures === 'reference' ? 'reference' : 'ai',
      availability: 'coming-soon', variants: [], design: true, pics, bounds: undefined, ear: undefined, worn: undefined,
    });
  }
  return out;
}
