// Playwright/CDP browser automation & local library cache for Google Flow Music (flowmusic.app).
// Generates Lyria tracks using your signed-in Google account & Flow credits, caches them under
// data/flow/music-library/ for zero-credit reuse, and verifies audio streams via ffprobe.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { borrow, ffmpeg } from '../paths.mjs';
import {
  checkCdpHealth,
  detectAuthOrGate,
  detectErrorBanner,
  findFirst,
  hasPersistentProfile,
  openFlowSession,
  withBrowserLock,
} from './browser.mjs';
import { MUSIC_LIBRARY_DIR, ensureDirs, envConfig, loadMusicSelectors } from './config.mjs';
import { reserveMusicTrack } from './credits.mjs';

const run = promisify(execFile);

const STYLE_PROMPTS = {
  haldi: 'Warm festive Indian acoustic instrumental, gentle acoustic guitar, soft flute and delicate tabla groove, joyful sunlit Haldi morning mood, clean mix, no vocals, 92 BPM',
  sunroom: 'Warm sunlit lo-fi Indian acoustic instrumental, soft nylon guitar, subtle santoor plucks, airy morning ambience, boutique luxury craft feel, no vocals, 86 BPM',
  bloom: 'Delicate dreamy floral acoustic instrumental, soft piano arpeggios, warm strings, gentle acoustic guitar, romantic Indian boutique jewellery mood, no vocals, 84 BPM',
  tide: 'Calm minimalist ambient acoustic instrumental, soft felt piano, subtle shimmering pads, serene coastal breeze luxury mood, no vocals, 80 BPM',
  nocturne: 'Intimate warm evening luxury instrumental, mellow cello, soft acoustic guitar, velvety lo-fi warmth, understated elegance, no vocals, 78 BPM',
  serial: 'Warm, charming Indian slice-of-life acoustic instrumental underscore, soft piano and gentle guitar with playful romantic undertone, light enough for Hindi dialogue, no vocals, 88 BPM',
};

function libraryIndexPath() {
  ensureDirs();
  return path.join(MUSIC_LIBRARY_DIR(), 'index.json');
}

export function listMusicLibrary() {
  const file = libraryIndexPath();
  if (!fs.existsSync(file)) return [];
  try {
    const items = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(items)) return [];
    return items.filter((item) => item?.filePath && fs.existsSync(item.filePath));
  } catch {
    return [];
  }
}

function writeMusicLibrary(items) {
  fs.writeFileSync(libraryIndexPath(), JSON.stringify(items, null, 2));
}

export function getMusicTrack(id) {
  if (!id) return null;
  return listMusicLibrary().find((t) => t.id === id) || null;
}

export function findReusableTrack({ style = '', instrumental = true, minimum = 0 } = {}) {
  const items = listMusicLibrary().filter((t) => Boolean(t.instrumental) === Boolean(instrumental) && Number(t.durationSec) >= minimum);
  if (!items.length) return null;
  const targetStyle = String(style || '').trim().toLowerCase();
  if (targetStyle && targetStyle !== 'auto') {
    const exact = items.find((t) => String(t.style || '').toLowerCase() === targetStyle);
    return exact || null;
  }
  return items[0];
}

export function saveTrackToLibrary({ filePath, prompt, style = 'sunroom', instrumental = true, durationSec = null, source = 'flow_music', jobId = null }) {
  ensureDirs();
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('Audio file does not exist to save into Flow Music library.');
  }
  const id = `fm-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex')}`;
  const ext = path.extname(filePath).toLowerCase() || '.mp3';
  const storedPath = path.join(MUSIC_LIBRARY_DIR(), `${id}${ext}`);
  if (path.resolve(filePath) !== path.resolve(storedPath)) {
    fs.copyFileSync(filePath, storedPath);
  }
  const track = {
    id,
    filePath: storedPath,
    audioUrl: `/api/flow/music-audio?id=${encodeURIComponent(id)}`,
    prompt: String(prompt || '').trim(),
    style: String(style || 'sunroom').trim().toLowerCase(),
    instrumental: Boolean(instrumental),
    durationSec: durationSec != null ? Math.round(Number(durationSec) * 100) / 100 : null,
    source,
    jobId,
    createdAt: new Date().toISOString(),
  };
  const items = [track, ...listMusicLibrary().filter((t) => t.id !== id)].slice(0, 100);
  writeMusicLibrary(items);
  return track;
}

