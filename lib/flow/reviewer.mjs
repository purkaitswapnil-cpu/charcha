// Automated AI reviewer using Gemini 2.5 Flash (your existing Google AI Pro / AI Studio GEMINI_API_KEY):
// 1. Pre-Telegram script & product critic (scores Hindi dialogue, character voice, serial progression, product fit)
//    and auto-revises once if any score is below threshold.
// 2. Post-render visual QC: extracts keyframes from reel.mp4 and checks character/jewellery fidelity before auto-posting.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ffmpeg } from '../paths.mjs';
import { envConfig, loadCharacters } from './config.mjs';
import { callGeminiJson, generateScript, reviseScript } from './scriptwriter.mjs';
import { formatStoryContext, loadStory } from './story.mjs';

const MIN_SCORE = 7;

function clampScore(v, fallback = 8) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(10, Math.round(n)));
}

/**
 * Scores a draft script on Hindi dialogue naturalness, Nisha/Sashi voice,
 * serial progression, and resin jewellery product fit.
 */
export async function reviewScript({ script, storyContext = formatStoryContext(loadStory()), bible = loadCharacters(), cfg = envConfig() }) {
  const prompt = `You are a strict creative director reviewing a Hindi Instagram Reel script before it is sent to the brand owner.

Brand & Characters:
- Brand: ${bible.brand || 'Winniee'} (botanical resin jewellery)
- Nisha: ${bible.characters?.[0]?.description || 'Calm, cute, smiling resin-flower jewellery artist'}
- Sashi: ${bible.characters?.[1]?.description || 'Strict, handsome professor in specs who rarely smiles'}

Serial continuity so far:
${storyContext}

Draft script to review:
${JSON.stringify(script, null, 2)}

Score each criterion from 1 to 10 (10 = viral-ready, natural, emotionally engaging):
1. dialogueNaturalness: Does the Hindi sound like real spoken Indian conversation (not stiff AI translation)?
2. characterVoice: Does Nisha feel calm/warm/creative and Sashi feel strict/composed/rarely-smiling?
3. serialProgression: Does this feel like a fresh, natural next chapter rather than repeating recent episodes?
4. productFit: ${script.jewellery ? `Does "${script.jewellery.name}" appear organically in the story without feeling like a forced sales pitch?` : 'Story-only reel — score 10 unless it awkwardly mentions fake products/prices.'}

Also flag any brand-rule violations (fake prices, discounts, reviews, waterproof/skin claims, >5 hashtags).

Return ONLY valid JSON:
{
  "scores": {
    "dialogueNaturalness": 8,
    "characterVoice": 9,
    "serialProgression": 8,
    "productFit": 9
  },
  "verdict": "pass or revise",
  "notes": "1 concise sentence summarizing strengths or what was fixed",
  "fixInstructions": "Concrete edit instructions if verdict is revise, else empty string"
}`;

  const raw = await callGeminiJson(prompt, { temperature: 0.2, cfg });
  const scores = {
    dialogueNaturalness: clampScore(raw?.scores?.dialogueNaturalness),
    characterVoice: clampScore(raw?.scores?.characterVoice),
    serialProgression: clampScore(raw?.scores?.serialProgression),
    productFit: clampScore(raw?.scores?.productFit, script.jewellery ? 8 : 10),
  };
  const values = Object.values(scores);
  const overall = Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
  const needsRevision = raw?.verdict === 'revise' || values.some((v) => v < MIN_SCORE);

  return {
    scores,
    overall,
    verdict: needsRevision ? 'revise' : 'pass',
    notes: String(raw?.notes || '').trim(),
    fixInstructions: String(raw?.fixInstructions || '').trim(),
    autoRevised: false,
  };
}

/**
 * Generates a script with serial continuity, runs the AI critic, and auto-revises once if needed.
 * Returns { script, review }.
 */
export async function generateAndReviewScript({ topic = '', jewellery = null, previousTitles = [], story = loadStory(), bible = loadCharacters(), cfg = envConfig() } = {}) {
  const storyContext = formatStoryContext(story);
  let script = await generateScript({ topic, jewellery, previousTitles, storyContext, bible, cfg });
  let review = await reviewScript({ script, storyContext, bible, cfg });

  if (review.verdict === 'revise' && review.fixInstructions) {
    script = await reviseScript({ currentScript: script, feedback: review.fixInstructions, bible, cfg });
    review = await reviewScript({ script, storyContext, bible, cfg });
    review.autoRevised = true;
  }

  return { script, review };
}

