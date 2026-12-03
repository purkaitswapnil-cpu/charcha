// Prints Noire's catalogue as JSON. Run with: node --experimental-strip-types --no-warnings lib/noire-child.mjs <noire folder>
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = process.argv[2];
const { products } = await import(pathToFileURL(path.join(root, 'src/data/products.ts')).href);
const { designs } = await import(pathToFileURL(path.join(root, 'src/data/wire/designs.ts')).href);
const wire = new Set(designs.map((d) => d.slug));
process.stdout.write(JSON.stringify(products.map((p) => ({
  id: p.id, slug: p.slug, name: p.name, kind: p.kind, category: p.category, short: p.shortDescription, look: p.look,
  finish: p.finish, colours: p.colours ?? null, tags: p.tags ?? [], line: wire.has(p.slug) ? 'wire' : 'pieces',
  images: (p.images ?? []).map((i) => ({ src: i.src, kind: i.kind, colour: i.colour ?? null })),
}))));
