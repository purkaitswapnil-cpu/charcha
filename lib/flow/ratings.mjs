// Human-only first-rating quality ledger for Winniee reels (data/flow/ratings.jsonl).
// AI pre-check scores live on job.videoQc and are strictly forbidden from entering this ledger.
import fs from 'node:fs';
import path from 'node:path';
import { FLOW_DATA, ensureDirs } from './config.mjs';

export const RATINGS_FILE = () => path.join(FLOW_DATA(), 'ratings.jsonl');
export const BASELINE_MEAN = 72;
export const TARGET_MEAN = 90;
export const MAX_BELOW_TARGET = 2;
export const WINDOW_SIZE = 10;

const VALID_DECISIONS = new Set(['approve', 'revise', 'reject']);

export function readRatings() {
  ensureDirs();
  const file = RATINGS_FILE();
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

/**
 * Records a human review rating for a reel.
 * Rejects any non-human/AI source so automated scores can never replace owner ratings.
 */
export function recordHumanRating({
  reelId,
  jobId = null,
  productId = null,
  title = '',
  score,
  decision,
  note = '',
  source = 'human',
}) {
  if (source !== 'human') {
    throw new Error('Only human ratings may be recorded in the quality ledger; AI scores cannot replace user ratings.');
  }
  const key = String(reelId || jobId || '').trim().toLowerCase();
  if (!key) throw new Error('A reelId or jobId is required to record a rating.');
  const numScore = Number(score);
  if (!Number.isFinite(numScore) || numScore < 0 || numScore > 100) {
    throw new Error('Score must be a number between 0 and 100.');
  }
  const cleanDecision = String(decision || '').trim().toLowerCase();
  if (!VALID_DECISIONS.has(cleanDecision)) {
    throw new Error('Decision must be one of: approve, revise, reject.');
  }

  const existing = readRatings();
  const isFirstRating = !existing.some((r) => r.reelId === key);
  const entry = {
    reelId: key,
    jobId: jobId || null,
    productId: productId || null,
    title: String(title || '').trim(),
    score: Math.round(numScore * 10) / 10,
    decision: cleanDecision,
    note: String(note || '').trim(),
    source: 'human',
    isFirstRating,
    ratedAt: new Date().toISOString(),
  };

  ensureDirs();
  fs.appendFileSync(RATINGS_FILE(), JSON.stringify(entry) + '\n', 'utf8');
  return { entry, summary: summarizeRatings() };
}

/**
 * Computes quality metrics strictly from the FIRST human rating of each distinct reel
 * across the last WINDOW_SIZE (10) distinct reels, including rejected drafts.
 */
export function summarizeRatings(rows = readRatings()) {
  const firstByReel = new Map();
  for (const row of rows) {
    if (row.source !== 'human') continue;
    const key = String(row.reelId || '').toLowerCase();
    if (!key || firstByReel.has(key)) continue;
    firstByReel.set(key, row);
  }

  const distinctAll = [...firstByReel.values()];
  const windowEntries = distinctAll.slice(-WINDOW_SIZE);
  const scores = windowEntries.map((r) => r.score);
  const distinctCount = scores.length;
  const mean = distinctCount ? Math.round((scores.reduce((a, b) => a + b, 0) / distinctCount) * 100) / 100 : null;
  const below90 = scores.filter((s) => s < TARGET_MEAN).length;
  const pauseForDecision = distinctAll.length >= WINDOW_SIZE;

  let status = 'collecting';
  if (distinctCount >= WINDOW_SIZE) {
    status = mean >= TARGET_MEAN && below90 <= MAX_BELOW_TARGET ? 'on_target' : 'needs_improvement';
  }

  return {
    baselineMean: BASELINE_MEAN,
    targetMean: TARGET_MEAN,
    maxBelow90: MAX_BELOW_TARGET,
    windowSize: WINDOW_SIZE,
    totalRatings: rows.length,
    totalDistinctReels: distinctAll.length,
    distinctCount,
    mean,
    below90,
    status,
    pauseForDecision,
    windowEntries,
    recentEntries: rows.slice(-20).reverse(),
  };
}

export function formatRatingsSummary(summary = summarizeRatings()) {
  const head = `Winniee First-Rating Quality Ledger (${summary.distinctCount}/${summary.windowSize} distinct reels)`;
  if (!summary.distinctCount) {
    return `${head}\nBaseline: ${summary.baselineMean}/100 · Target: ${summary.targetMean}+ (max ${summary.maxBelow90} below 90)\nNo human ratings recorded yet.`;
  }
  const lines = [
    head,
    `Mean: ${summary.mean}/100 (baseline ${summary.baselineMean} · target ${summary.targetMean}+)`,
    `Below 90: ${summary.below90} (max ${summary.maxBelow90}) · Status: ${summary.status}`,
  ];
  if (summary.pauseForDecision) {
    lines.push('Reached 10 distinct first reviews — pause calibration for your decision before continuing.');
  }
  return lines.join('\n');
}