/**
 * Builds an editorial Google Flow Music (Lyria) prompt matched to a reel script or brand style.
 */
export function buildFlowMusicPrompt({ script = null, style = 'sunroom', instrumental = true, customPrompt = '' } = {}) {
  const manual = String(customPrompt || '').trim();
  if (manual) {
    if (instrumental && !/\b(?:instrumental|no vocals?|without vocals?)\b/i.test(manual)) {
      return `${manual}, instrumental only, no vocals`;
    }
    return manual;
  }
  const styleKey = String(style || script?.style || 'sunroom').trim().toLowerCase();
  const base = STYLE_PROMPTS[styleKey] || STYLE_PROMPTS.sunroom;
  const titleHint = script?.title ? ` Inspired by "${script.title}".` : '';
  const vocalNote = instrumental ? ' Pure instrumental background underscore, no singing or lyrics.' : '';
  return `${base}.${titleHint}${vocalNote}`.trim();
}

export async function probeAudioTrack(filePath) {
  const bin = ffmpeg();
  if (!bin) return { valid: fs.existsSync(filePath) && fs.statSync(filePath).size > 2048, durationSec: null };
  const ffprobe = path.join(path.dirname(bin), 'ffprobe' + path.extname(bin));
  try {
    const { stdout } = await run(
      ffprobe,
      ['-v', 'error', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', filePath],
      { windowsHide: true, timeout: 15000 },
    );
    const parsed = JSON.parse(stdout || '{}');
    const hasAudio = (parsed.streams || []).some((s) => s.codec_type === 'audio');
    const durationSec = Number(parsed.format?.duration || 0);
    return { valid: hasAudio && durationSec >= 3, durationSec: Number.isFinite(durationSec) ? durationSec : null };
  } catch {
    return { valid: false, durationSec: null };
  }
}

async function collectAudioUrls(page, selectors) {
  const urls = new Set();
  const sels = [...new Set(['audio', ...(selectors.audioElement || ['audio[src]', 'audio source[src]'])])];
  for (const sel of sels) {
    const found = await page.locator(sel).evaluateAll((els) =>
      els.map((el) => el.getAttribute('src') || el.currentSrc || '').filter(Boolean),
    ).catch(() => []);
    for (const u of found) urls.add(u);
  }
  return urls;
}

function extFromAudioMeta(url = '', contentType = '') {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('wav') || /\.wav(?:$|\?)/i.test(url)) return '.wav';
  if (ct.includes('mp4') || ct.includes('m4a') || /\.m4a(?:$|\?)/i.test(url)) return '.m4a';
  if (ct.includes('ogg') || /\.ogg(?:$|\?)/i.test(url)) return '.ogg';
  return '.mp3';
}

async function saveAudioFromUrl(page, audioUrl, destBasePath) {
  if (audioUrl.startsWith('http://') || audioUrl.startsWith('https://')) {
    try {
      const res = await page.context().request.get(audioUrl);
      if (res.ok()) {
        const body = await res.body();
        if (body && body.length > 8192) {
          const headers = typeof res.headers === 'function' ? res.headers() : {};
          const ext = extFromAudioMeta(audioUrl, headers['content-type']);
          const finalPath = destBasePath.replace(/\.[^.]+$/, ext);
          fs.writeFileSync(finalPath, body);
          return finalPath;
        }
      }
    } catch {}
  }
  const { b64, ct } = await page.evaluate(async (u) => {
    const r = await fetch(u, { credentials: 'include' });
    if (!r.ok) throw new Error(`Page audio fetch failed (${r.status})`);
    const buf = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) {
      bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    }
    return { b64: btoa(bin), ct: r.headers.get('content-type') || '' };
  }, audioUrl);
  const ext = extFromAudioMeta(audioUrl, ct);
  const finalPath = destBasePath.replace(/\.[^.]+$/, ext);
  fs.writeFileSync(finalPath, Buffer.from(b64, 'base64'));
  return finalPath;
}

