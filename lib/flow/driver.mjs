import { checkMedia } from './reel-quality.mjs';
import { updateJob } from './store.mjs';
// Playwright/CDP browser automation for Google Flow (flow.google.com / labs.google/fx/tools/flow)
// + ffmpeg 9:16 reel stitching with optional Google Flow Music background underscore mixing.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ffmpeg } from '../paths.mjs';
import {
  detectAuthOrGate,
  detectErrorBanner,
  findFirst,
  loginAllInteractive,
  openFlowSession,
  withBrowserLock,
} from './browser.mjs';
import { resolveSceneAttachments } from './characters.mjs';
import { envConfig, loadSelectors } from './config.mjs';
import { reserveScene } from './credits.mjs';
import { prepareHookOpener } from './hooks.mjs';

/** Opens a visible Chrome/Chromium window pointed at Google Flow & Flow Music so the owner can sign in once. */
export async function loginInteractive(cfg = envConfig()) {
  return loginAllInteractive(cfg);
}

function buildScenePrompt(scene) {
  const parts = [scene.visualPrompt];
  if (scene.dialogueHindi && !scene.visualPrompt.includes(scene.dialogueHindi)) {
    parts.push(`Spoken Hindi dialogue: ${scene.dialogueHindi}`);
  }
  return parts.join('\n');
}

async function collectVideoUrls(page, selectors) {
  const urls = new Set();
  const sels = [...new Set(['video', ...(selectors.videoElement || ['video[src]', 'video source[src]'])])];
  for (const sel of sels) {
    const found = await page.locator(sel).evaluateAll((els) =>
      els.map((el) => el.getAttribute('src') || el.currentSrc || '').filter(Boolean),
    ).catch(() => []);
    for (const u of found) urls.add(u);
  }
  return urls;
}

async function collectThumbnailUrls(page) {
  const urls = new Set();
  const found = await page
    .locator('img[alt*="Generated video thumbnail" i], img[src*="/asb/"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('src') || el.currentSrc || '').filter(Boolean))
    .catch(() => []);
  for (const u of found) urls.add(u);
  return urls;
}

function isValidVideoBuffer(buf) {
  if (!buf || buf.length < 8192) return false;
  const head = buf.subarray(0, 48).toString('utf8').trimStart();
  if (/^(?:<!doctype|<html|\{\s*"error")/i.test(head)) return false;
  return true;
}

function isValidSavedVideo(filePath) {
  try {
    if (!fs.existsSync(filePath)) return false;
    const size = fs.statSync(filePath).size;
    if (size < 8192) return false;
    const fd = fs.openSync(filePath, 'r');
    const headBuf = Buffer.alloc(48);
    fs.readSync(fd, headBuf, 0, 48, 0);
    fs.closeSync(fd);
    return isValidVideoBuffer( Buffer.concat([headBuf, Buffer.alloc(8192)]) );
  } catch {
    return false;
  }
}

async function saveVideoFromPage(page, videoUrl, destPath) {
  if (videoUrl.startsWith('http://') || videoUrl.startsWith('https://')) {
    try {
      const res = await page.context().request.get(videoUrl);
      if (res.ok()) {
        const body = await res.body();
        if (isValidVideoBuffer(body)) {
          fs.writeFileSync(destPath, body);
          return;
        }
      }
    } catch {}
  }
  // Handle blob: URLs or authenticated URLs by fetching inside the page context with browser cookies.
  const b64 = await page.evaluate(async (u) => {
    const r = await fetch(u, { credentials: 'include' });
    if (!r.ok) throw new Error(`Page video fetch failed (${r.status})`);
    const buf = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) {
      bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }, videoUrl);
  const decoded = Buffer.from(b64, 'base64');
  if (!isValidVideoBuffer(decoded)) {
    throw new Error(`Downloaded video clip was invalid or too small (${decoded.length} bytes)`);
  }
  fs.writeFileSync(destPath, decoded);
}

async function findClipDownloadButton(page) {
  const candidates = page.locator('button, a');
  const count = await candidates.count().catch(() => 0);
  for (let i = count - 1; i >= 0; i--) {
    const el = candidates.nth(i);
    if (!(await el.isVisible({ timeout: 200 }).catch(() => false))) continue;
    const aria = (await el.getAttribute('aria-label').catch(() => '')) || '';
    const text = (await el.innerText().catch(() => '')) || '';
    const label = `${aria} ${text}`.trim();
    if (/download/i.test(label) && !/collection/i.test(label)) {
      return el;
    }
  }
  return null;
}

async function tryDownloadViaButton(page, btn, destPath) {
  if (!btn) return false;
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 10000 }).catch(() => null),
    btn.click({ timeout: 5000 }).catch(() => {}),
  ]);
  if (dl) {
    await dl.saveAs(destPath);
    if (isValidSavedVideo(destPath)) return true;
  }
  // Clicking Download may open a quality menu ("Original size (720p)", "720p", "MP4", etc.).
  const menuChoice = await findFirst(
    page,
    [
      '[role="menuitem"]:has-text("720p")',
      '[role="menuitem"]:has-text("Original")',
      '[role="menuitem"]:has-text("1080p")',
      '[role="menuitem"]:has-text("MP4")',
      '[role="menuitem"]:has-text("Download")',
      'button:has-text("720p")',
      'button:has-text("Original")',
    ],
    2500,
  );
  if (menuChoice) {
    const [dl2] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }).catch(() => null),
      menuChoice.click({ timeout: 5000 }).catch(() => {}),
    ]);
    if (dl2) {
      await dl2.saveAs(destPath);
      if (isValidSavedVideo(destPath)) return true;
    }
  }
  return false;
}

