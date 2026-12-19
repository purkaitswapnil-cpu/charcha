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
  const rows = fs.existsSync(file) ? fs.readFileSync(file,'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
  const spent = period => rows.filter(r => r.date.startsWith(period)).reduce((n,r) => n + r.cost, 0);
  const daily = limit('FLOW_DAY_CAP', 50), monthly = limit('FLOW_MONTH_CAP', 500);
  const today = spent(date), month = spent(date.slice(0,7));
  return { date, daily, monthly, today, month, remaining: Math.max(0, Math.min(daily-today, monthly-month)),
    reserve: limit('FLOW_RESERVE', 100), perScene: limit('FLOW_SCENE_CAP', 10), lastBalance: rows.at(-1)?.balance ?? null };
}

export async function reserveScene(page, selectors, job, sceneNumber, remainingScenes) {
  const read = async (key, pattern) => {
    const target = selectors[key] ? page.locator(selectors[key]) : page.getByText(pattern);
    if (await target.count() !== 1 || !await target.isVisible()) throw new Error(`Cannot verify ${key} in Flow. No generation requested.`);
    const match = (await target.innerText({ timeout: 2500 })).trim().match(pattern);
    if (!match) throw new Error(`Unknown ${key}. Generation blocked.`);
    return Number(match[1].replaceAll(',',''));
  };
  const balance = await read('creditBalance', /^(?:balance:\s*)?([\d,]+) (?:AI |Flow )?credits (?:remaining|available)$/i);
  const cost = await read('generationCost', /^(?:cost:\s*)?(\d+) (?:AI |Flow )?credits(?: per generation)?$/i);
  const count = await read('outputCount', /^x?(\d+) (?:outputs?|videos?)$/i);
  const b = budget();
  const total = remainingScenes * cost;
  if (typeof job.sceneCap !== "number" || !Number.isSafeInteger(balance) || count !== 1 || cost < 1 || cost > Math.min(job.sceneCap,b.perScene) || !job.sceneCap || total > b.remaining || balance-total < b.reserve) {
    throw new Error(`Flow paused: ${count} outputs, ${cost} credits each, ${balance} available, ${b.reserve} protected, ${b.remaining} within caps.`);
  }
  // Reserve before clicking: an interrupted download is not proof that Google refunded a generation.
  fs.appendFileSync(ledger(), JSON.stringify({ date:b.date, at:new Date().toISOString(), job:job.id, sceneNumber, cost, balance })+'\n');
}