async function findMusicComposerSubmitButton(input) {
  if (!input) return null;
  try {
    const group = input.locator('xpath=ancestor::*[count(.//button) >= 1][1]//button[not(@disabled)]');
    const total = await group.count();
    for (let i = total - 1; i >= 0; i--) {
      const btn = group.nth(i);
      if (!(await btn.isVisible({ timeout: 250 }).catch(() => false))) continue;
      const aria = (await btn.getAttribute('aria-label').catch(() => '')) || '';
      const text = (await btn.innerText().catch(() => '')) || '';
      const label = `${aria} ${text}`.trim();
      if (/^(?:close|clear|cancel|dismiss|instrumental|x|×)$/i.test(label)) continue;
      return btn;
    }
  } catch {}
  return null;
}

/**
 * Checks whether Google Flow Music automation is ready (via real Chrome CDP, persistent profile,
 * or cached Flow Music library tracks).
 */
export async function checkFlowMusicProvider(cfg = envConfig(), { fetchImpl = fetch } = {}) {
  const library = listMusicLibrary();
  const cdp = await checkCdpHealth(cfg.flowCdpUrl, { fetchImpl });
  const hasProfile = hasPersistentProfile(cfg);
  const hasPw = Boolean(borrow('playwright'));

  if (cdp.configured) {
    return {
      provider: 'flow_music',
      mode: 'cdp',
      ready: hasPw && cdp.reachable,
      cdpReachable: cdp.reachable,
      libraryCount: library.length,
      detail: !hasPw
        ? 'Install playwright to drive Google Flow Music'
        : cdp.reachable
          ? `Connected to Chrome CDP (${cdp.browser}) · ${library.length} cached tracks`
          : `Chrome CDP not reachable at ${cfg.flowCdpUrl} (run Start Chrome for Flow.cmd) · ${library.length} cached tracks`,
    };
  }

  return {
    provider: 'flow_music',
    mode: 'persistent',
    ready: hasPw && hasProfile,
    cdpReachable: false,
    libraryCount: library.length,
    detail: !hasPw
      ? 'Install playwright to drive Google Flow Music'
      : hasProfile
        ? `Persistent browser profile ready (${cfg.flowMusicUrl}) · ${library.length} cached tracks`
        : `Not signed in yet (run npm run flow:login or set FLOW_CDP_URL) · ${library.length} cached tracks`,
  };
}

/**
 * Generates an audio track in Google Flow Music (flowmusic.app) using your signed-in Google account
 * and Flow credits, or reuses a cached track from data/flow/music-library/ when reuseLibrary=true.
 */