async function downloadVideoFromThumbnail(
  page,
  thumbUrl,
  { clipPath, beforeVideos, networkVideos, selectors, projectUrl, onProgress = () => {} },
) {
  onProgress('New video thumbnail appeared in Google Flow — opening clip to save MP4...');
  const imgs = page.locator('img[alt*="Generated video thumbnail" i], img[src*="/asb/"]');
  const count = await imgs.count().catch(() => 0);
  let targetImg = null;
  for (let i = 0; i < count; i++) {
    const img = imgs.nth(i);
    const src = (await img.getAttribute('src').catch(() => '')) || '';
    if (src === thumbUrl) {
      targetImg = img;
      break;
    }
  }
  if (!targetImg) return false;

  let saved = false;
  try {
    if (targetImg) {
      networkVideos.length = 0;
      await targetImg.click({ force: true, timeout: 5000 });
      // Wait up to 10s for clicking the thumbnail to mount a <video> or stream video/* over the network.
      const waitUntil = Date.now() + 10000;
      let foundVideoUrl = null;
      while (Date.now() < waitUntil) {
        const vids = await collectVideoUrls(page, selectors);
        for (const u of vids) {
          if (!beforeVideos.has(u) && !isLikelyShowcaseVideo(u)) {
            foundVideoUrl = u;
            break;
          }
        }
        if (!foundVideoUrl && networkVideos.length > 0) {
          foundVideoUrl = networkVideos[networkVideos.length - 1];
        }
        if (foundVideoUrl) break;
        await page.waitForTimeout(500);
      }

      if (foundVideoUrl) {
        try {
          await saveVideoFromPage(page, foundVideoUrl, clipPath);
          saved = isValidSavedVideo(clipPath);
        } catch {}
      }
    }

    if (!saved) {
      const dlBtn = await findClipDownloadButton(page);
      if (dlBtn) {
        saved = await tryDownloadViaButton(page, dlBtn, clipPath);
      }
    }

    if (!saved && networkVideos.length > 0) {
      try {
        await saveVideoFromPage(page, networkVideos[networkVideos.length - 1], clipPath);
        saved = isValidSavedVideo(clipPath);
      } catch {}
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(600);
    if (projectUrl && String(page.url() || '') !== projectUrl) {
      await page.goto(projectUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(2000);
    }
  }
  return saved;
}

const SKIP_COMPOSER_BTN_RE = /^(?:close|clear|cancel|dismiss|remove|delete|x|×)$/i;

async function findComposerButton(page, input, position = 'last') {
  if (!input) return null;
  // Walk up from the prompt input to find the surrounding composer card containing action buttons.
  const xpath = 'xpath=ancestor::*[count(.//button) >= 2][1]//button[not(@disabled)]';
  try {
    const group = input.locator(xpath);
    const total = await group.count();
    if (total === 0) return null;
    const visible = [];
    for (let i = 0; i < total; i++) {
      const btn = group.nth(i);
      if (!(await btn.isVisible({ timeout: 300 }).catch(() => false))) continue;
      const aria = (await btn.getAttribute('aria-label').catch(() => '')) || '';
      const text = (await btn.innerText().catch(() => '')) || '';
      const label = `${aria} ${text}`.trim();
      if (SKIP_COMPOSER_BTN_RE.test(aria.trim()) || SKIP_COMPOSER_BTN_RE.test(text.trim())) continue;
      visible.push({ btn, label });
    }
    if (visible.length === 0) return null;

    if (position === 'first') {
      const addMatch = visible.find((item) => /(?:add|attach|upload|media|image|frame|ingredient|\+)/i.test(item.label));
      return (addMatch || visible[0]).btn;
    }

    // Prefer an explicit submit/arrow button if labeled; otherwise take the rightmost/last visible button in the card (white -> button).
    const submitMatch = [...visible].reverse().find((item) => /(?:submit|send|generate|create|run|arrow_forward|→)/i.test(item.label));
    return (submitMatch || visible[visible.length - 1]).btn;
  } catch {}
  return null;
}

async function dismissOverlayIfOpen(page) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const backdrop = page.locator('.cdk-overlay-backdrop-showing, .add-menu-popover-container').first();
    const open = await backdrop.isVisible({ timeout: 250 }).catch(() => false);
    if (!open) return;
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(350);
    const stillOpen = await backdrop.isVisible({ timeout: 200 }).catch(() => false);
    if (stillOpen) {
      const darkBackdrop = page.locator('.cdk-overlay-backdrop-showing').first();
      if (await darkBackdrop.isVisible({ timeout: 150 }).catch(() => false)) {
        await darkBackdrop.click({ position: { x: 8, y: 8 }, force: true }).catch(() => {});
        await page.waitForTimeout(350);
      }
    }
  }
}

