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
  for (const sel of selectors.videoElement || ['video[src]']) {
    const found = await page.locator(sel).evaluateAll((els) =>
      els.map((el) => el.getAttribute('src') || el.currentSrc || '').filter(Boolean),
    ).catch(() => []);
    for (const u of found) urls.add(u);
  }
  return urls;
}

async function saveVideoFromPage(page, videoUrl, destPath) {
  if (videoUrl.startsWith('http://') || videoUrl.startsWith('https://')) {
    const res = await page.context().request.get(videoUrl);
    if (!res.ok()) throw new Error(`Video download failed (${res.status()})`);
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
    const selected = await videoBtn.getAttribute('aria-selected').catch(() => null);
    const pressed = await videoBtn.getAttribute('aria-pressed').catch(() => null);
    if (selected !== 'true' && pressed !== 'true') {
      await videoBtn.click().catch(() => {});
      await page.waitForTimeout(400);
    }
  }
}

/**
 * Drives Google Flow via Playwright/CDP to render each scene in job.script.scenes,
 * then stitches all clips (and optional Flow Music track) into outDir/reel.mp4 + outDir/cover.jpg.
 */
export async function renderJobInFlow(
  job,
  {
    headless,
    musicPath = null,
    minWaitMs = 8000,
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

      const clips = [];
      const pending = job.script.scenes.filter((sc) => !job.sceneFiles?.[sc.sceneNumber] || sc.sceneNumber === job.retryScene);
      for (const scene of job.script.scenes) {
        if (!pending.includes(scene)) {
          clips.push(job.sceneFiles[scene.sceneNumber]);
          continue;
        }
        onProgress(`Rendering scene ${scene.sceneNumber}/${job.script.scenes.length} in Google Flow...`);
        const beforeVideos = await collectVideoUrls(page, selectors);
        const networkVideos = [];
        let acceptAfterMs = Number.POSITIVE_INFINITY;
        const onResponse = async (res) => {
          try {
            if (Date.now() < acceptAfterMs) return;
            if (!res.ok()) return;
            const url = res.url();
            if (beforeVideos.has(url) || isLikelyShowcaseVideo(url)) return;
            const ct = String((await res.headerValue?.('content-type')) || res.headers?.()['content-type'] || '').toLowerCase();
            if (ct.startsWith('video/mp4') || /\.mp4(?:$|\?)/i.test(url)) {
              const lenHeader = Number((await res.headerValue?.('content-length')) || res.headers?.()['content-length'] || 0);
              if (!lenHeader || lenHeader > 250 * 1024) {
                networkVideos.push(url);
              }
            }
          } catch {}
        };
        page.on?.('response', onResponse);

        try {
          const attachments = resolveSceneAttachments(scene, job);
          for (const att of attachments) {
            const ok = await attachProductImage(page, selectors, att.filePath);
            if (!ok) {
              if (att.role === 'product') {
                await page.screenshot({ path: path.join(outDir, `debug-attach-${scene.sceneNumber}.png`), fullPage: true }).catch(() => {});
                throw new Error(
                  `Could not attach product photo (${att.label}) into Google Flow on scene ${scene.sceneNumber}. Saved debug-attach-${scene.sceneNumber}.png; update addAssetButton/fileInput in data/flow/selectors.json.`,
                );
              }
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
          await reserveScene(page, selectors, job, scene.sceneNumber, pending.length - pending.indexOf(scene), { cfg });
          // Snapshot existing videos right before clicking Generate so preloaded page clips are ignored.
          for (const u of await collectVideoUrls(page, selectors)) beforeVideos.add(u);
          networkVideos.length = 0;
          acceptAfterMs = Date.now() + Math.max(0, Number(minWaitMs) || 0);
          await genBtn.click();

          const deadline = Date.now() + cfg.sceneTimeoutMs;
          let newVideoUrl = null;
          while (Date.now() < deadline) {
            const refusal = await detectErrorBanner(page, selectors);
            if (refusal) {
              await page.screenshot({ path: path.join(outDir, `debug-scene-${scene.sceneNumber}.png`), fullPage: true }).catch(() => {});
              throw new Error(`Google Flow refused or paused scene ${scene.sceneNumber}: ${refusal}`);
            }

            if (Date.now() >= acceptAfterMs) {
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
          updateJob(job.id, { sceneFiles: job.sceneFiles });
        } finally {
          page.off?.('response', onResponse);
        }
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
      `[1:a]aresample=44100,volume=${gain},afade=t=out:st=${fadeStart}:d=1.15[bgm];[0:a]aresample=44100[vo];[vo][bgm]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.88:level=0[aout]`,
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