export async function generateFlowMusicTrack({
  prompt = '',
  script = null,
  style = 'sunroom',
  instrumental = true,
  outDir = null,
  jobId = 'flow-music',
  reuseLibrary = false,
  timing = null,
  minWaitMs = 6000,
  headless,
  onProgress = () => {},
  cfg = envConfig(),
  sessionFactory = null,
} = {}) {
  ensureDirs();
  let finalPrompt = buildFlowMusicPrompt({ script, style, instrumental, customPrompt: prompt });

  if (timing) {
    const reveal = timing[0]+timing[1];
    finalPrompt += ` At least 30 seconds. Begin with a distinct pluck at zero, no silent intro. Leave room for speech. Build tension until ${reveal.toFixed(1)}s, land a bright musical accent on the reveal, then resolve softly around ${(reveal+timing[2]+timing[3]).toFixed(1)}s. No abrupt ending.`;
  }
  if (reuseLibrary && !prompt.trim()) {
    const cached = findReusableTrack({ style, instrumental, minimum: timing ? 29 : 0 });
    if (cached && fs.existsSync(cached.filePath)) {
      onProgress(`Reusing cached Google Flow Music track (${cached.id}, 0 credits)...`);
      return {
        trackPath: cached.filePath,
        durationSec: cached.durationSec,
        prompt: cached.prompt,
        style: cached.style,
        instrumental: cached.instrumental,
        cached: true,
        track: cached,
      };
    }
  }

  const selectors = loadMusicSelectors();
  const targetDir = outDir || MUSIC_LIBRARY_DIR();
  fs.mkdirSync(targetDir, { recursive: true });

  return withBrowserLock(async () => {
    const session = sessionFactory
      ? await sessionFactory({ headless: headless ?? cfg.headless, cfg })
      : await openFlowSession({ headless: headless ?? cfg.headless, cfg });

    try {
      const { page } = session;
      onProgress(`Opening Google Flow Music (${cfg.flowMusicUrl})...`);
      await page.goto(cfg.flowMusicUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(2500);
      await detectAuthOrGate(page, { appName: 'Google Flow Music' });

      const beforeAudios = await collectAudioUrls(page, selectors);
      const networkAudioHits = [];
      const networkAudioUrls = [];
      let acceptAfterMs = Number.POSITIVE_INFINITY;
      const onResponse = async (res) => {
        try {
          if (Date.now() < acceptAfterMs) return;
          if (!res.ok()) return;
          const url = res.url();
          if (beforeAudios.has(url)) return;
          const ct = String((await res.headerValue?.('content-type')) || res.headers?.()['content-type'] || '').toLowerCase();
          const isAudio = ct.startsWith('audio/') || /\.(?:mp3|wav|m4a|ogg)(?:$|\?)/i.test(url);
          if (!isAudio) return;
          networkAudioUrls.push(url);
          if (res.status?.() === 206) return;
          const buf = await res.body().catch(() => null);
          if (buf && buf.length >= 64 * 1024) {
            networkAudioHits.push({ url, contentType: ct, buffer: buf });
          }
        } catch {}
      };
      page.on?.('response', onResponse);

      try {
        const input = await findFirst(page, selectors.promptInput, 15000);
        if (!input) {
          await page.screenshot({ path: path.join(targetDir, 'debug-flow-music.png'), fullPage: true }).catch(() => {});
          throw new Error('Could not find Google Flow Music prompt input. Saved debug-flow-music.png; update data/flow/music-selectors.json if the UI changed.');
        }

        let toggle;
        const enabled = async () => {
          for (const attr of ['aria-pressed','aria-checked','data-state']) {
            const state = await toggle.getAttribute(attr).catch(()=>null);
            if (state !== null) return ['true','on','checked'].includes(state);
          }
          return toggle.evaluate(el=>el.matches('input:checked') || !!el.querySelector('input:checked')).catch(()=>false);
        };
        if (instrumental) {
          const instBtn = await findFirst(page, selectors.instrumentalToggle, 2500);
          toggle = instBtn;
          if (!toggle) {
            onProgress('No separate Instrumental toggle in Flow Music UI; enforcing instrumental via prompt...');
          } else if (!await enabled()) {
            await toggle.click();
            await page.waitForTimeout(300);
          }
        }

        const tagName = await input.evaluate((el) => el.tagName.toLowerCase()).catch(() => 'textarea');
        if (tagName === 'textarea' || tagName === 'input') {
          await input.fill(finalPrompt);
        } else {
          await input.click();
          await page.keyboard.press('Control+A').catch(() => {});
          await page.keyboard.press('Backspace').catch(() => {});
          await page.keyboard.type(finalPrompt, { delay: 5 });
        }

        let genBtn = await findFirst(page, selectors.generateButton, 6000);
        if (!genBtn) {
          genBtn = await findMusicComposerSubmitButton(input);
        }
        if (!genBtn) {
          await page.screenshot({ path: path.join(targetDir, 'debug-flow-music.png'), fullPage: true }).catch(() => {});
          throw new Error('Could not find Google Flow Music Generate/Create button. Saved debug-flow-music.png.');
        }

        if (toggle && !await enabled()) throw Error('Instrumental mode did not stay enabled. No generation submitted.');
        await reserveMusicTrack(page, selectors, jobId, { cfg });
        for (const u of await collectAudioUrls(page, selectors)) beforeAudios.add(u);
        networkAudioHits.length = 0;
        networkAudioUrls.length = 0;
        const submittedAt = Date.now();
        let lastHeartbeatAt = submittedAt;
        acceptAfterMs = submittedAt + Math.max(0, Number(minWaitMs) || 0);
        onProgress('Generating track in Google Flow Music using your Flow credits...');
        await genBtn.click({ timeout: 8000 });

        const deadline = submittedAt + cfg.flowMusicTimeoutMs;
        let savedPath = null;
        const destBase = path.join(targetDir, `flow-music-${Date.now()}.mp3`);

        while (Date.now() < deadline && !savedPath) {
          const refusal = await detectErrorBanner(page, selectors);
          if (refusal) {
            throw new Error(`Google Flow Music refused or paused generation: ${refusal}`);
          }

          const now = Date.now();
          if (now >= acceptAfterMs) {
            while (networkAudioHits.length > 0) {
              const hit = networkAudioHits.pop();
              if (beforeAudios.has(hit.url)) continue;
              const ext = extFromAudioMeta(hit.url, hit.contentType);
              savedPath = destBase.replace(/\.[^.]+$/, ext);
              fs.writeFileSync(savedPath, hit.buffer);
              if (timing && !((await probeAudioTrack(savedPath)).durationSec >= 29)) {
                beforeAudios.add(hit.url);
                savedPath = null;
                continue;
              }
              break;
            }

            if (savedPath) break;
            const afterAudios = await collectAudioUrls(page, selectors);
            let newAudioUrl = null;
            for (const u of afterAudios) {
              if (!beforeAudios.has(u)) {
                newAudioUrl = u;
                break;
              }
            }
            if (!newAudioUrl && networkAudioUrls.length > 0) {
              newAudioUrl = networkAudioUrls.findLast(u=>!beforeAudios.has(u));
            }
            if (newAudioUrl) {
              try {
                savedPath = await saveAudioFromUrl(page, newAudioUrl, destBase);
                if (savedPath && (!timing || (await probeAudioTrack(savedPath)).durationSec >= 29)) break;
                beforeAudios.add(newAudioUrl);
                savedPath = null;
              } catch {}
            }
          }

          if (now - lastHeartbeatAt >= 15000) {
            lastHeartbeatAt = now;
            onProgress(`Still generating track in Google Flow Music (${Math.round((now - submittedAt) / 1000)}s)...`);
          }
          await page.waitForTimeout(2500);
        }

        // Last-resort capture: click visible Download button if audio wasn't exposed as <audio src> or direct audio response.
        if (!savedPath && !timing) {
          const dlBtn = await findFirst(page, selectors.downloadButton, 3000);
          if (dlBtn) {
            const [download] = await Promise.all([
              page.waitForEvent('download', { timeout: 15000 }).catch(() => null),
              dlBtn.click({ timeout: 5000 }).catch(() => {}),
            ]);
            if (download) {
              const suggested = download.suggestedFilename?.() || 'flow-music.mp3';
              const ext = path.extname(suggested) || '.mp3';
              savedPath = destBase.replace(/\.[^.]+$/, ext);
              await download.saveAs(savedPath);
            }
          }
        }

        if (!savedPath || !fs.existsSync(savedPath)) {
          await page.screenshot({ path: path.join(targetDir, 'debug-flow-music.png'), fullPage: true }).catch(() => {});
          throw new Error(`Timed out waiting for Google Flow Music audio after ${Math.round(cfg.flowMusicTimeoutMs / 1000)}s. Saved debug-flow-music.png.`);
        }

        const probe = await probeAudioTrack(savedPath);
        if (!probe.valid || (timing && probe.durationSec < 29)) {
          throw new Error(`Downloaded Flow Music file (${path.basename(savedPath)}) is not playable or too short for a full reel.`);
        }

        const track = saveTrackToLibrary({
          filePath: savedPath,
          prompt: finalPrompt,
          style,
          instrumental,
          durationSec: probe.durationSec,
          source: 'flow_music',
          jobId,
        });

        onProgress(`Saved Google Flow Music track ${track.id} (${probe.durationSec ? `${probe.durationSec.toFixed(1)}s` : 'ready'}).`);
        return {
          trackPath: savedPath,
          durationSec: probe.durationSec,
          prompt: finalPrompt,
          style,
          instrumental,
          cached: false,
          track,
        };
      } finally {
        page.off?.('response', onResponse);
      }
    } finally {
      await session.close();
    }
  });
}