async function confirmImageUploadIfPrompted(page) {
  const confirmBtn = await findFirst(
    page,
    [
      '.cdk-overlay-container button:has-text("Crop and Save")',
      '.cdk-overlay-container button:has-text("Crop & Save")',
      '.cdk-overlay-container button:has-text("Add to prompt")',
      '.cdk-overlay-container button:has-text("Use image")',
      '.cdk-overlay-container button:has-text("Insert")',
      '.cdk-overlay-container button:has-text("Apply")',
      '.cdk-overlay-container button:has-text("Done")',
      'button:has-text("Crop and Save")',
      'button:has-text("Crop & Save")',
      'button:has-text("Add to prompt")',
      'button:has-text("Use image")',
      'button:has-text("Save")',
      'button:has-text("Confirm")',
    ],
    3500,
  );
  if (confirmBtn) {
    await confirmBtn.click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(1200);
  }
  await dismissOverlayIfOpen(page);
}

async function snapshotOverlayImages(page) {
  const urls = new Set();
  const found = await page
    .locator('.cdk-overlay-container img, .add-menu-popover-container img')
    .evaluateAll((els) => els.map((el) => el.getAttribute('src') || el.currentSrc || '').filter(Boolean))
    .catch(() => []);
  for (const u of found) urls.add(u);
  return urls;
}

async function selectNewOverlayImageIfStillOpen(page, beforeImgs) {
  const popover = page.locator('.add-menu-popover-container').first();
  if (!(await popover.isVisible({ timeout: 300 }).catch(() => false))) return;
  // Wait up to 8s for the uploaded image tile to finish uploading inside the '+' asset popover, then click it if Flow didn't auto-attach it.
  const waitUntil = Date.now() + 8000;
  while (Date.now() < waitUntil) {
    if (!(await popover.isVisible({ timeout: 200 }).catch(() => false))) return;
    const imgs = page.locator('.add-menu-popover-container img');
    const count = await imgs.count().catch(() => 0);
    for (let i = 0; i < count; i++) {
      const img = imgs.nth(i);
      const src = (await img.getAttribute('src').catch(() => '')) || '';
      if (src && !beforeImgs.has(src) && (await img.isVisible({ timeout: 200 }).catch(() => false))) {
        await img.click({ force: true, timeout: 4000 }).catch(() => {});
        await page.waitForTimeout(1000);
        return;
      }
    }
    await page.waitForTimeout(400);
  }
}

async function rankOverlayUploadButtons(page) {
  const ranked = await page
    .evaluate(() => {
      const root = document.querySelector('.cdk-overlay-container');
      if (!root) return [];
      const nodes = [
        ...root.querySelectorAll('button, [role="button"], [role="menuitem"], label, [mat-menu-item], .mat-mdc-menu-item, a'),
      ];
      const results = [];
      let idx = 0;
      for (const el of nodes) {
        el.removeAttribute('data-charcha-upload-idx');
        if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 8 || rect.height < 8) continue;
        const style = window.getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none') continue;

        const role = (el.getAttribute('role') || '').toLowerCase();
        const cls = String(el.className || '');
        const aria = (el.getAttribute('aria-label') || '').trim();
        const title = (el.getAttribute('title') || el.getAttribute('mattooltip') || '').trim();
        const text = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
        const rawMeta = `${aria} ${title} ${text}`.trim();
        const norm = rawMeta.replace(/[_-]+/g, ' ').toLowerCase();

        // Hard-exclude filter tabs (like "Uploads"), close/clear/search controls, and toggles.
        if (role === 'tab' || el.hasAttribute('aria-pressed') || /\bfilter-segment\b/i.test(cls)) continue;
        if (/^(?:uploads|videos?|scenes?|all|saved|recent|favorites?|close|clear|cancel|dismiss|back|delete|remove|search|x|×)$/i.test(aria || text)) continue;
        if (/\buploads\b/.test(norm) && !/\bupload\b/.test(norm)) continue;

        const inSearchBox = Boolean(el.closest('.search-input-container'));
        let score = 0;
        if (el.querySelector('input[type="file"]') || (el.tagName === 'LABEL' && el.htmlFor)) score += 120;
        if (/\bupload\b/.test(norm)) score += 100;
        if (/\b(?:add photo|add a photo|add image|add media|from device|from computer|choose file|browse)\b/.test(norm)) score += 85;
        if (/\b(?:start frame|ingredient|reference|import|attach)\b/.test(norm)) score += 60;
        if (score === 0 && !inSearchBox && el.tagName === 'BUTTON' && el.closest('.add-menu-popover-container')) {
          score = 20;
        }
        if (inSearchBox && score < 60) continue;
        if (score <= 0) continue;

        const token = String(++idx);
        el.setAttribute('data-charcha-upload-idx', token);
        results.push({ token, score, summary: rawMeta.slice(0, 80) });
      }
      results.sort((a, b) => b.score - a.score);
      return results;
    })
    .catch(() => []);

  return ranked.map((r) => ({
    locator: page.locator(`.cdk-overlay-container [data-charcha-upload-idx="${r.token}"]`).first(),
    score: r.score,
    summary: r.summary,
  }));
}

