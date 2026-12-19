// Local Instagram Reels Scout (Playwright persistent profile) + Gemini 2.5 Flash Video-Seeing Hook Analyzer.
// Downloads a clip temporarily via yt-dlp, extracts 5 rapid 0-3s keyframes via ffmpeg, lets Gemini 2.5 Flash
// watch and score the hook out of 100 + write a hatke Winniee recreation brief, then deletes the temp video.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { borrow, browserOptions, ffmpeg } from '../paths.mjs';
import { FLOW_DATA, ensureDirs, envConfig } from './config.mjs';
import { extractJson } from './scriptwriter.mjs';

export const RESEARCHED_ARCHETYPES = [
  'aligned-pattern-interrupt',
  'transformation',
  'plot-twist',
  'serialized-story',
  'pov-gifting',
  'satisfying-asmr',
  'worn-tryon',
  'styling-guide',
  'packing-orders',
];

export function scoutedFile() {
  ensureDirs();
  return path.join(FLOW_DATA(), 'scouted-reels.json');
}

export function igProfileDir() {
  ensureDirs();
  const dir = path.join(FLOW_DATA(), 'ig-profile');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function loadScoutedReels() {
  const file = scoutedFile();
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function upsertScoutedReel(entry) {
  const list = loadScoutedReels();
  const idx = list.findIndex((r) => r.url === entry.url);
  const merged = idx >= 0
    ? { ...list[idx], ...entry, updatedAt: new Date().toISOString() }
    : { ...entry, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  if (idx >= 0) list[idx] = merged;
  else list.unshift(merged);
  fs.writeFileSync(scoutedFile(), JSON.stringify(list, null, 2));
  return merged;
}

/** Extracts 5 rapid keyframes across the critical 0-3s hook window using ffmpeg. */
export async function extractHookFrames(videoPath, outDir, timestamps = [0.1, 0.8, 1.5, 2.2, 3.0]) {
  const bin = ffmpeg();
  if (!bin) throw new Error('ffmpeg is not installed or not on PATH');
  fs.mkdirSync(outDir, { recursive: true });
  const frames = [];
  for (let i = 0; i < timestamps.length; i++) {
    const out = path.join(outDir, `hook-f${i + 1}.jpg`);
    const res = spawnSync(
      bin,
      ['-y', '-ss', String(timestamps[i]), '-i', videoPath, '-frames:v', '1', '-q:v', '4', out],
      { stdio: 'pipe', windowsHide: true },
    );
    if (res.status === 0 && fs.existsSync(out) && fs.statSync(out).size > 200) {
      frames.push({ sec: timestamps[i], path: out });
    }
  }
  if (!frames.length) {
    // Fallback for very short clips (< 0.5s): grab frame 0
    const out = path.join(outDir, 'hook-f1.jpg');
    const res = spawnSync(bin, ['-y', '-i', videoPath, '-frames:v', '1', '-q:v', '4', out], { stdio: 'pipe', windowsHide: true });
    if (res.status === 0 && fs.existsSync(out)) frames.push({ sec: 0, path: out });
  }
  if (!frames.length) throw new Error('Could not extract keyframes from video');
  return frames;
}

/** Temporarily downloads a public Reel/Short/TikTok URL via yt-dlp so ffmpeg can extract 0-3s keyframes. */
export async function downloadTempVideo(url, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const outTemplate = path.join(outDir, 'temp-clip.%(ext)s');
  const args = [
    '--no-playlist',
    '--max-filesize', '40M',
    '-f', 'mp4/best[ext=mp4]/best',
    '-o', outTemplate,
    url,
  ];
  await new Promise((resolve, reject) => {
    const proc = spawn('yt-dlp', args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (d) => (stderr += d));
    proc.on('error', () => reject(new Error('yt-dlp is not installed. Install with: winget install yt-dlp.yt-dlp (Windows) or pip install yt-dlp')));
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`yt-dlp failed (${code}): ${stderr.trim().split('\n').slice(-3).join(' | ')}`));
    });
  });
  const files = fs.readdirSync(outDir).filter((f) => f.startsWith('temp-clip.'));
  if (!files.length) throw new Error('yt-dlp finished without writing a video file');
  return path.join(outDir, files[0]);
}

