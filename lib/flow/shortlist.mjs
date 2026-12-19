// Shortlist ("Love / Double-Tap") curation for Winniee's ~2.4k resin jewellery renders.
// Loved pieces move into the manufacturing shortlist and are prioritized exclusively for promo reels.
import fs from 'node:fs';
import { SHORTLIST_FILE, ensureDirs } from './config.mjs';

const VALID_STAGES = new Set(['shortlisted', 'in_production', 'live']);

export function loadShortlist() {
  ensureDirs();
  const file = SHORTLIST_FILE();
  if (!fs.existsSync(file)) return { items: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { items: parsed?.items && typeof parsed.items === 'object' ? parsed.items : {} };
  } catch {
    return { items: {} };
  }
}

export function saveShortlist(data) {
  ensureDirs();
  fs.writeFileSync(SHORTLIST_FILE(), JSON.stringify(data, null, 2));
  return data;
}

export function toggleLove(id, { loved, stage = 'shortlisted', note = '' } = {}) {
  const key = String(id || '').trim();
  if (!key) throw new Error('Design id is required');
  const data = loadShortlist();
  const exists = Boolean(data.items[key]);
  const nextLoved = typeof loved === 'boolean' ? loved : !exists;

  if (!nextLoved) {
    delete data.items[key];
  } else {
    const safeStage = VALID_STAGES.has(stage) ? stage : 'shortlisted';
    data.items[key] = {
      id: key,
      lovedAt: data.items[key]?.lovedAt || new Date().toISOString(),
      stage: safeStage,
      note: String(note ?? data.items[key]?.note ?? '').trim(),
    };
  }
  saveShortlist(data);
  return { id: key, loved: nextLoved, entry: data.items[key] || null, count: Object.keys(data.items).length };
}

export function setStage(id, stage) {
  if (!VALID_STAGES.has(stage)) throw new Error(`Invalid stage: ${stage}`);
  const data = loadShortlist();
  const key = String(id || '').trim();
  if (!data.items[key]) {
    data.items[key] = { id: key, lovedAt: new Date().toISOString(), stage, note: '' };
  } else {
    data.items[key].stage = stage;
  }
  saveShortlist(data);
  return data.items[key];
}

export function lovedIds() {
  return Object.keys(loadShortlist().items);
}
