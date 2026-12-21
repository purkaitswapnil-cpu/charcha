// Loads Winniee's ~2.4k resin jewellery renders from local data/new/index.json or Charcha's live index.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DATA, ffmpeg } from '../paths.mjs';
import { CATALOG_CACHE_FILE, ensureDirs, envConfig } from './config.mjs';

function normalizeIndex(raw, baseUrl) {
  const designs = Array.isArray(raw) ? raw : raw?.designs ?? [];
  const origin = baseUrl ? new URL(baseUrl).origin : '';
  return designs
    .filter((d) => d && d.id && Array.isArray(d.photos) && d.photos.length > 0)
    .map((d) => ({
      id: String(d.id),
      brand: String(d.brand || 'winniee').toLowerCase(),
      group: String(d.group || 'new').toLowerCase(),
      name: String(d.name || d.id),
      category: String(d.category || 'jewellery').toLowerCase(),
      colours: Array.isArray(d.colours) ? d.colours.map((c) => String(c).toLowerCase()) : [],
      text: String(d.text || ''),
      photos: d.photos.map((p) => {
        const src = String(p.src || '');
        const thumb = String(p.thumb || src);
        return {
          kind: String(p.kind || 'product'),
          src,
          thumb,
          url: src.startsWith('http') ? src : origin ? `${origin}${src}` : '',
          thumbUrl: thumb.startsWith('http') ? thumb : origin ? `${origin}${thumb}` : '',
        };
      }),
    }));
}

/** Loads designs from local data/new/index.json first, falling back to Charcha's live URL + local cache. */
export async function loadCatalog({ forceRefresh = false, catalogUrl } = {}) {
  ensureDirs();
  const cfg = envConfig();
  const url = catalogUrl || cfg.catalogUrl;
  const localIndex = path.join(DATA, 'new', 'index.json');

  if (!forceRefresh && fs.existsSync(localIndex)) {
    const raw = JSON.parse(fs.readFileSync(localIndex, 'utf8'));
    const list = normalizeIndex(raw, url);
    if (list.length > 0) return { source: 'local', items: list };
  }

  const cacheFile = CATALOG_CACHE_FILE();
  if (!forceRefresh && fs.existsSync(cacheFile)) {
    const stat = fs.statSync(cacheFile);
    const ageHours = (Date.now() - stat.mtimeMs) / 3600000;
    if (ageHours < 24) {
      const raw = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
      const list = normalizeIndex(raw, url);
      if (list.length > 0) return { source: 'cache', items: list };
    }
  }

  const res = await fetch(url);
  if (!res.ok) {
    if (fs.existsSync(cacheFile)) {
      const raw = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
      return { source: 'stale-cache', items: normalizeIndex(raw, url) };
    }
    throw new Error(`Catalog fetch failed (${res.status}) from ${url}`);
  }
  const raw = await res.json();
  fs.writeFileSync(cacheFile, JSON.stringify(raw));
  return { source: 'remote', items: normalizeIndex(raw, url) };
}

/**
 * Picks a Winniee resin jewellery render.
 * When shortlistIds is non-empty, prioritizes shortlisted (❤️ loved) pieces exclusively before falling back.
 * Prefers unused items (not in recentIds) and matches optional keyword/category/colour.
 */