/**
 * Watches the opening 0-3s of a Reel/Short/MP4 using Gemini 2.5 Flash vision on 5 rapid keyframes,
 * scores the hook 1-100, identifies the peak-cut second, and writes a hatke Winniee resin jewellery recreation brief.
 * Always deletes any temporary downloaded video immediately after frame extraction.
 */
export async function analyzeHookVideo({
  url = '',
  videoPath = '',
  caption = '',
  account = '',
  views = 0,
  cfg = envConfig(),
  fetchImpl = fetch,
  onProgress = () => {},
}) {
  if (!cfg.geminiApiKey) throw new Error('GEMINI_API_KEY is not set in .env');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-hook-watch-'));
  let downloadedPath = '';
  try {
    let sourceVideo = videoPath;
    if (!sourceVideo) {
      if (!url) throw new Error('Provide either a Reel/Short URL or a local videoPath');
      onProgress(`Downloading temporary clip for 0-3s inspection...`);
      downloadedPath = await downloadTempVideo(url, tmpDir);
      sourceVideo = downloadedPath;
    }

    onProgress('Extracting 5 keyframes across 0.1s - 3.0s with ffmpeg...');
    const frames = await extractHookFrames(sourceVideo, tmpDir);

    // Immediately remove temp downloaded video before calling Gemini so no third-party video stays on disk.
    if (downloadedPath && fs.existsSync(downloadedPath)) {
      fs.unlinkSync(downloadedPath);
      downloadedPath = '';
    }

    const parts = [
      {
        text: [
          'You are a viral short-form video creative director for Winniee (an Indian handmade botanical resin jewellery brand with Hindi character serial stars Nisha & Sashi).',
          'You are watching 5 sequential keyframes from the opening 0–3 seconds of a viral short-form video (in chronological order).',
          caption ? `Caption/Context: ${caption}` : '',
          `Classify its hook into ONE archetype from: ${RESEARCHED_ARCHETYPES.join(', ')}.`,
          'Return ONLY valid JSON with these exact keys:',
          JSON.stringify({
            score: 88,
            archetype: 'aligned-pattern-interrupt',
            visualHook0to3s: 'Exact visual action happening in seconds 0 to 3',
            peakCutSec: 2.1,
            whyItWorks: 'One sharp sentence on the scroll-stop psychology',
            winnieeHatkeIdea: 'How Winniee creative team can shoot or prompt a 100% original hatke version for real-flower resin jewellery or Nisha & Sashi (include Hindi/Hinglish 1-line bridge)',
          }),
        ].filter(Boolean).join('\n'),
      },
    ];

    for (const f of frames) {
      parts.push({ text: `Frame at ${f.sec}s:` });
      parts.push({
        inlineData: {
          mimeType: 'image/jpeg',
          data: fs.readFileSync(f.path).toString('base64'),
        },
      });
    }

    onProgress('Watching 0-3s keyframes with Gemini 2.5 Flash...');
    const endpoint = `${cfg.geminiBaseUrl.replace(/\/$/, '')}/v1beta/models/${encodeURIComponent(cfg.geminiModel)}:generateContent?key=${encodeURIComponent(cfg.geminiApiKey)}`;
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.3, responseMimeType: 'application/json' },
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Gemini Video Watcher error (${res.status}): ${json.error?.message || res.statusText}`);

    const rawText = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
    const analysis = extractJson(rawText);
    const platform = /instagram\.com/i.test(url) ? 'instagram' : /youtube\.com|youtu\.be/i.test(url) ? 'youtube' : /tiktok\.com/i.test(url) ? 'tiktok' : 'local';

    const record = upsertScoutedReel({
      url: url || `local://${path.basename(videoPath)}`,
      platform,
      account: account || '',
      views: Number(views) || 0,
      tag: RESEARCHED_ARCHETYPES.includes(analysis.archetype) ? analysis.archetype : 'aligned-pattern-interrupt',
      hook: analysis.visualHook0to3s || caption || '(analyzed clip)',
      aiScore: Math.max(1, Math.min(100, Number(analysis.score) || 70)),
      peakCutSec: Number(analysis.peakCutSec) || 2.2,
      whyItWorks: String(analysis.whyItWorks || ''),
      winnieeHatkeIdea: String(analysis.winnieeHatkeIdea || ''),
      analyzedAt: new Date().toISOString(),
    });
    return record;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Scouts live Instagram Reels using your own logged-in Chrome profile in safe human-paced batches (~50/run).
 * Auto-pauses if Instagram asks to re-login, then resumes and saves deduplicated Reel URLs to data/flow/scouted-reels.json.
 */
