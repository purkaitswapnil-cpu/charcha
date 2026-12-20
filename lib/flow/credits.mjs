import fs from 'node:fs';
import path from 'node:path';
import { FLOW_DATA, ensureDirs, envConfig } from './config.mjs';
import { localClock } from './store.mjs';

function limit(key, fallback) {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Invalid ${key}`);
  return value;
}

function ledger() {
  ensureDirs();
  return path.join(FLOW_DATA(), 'credit-attempts.jsonl');
}

export function budget() {
  const { date } = localClock(envConfig().timezone);
  const file = ledger();
  const rows = fs.existsSync(file)
    ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
    : [];
  const spent = (period) => rows.filter((r) => r.date.startsWith(period)).reduce((n, r) => n + r.cost, 0);
  const daily = limit('FLOW_DAY_CAP', 50);
  const monthly = limit('FLOW_MONTH_CAP', 500);
  const today = spent(date);
  const month = spent(date.slice(0, 7));
  return {
    date,
    daily,
    monthly,
    today,
    month,
    remaining: Math.max(0, Math.min(daily - today, monthly - month)),
    reserve: limit('FLOW_RESERVE', 100),
    perScene: limit('FLOW_SCENE_CAP', 10),
    perMusicTrack: limit('FLOW_MUSIC_CAP', 10),
    lastBalance: rows.at(-1)?.balance ?? null,
  };
}

async function readUiNumber(page, selectors, key, pattern, appLabel = 'Flow') {
  const selSpec = selectors?.[key];
  const candidates = Array.isArray(selSpec) ? selSpec : selSpec ? [selSpec] : [];

  if (candidates.length > 0) {
    for (const sel of candidates) {
      const target = page.locator(sel);
      if ((await target.count()) === 1 && (await target.isVisible())) {
        const match = (await target.innerText({ timeout: 2500 })).trim().match(pattern);
        if (match) return Number(match[1].replaceAll(',', ''));
      }
    }
    throw new Error(`Cannot verify ${key} in ${appLabel}. No generation requested.`);
  }

  const target = page.getByText(pattern);
  if ((await target.count()) !== 1 || !(await target.isVisible())) {
    throw new Error(`Cannot verify ${key} in ${appLabel}. No generation requested.`);
  }
  const match = (await target.innerText({ timeout: 2500 })).trim().match(pattern);
  if (!match) throw new Error(`Unknown ${key}. Generation blocked.`);
  return Number(match[1].replaceAll(',', ''));
}

export async function reserveScene(page, selectors, job, sceneNumber, remainingScenes, { cfg = envConfig() } = {}) {
  const b = budget();
  const gate = (cfg?.flowCreditGate || 'strict').toLowerCase();

  if (gate === 'local_cap') {
    const estimatedCost = Math.min(typeof job.sceneCap === 'number' ? job.sceneCap : b.perScene, b.perScene);
    const total = remainingScenes * estimatedCost;
    if (!Number.isSafeInteger(estimatedCost) || estimatedCost < 1 || total > b.remaining) {
      throw new Error(
        `Flow paused (local cap): estimated ${estimatedCost} credits/scene × ${remainingScenes} exceeds remaining cap (${b.remaining} left today/month).`,
      );
    }
    fs.appendFileSync(
      ledger(),
      JSON.stringify({
        date: b.date,
        at: new Date().toISOString(),
        kind: 'video',
        gate: 'local_cap',
        job: job.id,
        sceneNumber,
        cost: estimatedCost,
        balance: b.lastBalance,
      }) + '\n',
    );
    return { cost: estimatedCost, balance: b.lastBalance, gate: 'local_cap' };
  }

  const balance = await readUiNumber(
    page,
    selectors,
    'creditBalance',
    /^(?:balance:\s*)?([\d,]+)\s+(?:AI |Flow )?credits(?:\s+(?:remaining|available|left))?$/i,
    'Flow',
  );
  const cost = await readUiNumber(
    page,
    selectors,
    'generationCost',
    /^(?:cost:\s*)?(\d+)\s+(?:AI |Flow )?credits?(?:\s+per generation)?$/i,
    'Flow',
  );
  const count = await readUiNumber(
    page,
    selectors,
    'outputCount',
    /^x?(\d+)(?:\s+(?:outputs?|videos?))?$/i,
    'Flow',
  );

  const total = remainingScenes * cost;
  if (
    typeof job.sceneCap !== 'number' ||
    !Number.isSafeInteger(balance) ||
    count !== 1 ||
    cost < 1 ||
    cost > Math.min(job.sceneCap, b.perScene) ||
    !job.sceneCap ||
    total > b.remaining ||
    balance - total < b.reserve
  ) {
    throw new Error(
      `Flow paused: ${count} outputs, ${cost} credits each, ${balance} available, ${b.reserve} protected, ${b.remaining} within caps.`,
    );
  }
  // Reserve before clicking: an interrupted download is not proof that Google refunded a generation.
  fs.appendFileSync(
    ledger(),
    JSON.stringify({
      date: b.date,
      at: new Date().toISOString(),
      kind: 'video',
      gate: 'strict',
      job: job.id,
      sceneNumber,
      cost,
      balance,
    }) + '\n',
  );
  return { cost, balance, gate: 'strict' };
}

/**
 * Reserves Flow Music credit budget before clicking Generate in flowmusic.app.
 * Respects FLOW_DAY_CAP, FLOW_MONTH_CAP, FLOW_MUSIC_CAP, and FLOW_RESERVE.
 */
export async function reserveMusicTrack(page, selectors, jobId = 'music-track', { cfg = envConfig() } = {}) {
  const b = budget();
  const gate = (cfg?.flowCreditGate || 'strict').toLowerCase();

  let cost = b.perMusicTrack;
  let balance = b.lastBalance;

  if (gate === 'strict' && page) {
    try {
      balance = await readUiNumber(
        page,
        selectors,
        'creditBalance',
        /^(?:balance:\s*)?([\d,]+)\s+(?:AI |Flow )?credits(?:\s+(?:remaining|available|left))?$/i,
        'Flow Music',
      );
      cost = await readUiNumber(
        page,
        selectors,
        'generationCost',
        /^(?:cost:\s*)?(\d+)\s+(?:AI |Flow )?credits?(?:\s+per (?:song|track|generation))?$/i,
        'Flow Music',
      );
    } catch (err) {
      // Flow Music free / Plus / Pro plans frequently display no per-click credit badge in the composer.
      // Only enforce strict UI labels when the user explicitly configures selectors in music-selectors.json.
      if (selectors?.creditBalance || selectors?.generationCost) {
        throw err;
      }
      balance = b.lastBalance;
      cost = b.perMusicTrack;
    }
  }

  if (cost < 0 || cost > b.perMusicTrack || cost > b.remaining) {
    throw new Error(
      `Flow Music paused: track cost ${cost} exceeds cap (per-track ${b.perMusicTrack}, remaining ${b.remaining}).`,
    );
  }
  if (typeof balance === 'number' && balance - cost < b.reserve) {
    throw new Error(
      `Flow Music paused: ${balance} credits available minus ${cost} would breach protected reserve (${b.reserve}).`,
    );
  }

  fs.appendFileSync(
    ledger(),
    JSON.stringify({
      date: b.date,
      at: new Date().toISOString(),
      kind: 'music',
      gate,
      job: jobId,
      cost,
      balance,
    }) + '\n',
  );
  return { cost, balance, gate };
}
