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
    model: (process.env.FLOW_IMAGE_MODEL || 'gemini-nano-banana-3').trim(),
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
  if (v.provider === 'flow') {
    const mode = cfg.flowCdpUrl ? `Chrome CDP (${cfg.flowCdpUrl})` : 'Persistent profile';
    return {
      provider: 'flow',
      ready: true,
      detail: `Google Flow video generation (${mode} · uses your Flow credits)`,
    };
  }
  if (v.provider === 'modal') {
    const url = process.env.MODAL_IMAGE_URL?.trim() || '';
    return {
      provider: 'modal',
      ready: Boolean(url),
      detail: url ? `Modal FLUX.1-schnell (${url})` : 'Paused: MODAL_IMAGE_URL is missing in .env',
    };
  }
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

export async function generateModalBackdrop(prompt, outPath, { fetchImpl = fetch } = {}) {
  const endpoint = process.env.MODAL_IMAGE_URL?.trim();
  if (!endpoint) {
    throw new ProviderBlockedError('modal', 'Modal image generation paused: MODAL_IMAGE_URL is missing in .env.');
  }
  const fullPrompt = `Vertical 9:16 Indian lifestyle editorial photograph, tactile natural daylight, tightly composed. ${prompt}. No people, no faces, no text, no logos, no jewellery.`;
  const headers = { 'content-type': 'application/json' };
  const token = process.env.MODAL_API_KEY?.trim();
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt: fullPrompt, aspect_ratio: '9:16', width: 768, height: 1280 }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.image_base64) {
    throw new ProviderBlockedError('modal', `Modal image error (${res.status}): ${json.error || 'no image_base64 returned'}`);
  }
  const ext = /png/i.test(json.mime_type || '') ? '.png' : '.jpg';
  const finalPath = outPath.replace(/\.[^.]+$/, ext);
  fs.mkdirSync(path.dirname(finalPath), { recursive: true });
  fs.writeFileSync(finalPath, Buffer.from(json.image_base64, 'base64'));
  return finalPath;
}

/**
 * Animates a 9:16 still image into a real moving MP4 video clip via Modal (LTX-Video image-to-video).
 */
export async function animateImageOnModal(imagePath, motionPrompt, outMp4Path, { fetchImpl = fetch } = {}) {
  const endpoint = process.env.MODAL_VIDEO_URL?.trim();
  if (!endpoint) return null;
  const headers = { 'content-type': 'application/json' };
  const token = process.env.MODAL_API_KEY?.trim();
  if (token) headers.authorization = `Bearer ${token}`;
  const imgB64 = fs.readFileSync(imagePath).toString('base64');
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      image_base64: imgB64,
      prompt: `Smooth cinematic vertical 9:16 lifestyle video, natural daylight, gentle camera movement. ${motionPrompt}. No faces, no text, no distortion.`,
      num_frames: 97,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.video_base64) {
    throw new ProviderBlockedError('modal', `Modal video error (${res.status}): ${json.error || 'no video_base64 returned'}`);
  }
  fs.mkdirSync(path.dirname(outMp4Path), { recursive: true });
  fs.writeFileSync(outMp4Path, Buffer.from(json.video_base64, 'base64'));
  return outMp4Path;
}

/**
 * Generates a 9:16 editorial story backdrop via Nano Banana (Gemini native image generation),
 * retrying transient 503/429 spikes and optionally falling back to MODAL_IMAGE_URL if configured.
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
  const body = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
    generationConfig: {
      responseModalities: ['IMAGE'],
      imageConfig: { aspectRatio: '9:16' },
    },
  });

  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    const json = await res.json().catch(() => ({}));
    if (res.ok && !json.error) {
      const part = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!part) throw new ProviderBlockedError('nano_banana', 'Nano Banana returned no image bytes.');
      recordApiSpend('nano_banana', v.model, IMAGE_ESTIMATE_USD);
      const ext = /png/i.test(part.inlineData.mimeType || '') ? '.png' : '.jpg';
      const finalPath = outPath.replace(/\.[^.]+$/, ext);
      fs.mkdirSync(path.dirname(finalPath), { recursive: true });
      fs.writeFileSync(finalPath, Buffer.from(part.inlineData.data, 'base64'));
      return finalPath;
    }
    lastErr = new ProviderBlockedError('nano_banana', `Nano Banana error (${res.status}): ${json.error?.message || 'image generation unavailable'}`);
    if (![429, 500, 502, 503, 504].includes(res.status) || attempt === 2) break;
    await new Promise((r) => setTimeout(r, (attempt + 1) * 1800));
  }

  if (process.env.MODAL_IMAGE_URL?.trim()) {
    return generateModalBackdrop(prompt, outPath, { fetchImpl });
  }
  throw lastErr;
}