function runFfmpeg(bin, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (d) => (stderr += d));
    proc.on('error', reject);
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-200)}`))));
  });
}

function getDurationSec(bin, videoPath) {
  return new Promise((resolve) => {
    const proc = spawn(bin, ['-i', videoPath], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (d) => (stderr += d));
    proc.on('error', () => resolve(6));
    proc.on('close', () => {
      const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (!m) return resolve(6);
      resolve(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
    });
  });
}

/** Extracts up to 3 evenly spaced JPEG keyframes from reelPath into outDir. */
export async function extractKeyframes(reelPath, outDir, count = 3) {
  const bin = ffmpeg();
  if (!bin) throw new Error('ffmpeg not available for visual QC');
  fs.mkdirSync(outDir, { recursive: true });
  const dur = Math.max(1, await getDurationSec(bin, reelPath));
  const frames = [];
  for (let i = 0; i < count; i++) {
    const ts = Math.max(0.2, Math.min(dur - 0.1, ((i + 0.5) / count) * dur));
    const framePath = path.join(outDir, `qc-frame-${i + 1}.jpg`);
    await runFfmpeg(bin, ['-y', '-ss', ts.toFixed(2), '-i', reelPath, '-frames:v', '1', '-q:v', '4', framePath]);
    if (fs.existsSync(framePath)) frames.push(framePath);
  }
  return frames;
}

function imagePart(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return {
    inline_data: {
      mime_type: mime,
      data: fs.readFileSync(filePath).toString('base64'),
    },
  };
}

/**
 * Post-render visual QC: inspects keyframes from reel.mp4 (plus the reference Winniee jewellery render
 * on promo reels) using Gemini 2.5 Flash vision before auto-posting to Instagram.
 */
export async function reviewRenderedVideo(job, { cfg = envConfig() } = {}) {
  if (!job?.reelPath || !fs.existsSync(job.reelPath)) {
    return { passed: false, score: 0, issues: ['Rendered reel.mp4 missing'], summary: 'Video file not found.' };
  }
  if (!cfg.geminiApiKey) {
    return { passed: true, score: null, issues: [], summary: 'Skipped visual QC (GEMINI_API_KEY not set).' };
  }

  const frames = await extractKeyframes(job.reelPath, job.outDir, 3);
  if (frames.length === 0) {
    return { passed: false, score: 0, issues: ['Could not extract keyframes'], summary: 'Unable to inspect video frames.' };
  }

  const hasProductRef = Boolean(job.productImagePath && fs.existsSync(job.productImagePath));
  const parts = [
    {
      text: `You are a visual quality-control reviewer checking a rendered Instagram Reel before it is auto-posted.
Episode: "${job.script.title}"
${hasProductRef ? `The FIRST image below is the real Winniee resin jewellery render ("${job.script.jewellery?.name || 'jewellery'}"). The next ${frames.length} images are keyframes extracted from the rendered reel.` : `The ${frames.length} images below are keyframes extracted from the rendered reel.`}

Check for major visual defects:
1. Blank, black, corrupted, or frozen frames.
2. Severely distorted faces, hands, or characters (Nisha and Professor Sashi in specs).
${hasProductRef ? '3. If the resin jewellery appears in a keyframe, is it badly deformed or unrecognizable compared to the reference render?' : ''}

Return ONLY valid JSON:
{
  "passed": true,
  "score": 8,
  "issues": [],
  "summary": "1 concise sentence describing visual quality"
}`,
    },
  ];

  if (hasProductRef) parts.push(imagePart(job.productImagePath));
  for (const f of frames) parts.push(imagePart(f));

  const raw = await callGeminiJson(parts, { temperature: 0.2, cfg });
  const score = clampScore(raw?.score, 8);
  const issues = Array.isArray(raw?.issues) ? raw.issues.map(String).filter(Boolean) : [];
  const passed = raw?.passed !== false && score >= MIN_SCORE;
  return {
    passed,
    score,
    issues,
    summary: String(raw?.summary || (passed ? 'Visual quality looks good.' : 'Visual issues detected.')).trim(),
    frames,
  };
}