async function countComposerImages(promptInput) {
  if (!promptInput) return 0;
  try {
    const card = promptInput.locator('xpath=ancestor::*[count(.//button) >= 2][1]');
    return await card.locator('img').count();
  } catch {
    return 0;
  }
}

async function snapshotComposerImages(promptInput) {
  if (!promptInput) return null;
  try {
    const card = promptInput.locator('xpath=ancestor::*[count(.//button) >= 2][1]');
    const srcs = await card.locator('img').evaluateAll((els) => els.map((el) => el.getAttribute('src') || el.currentSrc || '').filter(Boolean));
    return new Set(srcs);
  } catch {
    return null;
  }
}

async function waitForNewComposerImage(page, promptInput, beforeImgs, timeoutMs = 4000) {
  if (!promptInput || beforeImgs === null) return true;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const afterImgs = await snapshotComposerImages(promptInput);
    if (afterImgs) {
      if (afterImgs.size > beforeImgs.size) return true;
      for (const src of afterImgs) {
        if (!beforeImgs.has(src)) return true;
      }
    }
    await page.waitForTimeout(350);
  }
  return false;
}

async function pasteOrDropImageIntoComposer(page, promptInput, imagePath) {
  if (!promptInput || !fs.existsSync(imagePath)) return false;
  await dismissOverlayIfOpen(page);
  const beforeImgs = await snapshotComposerImages(promptInput);
  const beforeCount = await countComposerImages(promptInput);
  const ext = path.extname(imagePath).toLowerCase();
  const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
  const b64 = fs.readFileSync(imagePath).toString('base64');
  const fileName = path.basename(imagePath);

  await promptInput.click({ timeout: 5000 }).catch(() => {});
  await promptInput
    .evaluate(
      (el, { b64Data, name, mimeType }) => {
        const bin = atob(b64Data);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], name, { type: mimeType });
        const dt = new DataTransfer();
        dt.items.add(file);

        try {
          const pasteEvt = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt });
          el.dispatchEvent(pasteEvt);
        } catch {}

        const card = el.closest('form') || el.parentElement || el;
        for (const type of ['dragenter', 'dragover', 'drop']) {
          try {
            const dragEvt = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt });
            card.dispatchEvent(dragEvt);
          } catch {}
        }
      },
      { b64Data: b64, name: fileName, mimeType: mime },
    )
    .catch(() => {});

  await page.waitForTimeout(2200);
  await confirmImageUploadIfPrompted(page);
  if (beforeImgs !== null) {
    return waitForNewComposerImage(page, promptInput, beforeImgs, 3500);
  }
  const afterCount = await countComposerImages(promptInput);
  return afterCount > beforeCount;
}

async function dumpOverlayDebug(page, destPath) {
  try {
    const info = await page.evaluate(() => {
      const root = document.querySelector('.cdk-overlay-container');
      if (!root) return { hasOverlay: false, elements: [] };
      return {
        hasOverlay: true,
        elements: [...root.querySelectorAll('button, [role="button"], [role="menuitem"], label, input, a')].slice(0, 40).map((el) => ({
          tag: el.tagName,
          type: el.getAttribute('type'),
          role: el.getAttribute('role'),
          aria: el.getAttribute('aria-label'),
          cls: String(el.className || '').slice(0, 80),
          text: (el.innerText || el.textContent || '').trim().slice(0, 60),
        })),
      };
    });
    fs.writeFileSync(destPath, JSON.stringify(info, null, 2));
  } catch {}
}

