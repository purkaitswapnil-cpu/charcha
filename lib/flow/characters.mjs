// Character reference portrait locker for Nisha, Sashi, and any additional characters.
// Portraits saved in data/flow/characters/<slug>.<ext> are auto-attached in Google Flow per scene.
import fs from 'node:fs';
import path from 'node:path';
import { CHARACTER_ASSETS_DIR, ensureDirs, loadCharacters } from './config.mjs';

const EXTS = ['.png', '.jpg', '.jpeg', '.webp'];

export function slugifyCharacter(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function findCharacterImage(name) {
  ensureDirs();
  const slug = slugifyCharacter(name);
  if (!slug) return null;
  const dir = CHARACTER_ASSETS_DIR();
  for (const ext of EXTS) {
    const file = path.join(dir, `${slug}${ext}`);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

export function saveCharacterImage(name, buffer, ext = '.png') {
  ensureDirs();
  const slug = slugifyCharacter(name);
  if (!slug) throw new Error('Character name is required');
  const normExt = ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
  const safeExt = EXTS.includes(normExt) ? normExt : '.png';
  const dir = CHARACTER_ASSETS_DIR();
  for (const oldExt of EXTS) {
    const oldFile = path.join(dir, `${slug}${oldExt}`);
    if (fs.existsSync(oldFile)) fs.rmSync(oldFile, { force: true });
  }
  const dest = path.join(dir, `${slug}${safeExt}`);
  fs.writeFileSync(dest, buffer);
  return dest;
}

export function listCharacterAssets() {
  const bible = loadCharacters();
  return (bible.characters || []).map((c) => {
    const slug = slugifyCharacter(c.flowReferenceName || c.name);
    const imagePath = findCharacterImage(c.flowReferenceName || c.name);
    return {
      name: c.name,
      slug,
      description: c.description,
      speakingStyle: c.speakingStyle,
      hasImage: Boolean(imagePath),
      imagePath,
      imageUrl: imagePath ? `/api/flow/character-image?slug=${encodeURIComponent(slug)}&v=${fs.statSync(imagePath).mtimeMs}` : null,
    };
  });
}

/**
 * Resolves all reference images to attach for a given scene:
 * 1. Reference portrait for each character present in scene.characters (e.g. Nisha, Sashi)
 * 2. The Winniee resin jewellery render when scene.useProductImage is true
 */
export function resolveSceneAttachments(scene, job) {
  const attachments = [];
  const seen = new Set();

  for (const charName of scene?.characters || []) {
    const imgPath = findCharacterImage(charName);
    if (imgPath && !seen.has(imgPath)) {
      seen.add(imgPath);
      attachments.push({ role: 'character', label: charName, filePath: imgPath });
    }
  }

  if (scene?.useProductImage && job?.productImagePath && fs.existsSync(job.productImagePath) && !seen.has(job.productImagePath)) {
    seen.add(job.productImagePath);
    attachments.push({
      role: 'product',
      label: job.script?.jewellery?.name || 'Winniee Jewellery',
      filePath: job.productImagePath,
    });
  }

  return attachments;
}