export function pickJewellery(items, { query = '', brand = 'winniee', recentIds = [], shortlistIds = [], id = '', random = Math.random } = {}) {
  const recent = new Set(recentIds);
  const shortlist = new Set(shortlistIds || []);

  if (id) {
    const exact = items.find((it) => it.id === id);
    if (exact) {
      const primaryPhoto = exact.photos.find((p) => p.kind === 'product') || exact.photos[0];
      return {
        id: exact.id,
        brand: exact.brand,
        group: exact.group,
        name: exact.name,
        category: exact.category,
        colours: exact.colours,
        text: exact.text,
        shortlisted: shortlist.has(exact.id),
        photoSrc: primaryPhoto.src,
        photoUrl: primaryPhoto.url,
        thumbUrl: primaryPhoto.thumbUrl,
      };
    }
  }

  let pool = items.filter((it) => !brand || it.brand === brand.toLowerCase());
  if (pool.length === 0) pool = items;

  if (shortlist.size > 0) {
    const lovedPool = pool.filter((it) => shortlist.has(it.id));
    if (lovedPool.length > 0) pool = lovedPool;
  }

  const q = query.trim().toLowerCase();
  if (q) {
    const tokens = q.split(/\s+/).filter(Boolean);
    const matches = (list) =>
      list.filter((it) => {
        const hay = `${it.name} ${it.category} ${it.colours.join(' ')} ${it.text} ${it.group}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      });
    const matched = matches(pool);
    if (matched.length > 0) {
      pool = matched;
    } else if (shortlist.size > 0) {
      // Allow explicit keyword searches to find non-shortlisted pieces if no shortlisted match exists.
      const fallback = matches(items.filter((it) => !brand || it.brand === brand.toLowerCase()));
      if (fallback.length > 0) pool = fallback;
    }
  }

  const fresh = pool.filter((it) => !recent.has(it.id));
  const candidates = fresh.length > 0 ? fresh : pool;
  if (candidates.length === 0) return null;

  const chosen = candidates[Math.floor(random() * candidates.length)];
  const primaryPhoto = chosen.photos.find((p) => p.kind === 'product') || chosen.photos[0];
  return {
    id: chosen.id,
    brand: chosen.brand,
    group: chosen.group,
    name: chosen.name,
    category: chosen.category,
    colours: chosen.colours,
    text: chosen.text,
    shortlisted: shortlist.has(chosen.id),
    photoSrc: primaryPhoto.src,
    photoUrl: primaryPhoto.url,
    thumbUrl: primaryPhoto.thumbUrl,
  };
}

function convertToPng(inputPath, outputPath) {
  const bin = ffmpeg();
  if (!bin) return Promise.resolve(false);
  return new Promise((resolve) => {
    const proc = spawn(bin, ['-y', '-i', inputPath, '-frames:v', '1', outputPath], {
      stdio: 'ignore',
      windowsHide: true,
    });
    proc.on('close', (code) => resolve(code === 0 && fs.existsSync(outputPath)));
    proc.on('error', () => resolve(false));
  });
}

/** Downloads (or copies locally) the selected jewellery render into destDir and converts .webp -> .png when ffmpeg is available. */
export async function prepareProductImage(jewellery, destDir) {
  if (!jewellery) return null;
  fs.mkdirSync(destDir, { recursive: true });

  for (const cachedName of ['product.png', 'product.jpg', 'product.jpeg', 'product.webp']) {
    const cachedPath = path.join(destDir, cachedName);
    if (fs.existsSync(cachedPath) && fs.statSync(cachedPath).size > 1024) {
      if (cachedName === 'product.webp') {
        const pngPath = path.join(destDir, 'product.png');
        if (await convertToPng(cachedPath, pngPath)) return pngPath;
      }
      return cachedPath;
    }
  }

  const fallbackPhoto = Array.isArray(jewellery.photos)
    ? (jewellery.photos.find((p) => p.kind === 'product') || jewellery.photos[0] || null)
    : null;
  const photoSrc = jewellery.photoSrc || fallbackPhoto?.src || '';
  const photoUrl = jewellery.photoUrl || fallbackPhoto?.url || '';

  const ext = path.extname(photoSrc || photoUrl.split('?')[0] || '.webp') || '.webp';
  const rawPath = path.join(destDir, `product${ext}`);

  const localRel = photoSrc ? photoSrc.replace(/^\/new\//, '') : '';
  const localFile = photoSrc && path.isAbsolute(photoSrc) && fs.existsSync(photoSrc)
    ? photoSrc
    : localRel ? path.join(DATA, 'new', localRel) : '';
  if (localFile && fs.existsSync(localFile)) {
    fs.copyFileSync(localFile, rawPath);
  } else if (photoUrl) {
    const res = await fetch(photoUrl);
    if (!res.ok) throw new Error(`Failed to download jewellery image (${res.status}): ${photoUrl}`);
    fs.writeFileSync(rawPath, Buffer.from(await res.arrayBuffer()));
  } else {
    throw new Error(`No local file or URL for jewellery piece ${jewellery.id || 'unknown'}`);
  }

  if (ext.toLowerCase() === '.webp') {
    const pngPath = path.join(destDir, 'product.png');
    const converted = await convertToPng(rawPath, pngPath);
    if (converted) return pngPath;
  }
  return rawPath;
}
