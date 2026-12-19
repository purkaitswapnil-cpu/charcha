import { updateJob } from './store.mjs';
// Playwright browser automation for Google Flow (labs.google/fx/tools/flow) + ffmpeg 9:16 reel stitching.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { borrow, browserOptions, ffmpeg } from '../paths.mjs';
import { resolveSceneAttachments } from './characters.mjs';
import { PROFILE_DIR, ensureDirs, envConfig, loadSelectors } from './config.mjs';
import { reserveScene } from './credits.mjs';
import { prepareHookOpener } from './hooks.mjs';

function loadPlaywright() {
  const pw = borrow('playwright');
  if (!pw) {
    throw new Error('Playwright is not installed. Run `npm install playwright` or keep the Winniee repo alongside Charcha.');
  }
  return pw;
}

async function launchPersistent({ headless = true } = {}) {
  ensureDirs();
  const pw = loadPlaywright();
  const userDataDir = PROFILE_DIR();
  let lastErr;
  for (const opt of browserOptions()) {
    try {
      return await pw.chromium.launchPersistentContext(userDataDir, {
        headless,
        viewport: { width: 1366, height: 900 },
        acceptDownloads: true,
        ...opt,
      });
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Could not launch Chromium for Google Flow: ${lastErr?.message || lastErr}`);
}

async function findFirst(page, selectorList, timeout = 8000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const sel of selectorList || []) {
      try {
        const loc = page.locator(sel).first();
        if (await loc.isVisible({ timeout: 250 })) return loc;
      } catch {}
    }
    await page.waitForTimeout(300);
  }
  return null;
}

/** Opens a visible Chromium window pointed at Google Flow so the owner can sign in once. */
export async function loginInteractive(cfg = envConfig()) {
  const ctx = await launchPersistent({ headless: false });
  const page = ctx.pages()[0] || (await ctx.newPage());
  await page.goto(cfg.flowProjectUrl, { waitUntil: 'domcontentloaded' });
  console.log(`\nGoogle Flow opened at ${cfg.flowProjectUrl}`);
  console.log(`Profile saved to: ${PROFILE_DIR()}`);
  console.log('Sign into your Google AI Pro account, open your Nisha & Sashi project, then close the browser window.\n');
  await new Promise((resolve) => ctx.once('close', resolve));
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
  for (const sel of selectors.videoElement || ['video[src]']) {
    const found = await page.locator(sel).evaluateAll((els) =>
      els.map((el) => el.getAttribute('src') || el.currentSrc || '').filter(Boolean)
    ).catch(() => []);
    for (const u of found) urls.add(u);
  }
  return urls;
}

async function saveVideoFromPage(page, videoUrl, destPath) {
  if (videoUrl.startsWith('http://') || videoUrl.startsWith('https://')) {
    const res = await page.context().request.get(videoUrl);
    if (!res.ok()) throw new Error(`Video download failed (${res.status})`);
    fs.writeFileSync(destPath, await res.body());
    return;
  }
  // Handle blob: URLs by reading bytes inside the page context.
  const b64 = await page.evaluate(async (u) => {
    const r = await fetch(u);
    const buf = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) {
      bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }, videoUrl);
  fs.writeFileSync(destPath, Buffer.from(b64, 'base64'));
}

async function attachProductImage(page, selectors, imagePath) {
  if (!imagePath || !fs.existsSync(imagePath)) return false;
  const directInput = page.locator((selectors.fileInput || ['input[type="file"]']).join(', ')).first();
  if ((await directInput.count().catch(() => 0)) > 0) {
    await directInput.setInputFiles(imagePath);
    await page.waitForTimeout(1500);
    return true;
  }
  const addBtn = await findFirst(page, selectors.addAssetButton, 5000);
  if (addBtn) {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null),
      addBtn.click(),
    ]);
    if (chooser) {
      await chooser.setFiles(imagePath);
      await page.waitForTimeout(1500);
      return true;
    }
    const revealedInput = page.locator((selectors.fileInput || ['input[type="file"]']).join(', ')).first();
    if ((await revealedInput.count().catch(() => 0)) > 0) {
      await revealedInput.setInputFiles(imagePath);
      await page.waitForTimeout(1500);
      return true;
    }
  }
  return false;
}

/**
 * Drives Google Flow via Playwright to render each scene in job.script.scenes,
 * then stitches all clips into outDir/reel.mp4 + outDir/cover.jpg.
 */
export async function renderJobInFlow(job, { headless, onProgress = () => {}, cfg = envConfig() } = {}) {
  const selectors = loadSelectors();
  const outDir = job.outDir;
  fs.mkdirSync(outDir, { recursive: true });

  const ctx = await launchPersistent({ headless: headless ?? cfg.headless });
  try {
    const page = ctx.pages()[0] || (await ctx.newPage());
    await page.goto(cfg.flowProjectUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(3000);

    if (/accounts\.google\.com/i.test(page.url())) {
      const err = new Error('Google Flow session expired. Run `npm run flow:login` on your machine to sign in again.');
      err.code = 'FLOW_LOGIN_REQUIRED';
      throw err;
    }

    const clips = [];
    const pending = job.script.scenes.filter(sc => !job.sceneFiles?.[sc.sceneNumber] || sc.sceneNumber === job.retryScene);
    for (const scene of job.script.scenes) {
      if (!pending.includes(scene)) {
        clips.push(job.sceneFiles[scene.sceneNumber]);
        continue;
      }
      onProgress(`Rendering scene ${scene.sceneNumber}/${job.script.scenes.length} in Google Flow...`);
      const beforeVideos = await collectVideoUrls(page, selectors);

      const attachments = resolveSceneAttachments(scene, job);
      for (const att of attachments) {
        const ok = await attachProductImage(page, selectors, att.filePath);
        if (!ok) {
          onProgress(`Note: could not auto-attach ${att.role} image (${att.label}) on scene ${scene.sceneNumber}; check data/flow/selectors.json.`);
        }
      }

      const input = await findFirst(page, selectors.promptInput, 15000);
      if (!input) {
        await page.screenshot({ path: path.join(outDir, `debug-scene-${scene.sceneNumber}.png`), fullPage: true }).catch(() => {});
        throw new Error(`Could not find Google Flow prompt input on scene ${scene.sceneNumber}. Saved debug screenshot; update data/flow/selectors.json if Flow's UI changed.`);
      }

      const promptText = buildScenePrompt(scene);
      const tagName = await input.evaluate((el) => el.tagName.toLowerCase()).catch(() => 'textarea');
      if (tagName === 'textarea' || tagName === 'input') {
        await input.fill(promptText);
      } else {
        await input.click();
        await page.keyboard.press('Control+A').catch(() => {});
        await page.keyboard.type(promptText, { delay: 5 });
      }

      const genBtn = await findFirst(page, selectors.generateButton, 10000);
      if (!genBtn) {
        await page.screenshot({ path: path.join(outDir, `debug-scene-${scene.sceneNumber}.png`), fullPage: true }).catch(() => {});
        throw new Error(`Could not find Google Flow Generate button on scene ${scene.sceneNumber}.`);
      }
      await reserveScene(page, selectors, job, scene.sceneNumber, pending.length - pending.indexOf(scene));
      await genBtn.click();

      const deadline = Date.now() + cfg.sceneTimeoutMs;
      let newVideoUrl = null;
      while (Date.now() < deadline) {
        const afterVideos = await collectVideoUrls(page, selectors);
        for (const u of afterVideos) {
          if (!beforeVideos.has(u)) {
            newVideoUrl = u;
            break;
          }
        }
        if (newVideoUrl) break;
        await page.waitForTimeout(3000);
      }

      if (!newVideoUrl) {
        await page.screenshot({ path: path.join(outDir, `debug-scene-${scene.sceneNumber}.png`), fullPage: true }).catch(() => {});
        throw new Error(`Timed out waiting for Google Flow video on scene ${scene.sceneNumber} after ${Math.round(cfg.sceneTimeoutMs / 1000)}s.`);
      }

      const clipPath = path.join(outDir, `take-${job.take}-scene-${String(scene.sceneNumber).padStart(2, '0')}.mp4`);
      await saveVideoFromPage(page, newVideoUrl, clipPath);
      clips.push(clipPath);
      job.sceneFiles = { ...job.sceneFiles, [scene.sceneNumber]: clipPath };
      updateJob(job.id, { sceneFiles:job.sceneFiles });
    }

    if (job.hookClipId) {
      const opener = await prepareHookOpener(job.hookClipId, outDir);
      if (opener?.outPath) {
        onProgress(`Prepending peak-cut hook opener (${opener.clip.name} @ ${opener.clip.cutSec}s)...`);
        clips.unshift(opener.outPath);
      }
    }

    onProgress('Stitching clips into final 9:16 reel with ffmpeg...');
    const { reelPath, coverPath } = await stitchClips(clips, outDir);
    return { clips, reelPath, coverPath };
  } finally {
    await ctx.close().catch(() => {});
  }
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

/**
 * Normalizes every scene clip to 1080x1920 30fps H.264/AAC MP4, concatenates them into
 * outDir/reel.mp4, and extracts outDir/cover.jpg for Instagram Reels.
 */
export async function stitchClips(clipPaths, outDir) {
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
  await runFfmpeg([
    '-y',
    '-f', 'concat', '-safe', '0', '-i', listFile,
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '20',
    '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart',
    reelPath,
  ]);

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
