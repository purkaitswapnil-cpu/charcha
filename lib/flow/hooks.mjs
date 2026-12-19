// Hook Reference Browser (255 viral Instagram reels) + Hook Clip Locker & Peak-Cut Splicer.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ffmpeg } from '../paths.mjs';
import { FLOW_DATA, ensureDirs } from './config.mjs';
import { loadScoutedReels } from './hook-scout.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF_HOOKS_FILE = path.join(HERE, 'reference-hooks.json');
const VIRAL_1200_FILE = path.join(HERE, 'viral-hooks-1200.json');
const ALLOWED_EXTS = new Set(['.mp4', '.mov', '.webm', '.m4v']);

export function hooksDir() {
  ensureDirs();
  const dir = path.join(FLOW_DATA(), 'hooks');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function indexFile() {
  return path.join(hooksDir(), 'index.json');
}

function readIndex() {
  const file = indexFile();
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeIndex(items) {
  fs.writeFileSync(indexFile(), JSON.stringify(items, null, 2));
  return items;
}

function slugify(s) {
  return String(s || 'hook')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'hook';
}

/**
 * Lists all viral hook links: live Gemini-scored & scouted IG reels + 1,474 fresh high-outlier viral hooks + 255 IG reels.
 * Filterable by platform ('all' | 'instagram' | 'tiktok' | 'scored'), archetype tag, and search text.
 */
export function listReferenceHooks({ tag = '', platform = 'all', search = '', limit = 120 } = {}) {
  const byUrl = new Map();
  const add = (rows, defaultPlatform) => {
    for (const r of rows) {
      if (!r?.url) continue;
      const prev = byUrl.get(r.url) || {};
      byUrl.set(r.url, { platform: defaultPlatform, ...prev, ...r });
    }
  };
  if (fs.existsSync(VIRAL_1200_FILE)) {
    try { add(JSON.parse(fs.readFileSync(VIRAL_1200_FILE, 'utf8')), 'tiktok'); } catch {}
  }
  if (fs.existsSync(REF_HOOKS_FILE)) {
    try { add(JSON.parse(fs.readFileSync(REF_HOOKS_FILE, 'utf8')), 'instagram'); } catch {}
  }
  add(loadScoutedReels(), 'instagram');

  const all = [...byUrl.values()].sort((a, b) => (b.aiScore || 0) - (a.aiScore || 0) || (b.views || 0) - (a.views || 0));
  const tags = [...new Set(all.map((r) => r.tag).filter(Boolean))].sort();
  let items = all;
  const cleanPlatform = String(platform || 'all').trim().toLowerCase();
  const cleanTag = String(tag || '').trim().toLowerCase();
  const cleanSearch = String(search || '').trim().toLowerCase();

  if (cleanPlatform === 'scored') items = items.filter((r) => Number(r.aiScore) > 0);
  else if (cleanPlatform && cleanPlatform !== 'all') items = items.filter((r) => String(r.platform || '').toLowerCase() === cleanPlatform);

  if (cleanTag && cleanTag !== 'all') {
    items = items.filter((r) => String(r.tag || '').toLowerCase() === cleanTag);
  }
  if (cleanSearch) {
    items = items.filter((r) => `${r.hook || ''} ${r.account || ''} ${r.tag || ''} ${r.winnieeHatkeIdea || ''}`.toLowerCase().includes(cleanSearch));
  }
  return {
    total: items.length,
    catalogTotal: all.length,
    tags,
    items: items.slice(0, Math.max(1, Math.min(500, Number(limit) || 120))),
  };
}

/** Lists all user-uploaded hatke 2-3s hook clips in data/flow/hooks/. */
export function listHookClips() {
  const dir = hooksDir();
  return readIndex()
    .filter((entry) => entry?.file && fs.existsSync(path.join(dir, entry.file)))
    .map((entry) => ({
      ...entry,
      videoUrl: `/api/flow/hook-video?id=${encodeURIComponent(entry.id)}`,
    }));
}

export function getHookClip(id) {
  if (!id) return null;
  const dir = hooksDir();
  const entry = readIndex().find((e) => e.id === id);
  if (!entry) return null;
  const filePath = path.join(dir, entry.file);
  if (!fs.existsSync(filePath)) return null;
  return { ...entry, filePath };
}

export function saveHookClip({ name, tag = 'pattern-interrupt', cutSec = 2.5, bridgeLine = '', buffer, ext = '.mp4' }) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Hook clip video buffer is empty');
  }
  const cleanExt = ALLOWED_EXTS.has(String(ext).toLowerCase()) ? String(ext).toLowerCase() : '.mp4';
  const cleanName = String(name || '').trim() || 'Untitled Hook';
  const cleanCut = Math.max(0.5, Math.min(8, Number(cutSec) || 2.5));
  const id = `hook-${slugify(cleanName)}-${crypto.randomBytes(3).toString('hex')}`;
  const file = `${id}${cleanExt}`;
  fs.writeFileSync(path.join(hooksDir(), file), buffer);

  const entry = {
    id,
    name: cleanName,
    tag: String(tag || 'pattern-interrupt').trim().toLowerCase(),
    cutSec: Number(cleanCut.toFixed(2)),
    bridgeLine: String(bridgeLine || '').trim(),
    file,
    createdAt: new Date().toISOString(),
  };
  const next = [entry, ...readIndex()];
  writeIndex(next);
  return { ...entry, videoUrl: `/api/flow/hook-video?id=${encodeURIComponent(entry.id)}` };
}

export function deleteHookClip(id) {
  const dir = hooksDir();
  const list = readIndex();
  const found = list.find((e) => e.id === id);
  if (found?.file) {
    const full = path.join(dir, found.file);
    if (fs.existsSync(full)) fs.unlinkSync(full);
  }
  writeIndex(list.filter((e) => e.id !== id));
  return { deleted: Boolean(found), id };
}

/**
 * Trims a saved hook clip to its exact peak-cut second (0..cutSec) so stitchClips
 * can hard-cut straight from peak impact into Scene 1.
 */
export async function prepareHookOpener(hookClipId, outDir) {
  const clip = getHookClip(hookClipId);
  if (!clip) return null;
  const bin = ffmpeg();
  if (!bin) throw new Error('ffmpeg is not installed or not on PATH');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'hook-opener.mp4');
  await new Promise((resolve, reject) => {
    const proc = spawn(
      bin,
      [
        '-y',
        '-i', clip.filePath,
        '-t', String(clip.cutSec),
        '-c:v', 'libx264', '-preset', 'fast', '-crf', '20',
        '-c:a', 'aac', '-b:a', '128k',
        outPath,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
    );
    let stderr = '';
    proc.stderr.on('data', (d) => (stderr += d));
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Hook trim failed (${code}): ${stderr.trim().split('\n').slice(-3).join(' | ')}`));
    });
  });
  return { outPath, clip };
}