async function attachProductImage(page, selectors, imagePath, promptInput = null, debugDir = null) {
  if (!imagePath || !fs.existsSync(imagePath)) return false;
  const beforeComposerImgs = await snapshotComposerImages(promptInput);
  const fileSel = (selectors.fileInput || ['input[type="file"]']).join(', ');
  const directInput = page.locator(fileSel).first();
  if ((await directInput.count().catch(() => 0)) > 0) {
    await directInput.setInputFiles(imagePath);
    await page.waitForTimeout(2000);
    await confirmImageUploadIfPrompted(page);
    if (await waitForNewComposerImage(page, promptInput, beforeComposerImgs, 3500)) {
      return true;
    }
  }

  let addBtn = promptInput ? await findComposerButton(page, promptInput, 'first') : null;
  if (!addBtn) {
    addBtn = await findFirst(page, selectors.addAssetButton, 4000);
  }
  if (addBtn) {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 2500 }).catch(() => null),
      addBtn.click({ timeout: 5000 }).catch(() => {}),
    ]);
    if (chooser) {
      await chooser.setFiles(imagePath);
      await page.waitForTimeout(2200);
      await confirmImageUploadIfPrompted(page);
      if (await waitForNewComposerImage(page, promptInput, beforeComposerImgs, 4000)) {
        return true;
      }
    }

    await page.waitForTimeout(500);
    const beforeOverlayImgs = await snapshotOverlayImages(page);
    const revealedInput = page.locator(`.cdk-overlay-container ${fileSel}, ${fileSel}`).first();
    if ((await revealedInput.count().catch(() => 0)) > 0) {
      await revealedInput.setInputFiles(imagePath);
      await page.waitForTimeout(2200);
      await selectNewOverlayImageIfStillOpen(page, beforeOverlayImgs);
      await confirmImageUploadIfPrompted(page);
      if (await waitForNewComposerImage(page, promptInput, beforeComposerImgs, 4000)) {
        return true;
      }
    }

    // Google Flow's '+' button opens an Angular CDK popover (.add-menu-popover-container).
    // Rank candidates strictly inside .cdk-overlay-container and exclude plural "Uploads" filter tabs.
    const candidates = await rankOverlayUploadButtons(page);
    for (const cand of candidates.slice(0, 2)) {
      const [menuChooser] = await Promise.all([
        page.waitForEvent('filechooser', { timeout: 4500 }).catch(() => null),
        cand.locator.click({ timeout: 5000 }).catch(() => {}),
      ]);
      if (menuChooser) {
        await menuChooser.setFiles(imagePath);
        await page.waitForTimeout(2500);
        await confirmImageUploadIfPrompted(page);
        await selectNewOverlayImageIfStillOpen(page, beforeOverlayImgs);
        await confirmImageUploadIfPrompted(page);
        if (await waitForNewComposerImage(page, promptInput, beforeComposerImgs, 4000)) {
          return true;
        }
      }
      const postMenuInput = page.locator(`.cdk-overlay-container ${fileSel}, ${fileSel}`).first();
      if ((await postMenuInput.count().catch(() => 0)) > 0) {
        await postMenuInput.setInputFiles(imagePath);
        await page.waitForTimeout(2500);
        await confirmImageUploadIfPrompted(page);
        await selectNewOverlayImageIfStillOpen(page, beforeOverlayImgs);
        await confirmImageUploadIfPrompted(page);
        if (await waitForNewComposerImage(page, promptInput, beforeComposerImgs, 4000)) {
          return true;
        }
      }
    }

    if (debugDir) {
      await dumpOverlayDebug(page, path.join(debugDir, 'debug-attach-dom.json'));
    }
  }

  await dismissOverlayIfOpen(page);

  // Fallback: synthesize paste + drag-and-drop File directly onto the ProseMirror composer.
  if (promptInput && (await pasteOrDropImageIntoComposer(page, promptInput, imagePath))) {
    return true;
  }

  return false;
}

const SHOWCASE_VIDEO_RE = /(?:gstatic\.com\/aitestkitchen|\/showcase\/|\/demos?\/|\/samples?\/|\/landing\/|\/marketing\/|\/onboarding\/|\/promo\/|hero-video|preview-loop)/i;

export function isLikelyShowcaseVideo(url = '') {
  const u = String(url || '').trim();
  if (!u) return true;
  return SHOWCASE_VIDEO_RE.test(u);
}

