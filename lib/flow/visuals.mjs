// Nano Banana background image generation + local fallback for faceless Winniee ads.
// Original catalogue jewellery renders are NEVER altered by AI — only story backdrops are generated.
import fs from 'node:fs';
import path from 'node:path';
import { FLOW_DATA, ensureDirs, envConfig } from './config.mjs';
import { ProviderBlockedError } from './tts.mjs';

const IMAGE_ESTIMATE_USD = 0.04;
const SPEND_LEDGER = () => path.join(FLOW_DATA(), 'api-spend.jsonl');

export function visualConfig(cfg = envConfig()) {
  const capRaw = process.env.FLOW_API_SPEND_CAP_USD;
  const spendCapUsd = capRaw !== undefined && capRaw !== '' ? Math.max(0, Number(capRaw) || 0) : 8.0;
  return {
    provider: (process.env.FLOW_VISUAL_PROVIDER || 'local').trim().toLowerCase(),
    model: (process.env.FLOW_IMAGE_MODEL || 'gemini-2.5-flash-image').trim(),
    allowPaidApi: process.env.FLOW_ALLOW_PAID_API === '1',
    spendCapUsd,
    geminiApiKey: cfg.geminiApiKey,
    geminiBaseUrl: cfg.geminiBaseUrl,
  };
}

export function readApiSpendUsd() {
  ensureDirs();
  const file = SPEND_LEDGER();
  if (!fs.existsSync(file)) return 0;
  let total = 0;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      total += Number(JSON.parse(line).estimatedUsd || 0);
    } catch {}
  }
  return Math.round(total * 1000) / 1000;
}

function recordApiSpend(kind, model, estimatedUsd) {
  ensureDirs();
  fs.appendFileSync(
    SPEND_LEDGER(),
    JSON.stringify({ at: new Date().toISOString(), kind, model, estimatedUsd }) + '\n',
    'utf8',
  );
}

export function checkVisualProvider(cfg = envConfig()) {
  const v = visualConfig(cfg);
  if (v.provider === 'nano_banana') {
    const spent = readApiSpendUsd();
    const underCap = spent + IMAGE_ESTIMATE_USD <= v.spendCapUsd;
    const ready = Boolean(v.geminiApiKey && v.allowPaidApi && underCap);
    return {
      provider: 'nano_banana',
      ready,
      spentUsd: spent,
      spendCapUsd: v.spendCapUsd,
      detail: !v.geminiApiKey
        ? 'GEMINI_API_KEY missing'
        : !v.allowPaidApi
          ? 'Paused: set FLOW_ALLOW_PAID_API=1 after approving paid API spend'
          : !underCap
            ? `Paused: local spend cap reached ($${spent.toFixed(2)} / $${v.spendCapUsd.toFixed(2)})`
            : `Nano Banana (${v.model} · $${spent.toFixed(2)} / $${v.spendCapUsd.toFixed(2)} cap)`,
    };
  }
  return {
    provider: 'local',
    ready: true,
    detail: 'Local editorial studio backdrops + original catalogue jewellery stills (0 API cost)',
  };
}

/**
 * Generates a 9:16 editorial story backdrop via Nano Banana (Gemini native image generation).
 * Pauses cleanly if GEMINI_API_KEY is absent, paid API usage is not approved, or local spend cap is reached.
 */
export async function generateNanoBananaBackdrop(prompt, outPath, { cfg = envConfig(), fetchImpl = fetch } = {}) {
  const v = visualConfig(cfg);
  if (!v.geminiApiKey) {
    throw new ProviderBlockedError('nano_banana', 'Nano Banana paused: GEMINI_API_KEY is missing in .env.');
  }
  if (!v.allowPaidApi) {
    throw new ProviderBlockedError('nano_banana', 'Nano Banana paused: explicit approval (FLOW_ALLOW_PAID_API=1) is required before using paid API credits.');
  }
  const spent = readApiSpendUsd();
  if (spent + IMAGE_ESTIMATE_USD > v.spendCapUsd) {
    throw new ProviderBlockedError(
      'nano_banana',
      `Nano Banana paused: local credit safety cap reached ($${spent.toFixed(2)} / $${v.spendCapUsd.toFixed(2)}). Increase FLOW_API_SPEND_CAP_USD only if you want to continue.`,
    );
  }

  const fullPrompt = `Vertical 9:16 Indian lifestyle editorial photograph, tactile natural daylight, tightly composed. ${prompt}. No people, no faces, no text, no logos, no jewellery.`;
  const url = `${v.geminiBaseUrl.replace(/\/$/, '')}/models/${encodeURIComponent(v.model)}:generateContent?key=${encodeURIComponent(v.geminiApiKey)}`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
      generationConfig: {
        responseModalities: ['IMAGE'],
        imageConfig: { aspectRatio: '9:16' },
      },
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    throw new ProviderBlockedError('nano_banana', `Nano Banana error (${res.status}): ${json.error?.message || 'image generation unavailable'}`);
  }
  const part = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part) {
    throw new ProviderBlockedError('nano_banana', 'Nano Banana returned no image bytes.');
  }
  recordApiSpend('nano_banana', v.model, IMAGE_ESTIMATE_USD);
  const ext = /png/i.test(part.inlineData.mimeType || '') ? '.png' : '.jpg';
  const finalPath = outPath.replace(/\.[^.]+$/, ext);
  fs.mkdirSync(path.dirname(finalPath), { recursive: true });
  fs.writeFileSync(finalPath, Buffer.from(part.inlineData.data, 'base64'));
  return finalPath;
}
