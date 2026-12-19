// REST API handlers for Flow Studio (❤️ 2.4k render shortlist, Nisha & Sashi portraits, custom scripts, Canon/Standalone).
import fs from 'node:fs';
import path from 'node:path';
import { envConfig } from './config.mjs';
import { loadCatalog } from './catalog.mjs';
import { findCharacterImage, listCharacterAssets, saveCharacterImage } from './characters.mjs';
import { createAndNotifyDraft } from './daemon.mjs';
import { loadShortlist, setStage, toggleLove } from './shortlist.mjs';
import { listJobs } from './store.mjs';
import { loadStory } from './story.mjs';
import { TelegramClient } from './telegram.mjs';

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

export const FLOW_API = {
  'GET flow/state': async () => {
    const shortlist = loadShortlist();
    return {
      shortlistCount: Object.keys(shortlist.items).length,
      shortlist: shortlist.items,
      characters: listCharacterAssets(),
      story: loadStory(),
      jobs: listJobs(15),
    };
  },

  'GET flow/catalog': async (q = {}) => {
    const { source, items } = await loadCatalog();
    const shortlist = loadShortlist().items;
    const brand = (q.brand || 'winniee').toLowerCase();
    const filter = (q.filter || 'all').toLowerCase();
    const category = (q.category || '').toLowerCase();
    const search = (q.q || '').trim().toLowerCase();
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(100, Math.max(12, Number(q.limit) || 48));

    let list = items.filter((it) => brand === 'all' || it.brand === brand);
    const categories = [...new Set(list.map((it) => it.category).filter(Boolean))].sort();

    if (filter === 'shortlisted') list = list.filter((it) => Boolean(shortlist[it.id]));
    if (category) list = list.filter((it) => it.category === category);
    if (search) {
      const tokens = search.split(/\s+/).filter(Boolean);
      list = list.filter((it) => {
        const hay = `${it.name} ${it.category} ${it.colours.join(' ')} ${it.text}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      });
    }

    const total = list.length;
    const start = (page - 1) * limit;
    const slice = list.slice(start, start + limit).map((it) => {
      const p = it.photos.find((ph) => ph.kind === 'product') || it.photos[0];
      const entry = shortlist[it.id] || null;
      return {
        id: it.id,
        name: it.name,
        category: it.category,
        colours: it.colours,
        text: it.text,
        thumbUrl: p?.thumbUrl || p?.url || '',
        photoUrl: p?.url || '',
        loved: Boolean(entry),
        stage: entry?.stage || null,
      };
    });

    return {
      source,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      shortlistCount: Object.keys(shortlist).length,
      categories,
      items: slice,
    };
  },

  'POST flow/shortlist': async (body = {}) => {
    if (body.stage && body.onlyStage) {
      const entry = setStage(body.id, body.stage);
      return { id: body.id, loved: true, entry };
    }
    return toggleLove(body.id, {
      loved: typeof body.loved === 'boolean' ? body.loved : undefined,
      stage: body.stage || 'shortlisted',
      note: body.note,
    });
  },

  'POST flow/character-image': async (body = {}) => {
    const name = String(body.name || '').trim();
    const dataUrl = String(body.dataUrl || '');
    const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (!name || !m) throw new Error('Expected character name and base64 image dataUrl');
    const ext = m[1].toLowerCase() === 'jpeg' ? '.jpg' : `.${m[1].toLowerCase()}`;
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 10e6) throw new Error('Image too large (max 10 MB)');
    saveCharacterImage(name, buf, ext);
    return { characters: listCharacterAssets() };
  },

  'POST flow/create': async (body = {}) => {
    const cfg = envConfig();
    const tg = body.sendToTelegram === false ? null : new TelegramClient(cfg);
    const canon = body.canon !== false;
    const isUserScript = body.mode === 'user';
    const job = await createAndNotifyDraft({
      kind: 'adhoc',
      canon,
      topic: isUserScript ? '' : String(body.topic || '').trim(),
      userScript: isUserScript ? String(body.userScript || '').trim() : '',
      scriptMode: body.scriptMode === 'polish' ? 'polish' : 'exact',
      productId: String(body.productId || '').trim(),
      forcePromo: body.productId ? true : Boolean(body.forcePromo),
      tg,
      cfg,
    });
    return { job };
  },
};

/** Serves character portrait image bytes for GET /api/flow/character-image?slug=nisha. */
export function serveCharacterImage(url, res) {
  const slug = url.searchParams.get('slug') || '';
  const file = findCharacterImage(slug);
  if (!file || !fs.existsSync(file)) {
    res.writeHead(404).end();
    return true;
  }
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, { 'content-type': MIME[ext] || 'image/png', 'cache-control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
  return true;
}