async function ensureInsideProject(page, selectors, onProgress = () => {}) {
  const url = String(page.url() || '');
  if (/\/project\//i.test(url)) return url;

  const newProjectBtn = await findFirst(
    page,
    selectors.newProjectButton || [
      'button:has-text("New project")',
      'a:has-text("New project")',
      'button[aria-label*="New project" i]',
      'button:has-text("Create project")',
      'button:has-text("+ New project")',
    ],
    6000,
  );
  if (newProjectBtn) {
    onProgress('Opening a clean Google Flow project...');
    await newProjectBtn.click().catch(() => {});
    await page.waitForURL?.(/\/project\//i, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(2500);
  }
  return String(page.url() || '');
}

async function ensureVideoMode(page, selectors) {
  const videoBtn = await findFirst(
    page,
    selectors.videoModeButton || [
      'button[role="tab"]:has-text("Video")',
      'button:has-text("Frames to Video")',
      'button:has-text("Ingredients to Video")',
      'button:has-text("Text to Video")',
    ],
    2000,
  );
  if (videoBtn) {
    const label = (await videoBtn.innerText().catch(() => '')) || '';
    if (/\b(?:720p|1080p|x[1-4])\b/i.test(label)) return;
    const selected = await videoBtn.getAttribute('aria-selected').catch(() => null);
    const pressed = await videoBtn.getAttribute('aria-pressed').catch(() => null);
    if (selected !== 'true' && pressed !== 'true') {
      await videoBtn.click().catch(() => {});
      await page.waitForTimeout(400);
    }
  }
}

async function clearAndTypeComposerPrompt(page, input, promptText) {
  const tagName = await input.evaluate((el) => el.tagName.toLowerCase()).catch(() => 'textarea');
  if (tagName === 'textarea' || tagName === 'input') {
    await input.fill(promptText);
    return;
  }
  await input.click({ timeout: 8000 });
  await page.keyboard.press('Control+A').catch(() => {});
  await page.keyboard.press('Backspace').catch(() => {});
  const remaining = await input.evaluate((el) => (el.innerText || '').trim().length).catch(() => 0);
  if (remaining > 0) {
    await input.evaluate((el) => {
      el.focus();
      document.execCommand?.('selectAll', false, null);
      document.execCommand?.('delete', false, null);
    }).catch(() => {});
  }
  await page.keyboard.type(promptText, { delay: 5 });
}

/**
 * Drives Google Flow via Playwright/CDP to render each scene in job.script.scenes,
 * then stitches all clips (unless skipStitch=true) into outDir/reel.mp4 + outDir/cover.jpg.
 */
export async function renderJobInFlow(
  job,
  {
    headless,
    musicPath = null,
    minWaitMs = 8000,
    skipStitch = false,
    onProgress = () => {},
    cfg = envConfig(),
    sessionFactory = null,
  } = {},
) {
  const selectors = loadSelectors();
  const outDir = job.outDir;
  fs.mkdirSync(outDir, { recursive: true });

  return withBrowserLock(async () => {
    const session = sessionFactory
      ? await sessionFactory({ headless: headless ?? cfg.headless, cfg })
      : await openFlowSession({ headless: headless ?? cfg.headless, cfg });

    try {
      const { page } = session;
      await page.goto(cfg.flowProjectUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(3000);
      await detectAuthOrGate(page, { appName: 'Google Flow' });

      const activeUrl = await ensureInsideProject(page, selectors, onProgress);
      if (!/\/project\//i.test(activeUrl)) {
        await page.screenshot({ path: path.join(outDir, 'debug-flow-home.png'), fullPage: true }).catch(() => {});
        throw new Error(
          `Google Flow stayed on "${activeUrl}" instead of opening a project. Open a project in Chrome and copy its /project/... URL into FLOW_PROJECT_URL in .env.`,
        );
      }

      await ensureVideoMode(page, selectors);
      if (job.kind==='faceless') {
        // Only select explicit labelled controls. Never guess a button by position.
        for (const [key, label] of [['portraitOption','9:16'],['singleOutputOption','x1']]) {
          const option = await findFirst(page, selectors[key] || [
            `[role="radio"][aria-label="${label}"]`, `[role="tab"][aria-label="${label}"]`,
          ],800);
          if (option) {
            const selected = async () => (await option.getAttribute('aria-checked'))==='true' ||
              (await option.getAttribute('aria-selected'))==='true' || (await option.getAttribute('aria-pressed'))==='true';
            if (!await selected()) {
              await option.click();
              await page.waitForTimeout(300);
              if (!await selected()) throw Error(`Verify Flow ${label} before resuming.`);
            }
          } else if (selectors[key]) throw Error(`Cannot find configured Flow ${label} control.`);
          else onProgress(`Flow ${label} control not exposed; verify the project setting manually.`);
        }
      }

      const clips = [];
      const pending = job.script.scenes.filter((sc) => !job.sceneFiles?.[sc.sceneNumber] || sc.sceneNumber === job.retryScene);
      for (const scene of job.script.scenes) {
        if (!pending.includes(scene)) {
          clips.push(job.sceneFiles[scene.sceneNumber]);
          continue;
        }
        onProgress(`Rendering scene ${scene.sceneNumber}/${job.script.scenes.length} in Google Flow...`);
        const beforeVideos = await collectVideoUrls(page, selectors);
        const beforeThumbnails = await collectThumbnailUrls(page);
        const networkVideos = [];
        let acceptAfterMs = Number.POSITIVE_INFINITY;
        const onResponse = async (res) => {
          try {
            if (Date.now() < acceptAfterMs) return;
            if (!res.ok()) return;
            const url = res.url();
            if (beforeVideos.has(url) || isLikelyShowcaseVideo(url)) return;
            const ct = String((await res.headerValue?.('content-type')) || res.headers?.()['content-type'] || '').toLowerCase();
            if (ct.startsWith('video/') || /\.mp4(?:$|\?)/i.test(url)) {
              const rangeHeader = String((await res.headerValue?.('content-range')) || res.headers?.()['content-range'] || '');
              const rangeTotal = Number(rangeHeader.match(/\/(\d+)/)?.[1] || 0);
              const lenHeader = Number((await res.headerValue?.('content-length')) || res.headers?.()['content-length'] || 0);
              const totalSize = rangeTotal || lenHeader;
              if (!totalSize || totalSize > 100 * 1024 || res.status?.() === 206) {
                networkVideos.push(url);
              }
            }
          } catch {}
        };
        page.on?.('response', onResponse);

        try {
          await dismissOverlayIfOpen(page);
          const input = await findFirst(page, selectors.promptInput, 15000);
          if (!input) {
            await page.screenshot({ path: path.join(outDir, `debug-scene-${scene.sceneNumber}.png`), fullPage: true }).catch(() => {});
            throw new Error(`Could not find Google Flow prompt input on scene ${scene.sceneNumber}. Saved debug screenshot; update data/flow/selectors.json if Flow's UI changed.`);
          }

          const attachments = resolveSceneAttachments(scene, job);
          for (const att of attachments) {
            onProgress(`Attaching ${att.role} image (${att.label}) for scene ${scene.sceneNumber}...`);
            const ok = await attachProductImage(page, selectors, att.filePath, input, outDir);
            if (!ok) {
              if (att.role === 'product') {
                await page.screenshot({ path: path.join(outDir, `debug-attach-${scene.sceneNumber}.png`), fullPage: true }).catch(() => {});
                throw new Error(
                  `Could not attach product photo (${att.label}) into Google Flow on scene ${scene.sceneNumber}. Saved debug-attach-${scene.sceneNumber}.png and debug-attach-dom.json in ${outDir}.`,
                );
              }
              onProgress(`Note: could not auto-attach ${att.role} image (${att.label}) on scene ${scene.sceneNumber}; check data/flow/selectors.json.`);
            }
          }

          await dismissOverlayIfOpen(page);
          const promptText = buildScenePrompt(scene);
          await clearAndTypeComposerPrompt(page, input, promptText);
          await page.waitForTimeout(400);

          let genBtn = await findComposerButton(page, input, 'last');
          if (!genBtn) {
            genBtn = await findFirst(page, selectors.generateButton, 6000);
          }
          if (!genBtn) {
            await page.screenshot({ path: path.join(outDir, `debug-scene-${scene.sceneNumber}.png`), fullPage: true }).catch(() => {});
            throw new Error(`Could not find Google Flow Generate/Submit button on scene ${scene.sceneNumber}.`);
          }
          await reserveScene(page, selectors, job, scene.sceneNumber, pending.length - pending.indexOf(scene), { cfg });
          // Snapshot existing videos and generated thumbnails right before clicking Generate.
          for (const u of await collectVideoUrls(page, selectors)) beforeVideos.add(u);
          for (const t of await collectThumbnailUrls(page)) beforeThumbnails.add(t);
          networkVideos.length = 0;
          const submittedAt = Date.now();
          let lastHeartbeatAt = submittedAt;
          acceptAfterMs = submittedAt + Math.max(0, Number(minWaitMs) || 0);
          onProgress(`Submitting scene ${scene.sceneNumber}/${job.script.scenes.length} to Google Flow (waiting for render)...`);
          await genBtn.click({ timeout: 8000 });

          const deadline = submittedAt + cfg.sceneTimeoutMs;
          let newVideoUrl = null;
          let newThumbUrl = null;
          while (Date.now() < deadline) {
            const refusal = await detectErrorBanner(page, selectors);
            if (refusal) {
              await page.screenshot({ path: path.join(outDir, `debug-scene-${scene.sceneNumber}.png`), fullPage: true }).catch(() => {});
              throw new Error(`Google Flow refused or paused scene ${scene.sceneNumber}: ${refusal}`);
            }

            const now = Date.now();
            if (now >= acceptAfterMs) {
              const afterVideos = await collectVideoUrls(page, selectors);
              for (const u of afterVideos) {
                if (!beforeVideos.has(u) && !isLikelyShowcaseVideo(u)) {
                  newVideoUrl = u;
                  break;
                }
              }
              if (!newVideoUrl && networkVideos.length > 0) {
                newVideoUrl = networkVideos[networkVideos.length - 1];
              }
              if (!newVideoUrl) {
                const afterThumbs = await collectThumbnailUrls(page);
                for (const t of afterThumbs) {
                  if (!beforeThumbnails.has(t)) {
                    newThumbUrl = t;
                    break;
                  }
                }
              }
            }
            if (newVideoUrl || newThumbUrl) break;
            if (now - lastHeartbeatAt >= 15000) {
              lastHeartbeatAt = now;
              onProgress(`Still rendering scene ${scene.sceneNumber}/${job.script.scenes.length} in Google Flow (${Math.round((now - submittedAt) / 1000)}s)...`);
            }
            await page.waitForTimeout(3000);
          }

          if (!newVideoUrl && !newThumbUrl) {
            await page.screenshot({ path: path.join(outDir, `debug-scene-${scene.sceneNumber}.png`), fullPage: true }).catch(() => {});
            throw new Error(`Timed out waiting for Google Flow video on scene ${scene.sceneNumber} after ${Math.round(cfg.sceneTimeoutMs / 1000)}s.`);
          }

          const clipPath = path.join(outDir, `take-${job.take}-scene-${String(scene.sceneNumber).padStart(2, '0')}.mp4`);
          if (newVideoUrl) {
            await saveVideoFromPage(page, newVideoUrl, clipPath);
          } else {
            await page.waitForTimeout(1000);
            const saved = await downloadVideoFromThumbnail(page, newThumbUrl, {
              clipPath,
              beforeVideos,
              networkVideos,
              selectors,
              projectUrl: activeUrl,
              onProgress,
            });
            if (!saved) {
              await page.screenshot({ path: path.join(outDir, `debug-scene-${scene.sceneNumber}.png`), fullPage: true }).catch(() => {});
              throw new Error(`Google Flow generated a new video thumbnail on scene ${scene.sceneNumber}, but Charcha could not extract the MP4. Saved debug-scene-${scene.sceneNumber}.png.`);
            }
          }
          if (job.kind === 'faceless') {
            try { await checkMedia(clipPath,'video',3); }
            catch (err) {
              fs.renameSync(clipPath, `${clipPath}.invalid-${Date.now()}`);
              throw err;
            }
          }
          onProgress(`Saved scene ${scene.sceneNumber}/${job.script.scenes.length} clip from Google Flow.`);
          clips.push(clipPath);
          job.sceneFiles = { ...job.sceneFiles, [scene.sceneNumber]: clipPath };
          updateJob(job.id, { sceneFiles: job.sceneFiles });
        } finally {
          page.off?.('response', onResponse);
        }
      }

      if (skipStitch) {
        return { clips, reelPath: null, coverPath: null };
      }

      if (job.hookClipId) {
        const opener = await prepareHookOpener(job.hookClipId, outDir);
        if (opener?.outPath) {
          onProgress(`Prepending peak-cut hook opener (${opener.clip.name} @ ${opener.clip.cutSec}s)...`);
          clips.unshift(opener.outPath);
        }
      }

      onProgress('Stitching clips into final 9:16 reel with ffmpeg...');
      const { reelPath, coverPath } = await stitchClips(clips, outDir, {
        musicPath: musicPath || job.musicPath || null,
      });
      return { clips, reelPath, coverPath };
    } finally {
      await session.close();
    }
  });
}

function runFfmpeg(args) {
  const bin = ffmpeg();
  if (!bin) return Promise.reject(new Error('ffmpeg is not installed or not on PATH'));
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (d) => (stderr += d));
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.trim().split('\n').slice(-4).join(' | ')}`));
    });
  });
}

function hasAudioStream(bin, clipPath) {
  return new Promise((resolve) => {
    const proc = spawn(bin, ['-i', clipPath], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (d) => (stderr += d));
    proc.on('error', () => resolve(false));
    proc.on('close', () => resolve(/Stream #\d+:\d+.*Audio:/i.test(stderr)));
  });
}

function getDurationSec(bin, mediaPath) {
  return new Promise((resolve) => {
    const proc = spawn(bin, ['-i', mediaPath], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (d) => (stderr += d));
    proc.on('error', () => resolve(0));
    proc.on('close', () => {
      const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (!m) return resolve(0);
      resolve(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
    });
  });
}

/**
 * Normalizes every scene clip to 1080x1920 30fps H.264/AAC MP4, concatenates them into
 * outDir/reel.mp4 (optionally mixing in a Google Flow Music track underneath), and extracts outDir/cover.jpg.
 */
export async function stitchClips(clipPaths, outDir, { musicPath = null, musicGain = 0.24 } = {}) {
  if (!Array.isArray(clipPaths) || clipPaths.length === 0) {
    throw new Error('No clips provided to stitch');
  }
  const bin = ffmpeg();
  if (!bin) throw new Error('ffmpeg is not installed or not on PATH');
  fs.mkdirSync(outDir, { recursive: true });

  const normalized = [];
  for (let i = 0; i < clipPaths.length; i++) {
    const target = path.join(outDir, `norm-${String(i + 1).padStart(2, '0')}.mp4`);
    const withAudio = await hasAudioStream(bin, clipPaths[i]);
    const args = withAudio
      ? [
          '-y', '-i', clipPaths[i],
          '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p',
          '-map', '0:v:0', '-map', '0:a:0',
          '-c:v', 'libx264', '-preset', 'fast', '-crf', '21',
          '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
          target,
        ]
      : [
          '-y', '-i', clipPaths[i],
          '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
          '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p',
          '-map', '0:v:0', '-map', '1:a:0',
          '-c:v', 'libx264', '-preset', 'fast', '-crf', '21',
          '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
          '-shortest',
          target,
        ];
    await runFfmpeg(args);
    normalized.push(target);
  }

  const listFile = path.join(outDir, 'concat.txt');
  fs.writeFileSync(listFile, normalized.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));

  const reelPath = path.join(outDir, 'reel.mp4');
  const useMusic = Boolean(musicPath && fs.existsSync(musicPath));
  const concatTarget = useMusic ? path.join(outDir, 'reel-raw.mp4') : reelPath;

  await runFfmpeg([
    '-y',
    '-f', 'concat', '-safe', '0', '-i', listFile,
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '20',
    '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart',
    concatTarget,
  ]);

  if (useMusic) {
    const dur = Math.max(1, await getDurationSec(bin, concatTarget));
    const fadeStart = Math.max(0, dur - 1.2).toFixed(2);
    const gain = Math.max(0.05, Math.min(1.0, Number(musicGain) || 0.24)).toFixed(2);
    await runFfmpeg([
      '-y',
      '-i', concatTarget,
      '-stream_loop', '-1', '-i', musicPath,
      '-filter_complex',
      [
        `[1:a]atrim=duration=${dur},loudnorm=I=-14:TP=-2:LRA=8,aresample=44100,volume=${gain},afade=t=out:st=${fadeStart}:d=1.15[bgm]`,
        '[0:a]highpass=f=80,loudnorm=I=-16:TP=-2:LRA=7,aresample=44100,asplit=2[vo][key]',
        '[bgm][key]sidechaincompress=threshold=0.055:ratio=2.5:attack=18:release=330[bed]',
        '[vo][bed]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.88:level=0:latency=1[aout]',
      ].join(';'),
      '-map', '0:v:0', '-map', '[aout]',
      '-c:v', 'copy',
      '-c:a', 'aac', '-b:a', '192k',
      '-shortest',
      '-movflags', '+faststart',
      reelPath,
    ]);
    try { fs.unlinkSync(concatTarget); } catch {}
  }

  const coverPath = path.join(outDir, 'cover.jpg');
  await runFfmpeg([
    '-y',
    '-ss', '0.5',
    '-i', reelPath,
    '-frames:v', '1',
    '-q:v', '3',
    coverPath,
  ]);

  return { reelPath, coverPath };
}