export async function scoutInstagramReels({
  tag = '',
  limit = 50,
  cfg = envConfig(),
  onProgress = (m) => console.log(m),
} = {}) {
  const pw = borrow('playwright');
  if (!pw) throw new Error('Playwright is not installed. Run `npm install playwright`.');

  const existing = new Set(loadScoutedReels().map((r) => r.url));
  const opts = browserOptions(false);
  const ctx = await pw.chromium.launchPersistentContext(igProfileDir(), {
    headless: false,
    executablePath: cfg.chromePath || opts.executablePath || undefined,
    viewport: { width: 1280, height: 900 },
    args: ['--disable-blink-features=AutomationControlled'],
  });

  const collected = [];
  try {
    const page = ctx.pages()[0] || (await ctx.newPage());
    const startUrl = tag
      ? `https://www.instagram.com/explore/tags/${encodeURIComponent(tag.replace(/^#/, ''))}/`
      : 'https://www.instagram.com/reels/';
    onProgress(`Opening ${startUrl} in your persistent Instagram Chrome profile...`);
    await page.goto(startUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });

    const waitIfLoginWall = async () => {
      const loginVisible = await page.locator('input[name="username"], a[href*="/accounts/login"], button:has-text("Log in")').first().isVisible().catch(() => false);
      if (loginVisible) {
        onProgress('Instagram login wall detected. Sign in inside the open Chrome window — scouting will resume automatically once logged in...');
        await page.waitForFunction(
          () => !document.querySelector('input[name="username"]') && /instagram\.com\/(reels|explore|p|$)/.test(location.href),
          { timeout: 10 * 60 * 1000 },
        );
        await page.waitForTimeout(2500);
      }
    };

    await waitIfLoginWall();

    let stagnant = 0;
    while (collected.length < limit && stagnant < 8) {
      await waitIfLoginWall();
      const found = await page.evaluate(() => {
        const cur = location.href;
        const urls = new Set();
        if (/instagram\.com\/reels?\/[A-Za-z0-9_-]+/.test(cur)) {
          urls.add(cur.split('?')[0].replace(/\/reels\//, '/reel/'));
        }
        document.querySelectorAll('a[href*="/reel/"], a[href*="/reels/"]').forEach((a) => {
          const m = a.href.match(/https:\/\/www\.instagram\.com\/reels?\/([A-Za-z0-9_-]+)/);
          if (m) urls.add(`https://www.instagram.com/reel/${m[1]}/`);
        });
        const h = document.querySelector('a[href^="/"][role="link"] span')?.textContent?.trim() || '';
        const cap = document.querySelector('h1, span[dir="auto"]')?.textContent?.trim()?.slice(0, 180) || '';
        return { urls: [...urls], account: h, caption: cap };
      });

      let addedThisStep = 0;
      for (const u of found.urls) {
        if (existing.has(u)) continue;
        existing.add(u);
        const rec = upsertScoutedReel({
          url: u,
          platform: 'instagram',
          account: found.account || '',
          tag: tag || 'instagram-reels',
          hook: found.caption || 'Scouted live Instagram Reel',
          views: 0,
        });
        collected.push(rec);
        addedThisStep++;
        onProgress(`[${collected.length}/${limit}] Saved ${u}`);
        if (collected.length >= limit) break;
      }

      stagnant = addedThisStep === 0 ? stagnant + 1 : 0;
      await page.keyboard.press('ArrowDown').catch(() => {});
      await page.mouse.wheel(0, 900).catch(() => {});
      await page.waitForTimeout(2500 + Math.floor(Math.random() * 1800));
    }

    onProgress(`Scout batch complete: ${collected.length} fresh Instagram Reels saved to ${scoutedFile()}`);
    return collected;
  } finally {
    await ctx.close().catch(() => {});
  }
}
