// Pluggable Hindi voice synthesis with zero Replit dependency.
// Supports:
// - piper: 100% offline MIT-licensed Hindi female voice (hi_IN-priyamvada-medium)
// - edge:  free neural Hindi female voice via edge-tts CLI (hi-IN-SwaraNeural)
// - gemini: Gemini API TTS (requires GEMINI_API_KEY + explicit FLOW_ALLOW_PAID_API=1)
// - local_tone: deterministic offline audio placeholder for local smoke tests (never used for real reels unless requested)
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { envConfig } from './config.mjs';
import { ffmpeg, python } from '../paths.mjs';

const run = promisify(execFile);

export class ProviderBlockedError extends Error {
  constructor(provider, message) {
    super(message);
    this.name = 'ProviderBlockedError';
    this.code = 'PROVIDER_PAUSED';
    this.provider = provider;
  }
}

const LEDA_DIRECTION =
  'Bright, clear young adult female voice. Natural urban Indian Hindi, lively high speaking register. ' +
  'Tell a funny wedding secret to your closest friend. Crisp consonants, quick clean attacks, no breathiness or whisper. ' +
  'Keep a smile in the voice and pause briefly before the punchline. Not an ad read.';

export function ttsConfig(cfg = envConfig()) {
  const allowGemini = process.env.FLOW_ALLOW_PAID_API === '1' || process.env.GEMINI_UNBILLED_CONFIRMED === 'yes';
  return {
    provider: (process.env.FLOW_TTS_PROVIDER || 'piper').trim().toLowerCase(),
    piperBin: (process.env.FLOW_PIPER_BIN || 'piper').trim(),
    piperModel: (process.env.FLOW_PIPER_MODEL || '').trim(),
    edgeVoice: (process.env.FLOW_EDGE_VOICE || 'hi-IN-SwaraNeural').trim(),
    geminiTtsModel: (process.env.FLOW_TTS_MODEL || 'gemini-3.8-flash-tts').trim(),
    geminiVoice: (process.env.FLOW_GEMINI_VOICE || 'Leda').trim(),
    geminiDirection: (process.env.FLOW_GEMINI_DIRECTION || LEDA_DIRECTION).trim(),
    allowPaidApi: allowGemini,
    geminiApiKey: cfg.geminiApiKey,
    geminiBaseUrl: cfg.geminiBaseUrl,
  };
}

async function commandExists(bin, args = ['--version']) {
  try {
    await run(bin, args, { timeout: 4000, windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

export async function resolveTtsProvider(cfg = envConfig(), providerOverride = null) {
  const t = ttsConfig(cfg);
  const requested = (providerOverride || t.provider || 'piper').trim().toLowerCase();
  if (requested !== 'auto') return requested;
  if (t.geminiApiKey && t.allowPaidApi) return 'gemini';
  const hasPiperBin = await commandExists(t.piperBin, ['--help']);
  const hasPiperModel = Boolean(t.piperModel && fs.existsSync(t.piperModel));
  if (hasPiperBin && hasPiperModel) return 'piper';
  const hasEdge = (await commandExists('edge-tts', ['--version'])) || (await commandExists(python(), ['-m', 'edge_tts', '--version']));
  if (hasEdge) return 'edge';
  return 'piper';
}

export async function checkTtsProvider(cfg = envConfig()) {
  const t = ttsConfig(cfg);
  if (!cfg?.__forcedProvider && t.provider === 'auto') {
    const picked = await resolveTtsProvider(cfg, 'auto');
    const inner = await checkTtsProvider({ ...cfg, __forcedProvider: picked });
    return {
      ...inner,
      provider: `auto→${inner.provider}`,
      resolvedProvider: inner.provider,
    };
  }
  const activeProvider = cfg?.__forcedProvider || t.provider;
  if (activeProvider === 'piper') {
    const hasBin = await commandExists(t.piperBin, ['--help']);
    const hasModel = Boolean(t.piperModel && fs.existsSync(t.piperModel));
    return {
      provider: 'piper',
      ready: hasBin && hasModel,
      free: true,
      commercialReady: true,
      detail: hasBin && hasModel
        ? `Piper offline Hindi model (${path.basename(t.piperModel)})`
        : 'Install piper + hi_IN-priyamvada-medium.onnx and set FLOW_PIPER_MODEL in .env',
    };
  }
  if (activeProvider === 'edge') {
    const hasEdge = (await commandExists('edge-tts', ['--version'])) || (await commandExists(python(), ['-m', 'edge_tts', '--version']));
    return {
      provider: 'edge',
      ready: hasEdge,
      free: true,
      commercialReady: false,
      detail: hasEdge
        ? `edge-tts ready (${t.edgeVoice})`
        : 'Install edge-tts (pip install edge-tts) or switch FLOW_TTS_PROVIDER=piper',
    };
  }
  if (activeProvider === 'gemini') {
    return {
      provider: 'gemini',
      ready: Boolean(t.geminiApiKey && t.allowPaidApi),
      free: false,
      commercialReady: true,
      detail: !t.geminiApiKey
        ? 'GEMINI_API_KEY missing'
        : !t.allowPaidApi
          ? 'Paused: set FLOW_ALLOW_PAID_API=1 after approving paid API spend'
          : `Gemini TTS (${t.geminiTtsModel} · ${t.geminiVoice})`,
    };
  }
  if (activeProvider === 'local_tone') {
    return { provider: 'local_tone', ready: Boolean(ffmpeg()), free: true, commercialReady: true, detail: 'Offline synthetic voice bed (test/preview only)' };
  }
  return { provider: activeProvider, ready: false, free: false, commercialReady: false, detail: `Unknown FLOW_TTS_PROVIDER: ${activeProvider}` };
}

async function synthPiper(text, outPath, t) {
  if (!t.piperModel || !fs.existsSync(t.piperModel)) {
    throw new ProviderBlockedError('tts', 'Piper Hindi model missing. Set FLOW_PIPER_MODEL to your local hi_IN-priyamvada-medium.onnx file.');
  }
  const wavPath = outPath.replace(/\.[^.]+$/, '.wav');
  const utf8Env = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };
  await new Promise((resolve, reject) => {
    const proc = execFile(t.piperBin, ['--model', t.piperModel, '--output_file', wavPath], { windowsHide: true, env: utf8Env }, (err) => {
      if (err) reject(new ProviderBlockedError('tts', `Piper TTS failed: ${err.message}`));
      else resolve();
    });
    proc.stdin?.end(text + '\n', 'utf8');
  });
  return wavPath;
}

async function synthEdge(text, outPath, t) {
  const mp3Path = outPath.replace(/\.[^.]+$/, '.mp3');
  const utf8Env = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };
  try {
    await run('edge-tts', ['--voice', t.edgeVoice, '--text', text, '--write-media', mp3Path], { timeout: 30000, windowsHide: true, env: utf8Env });
    return mp3Path;
  } catch {
    try {
      await run(python(), ['-m', 'edge_tts', '--voice', t.edgeVoice, '--text', text, '--write-media', mp3Path], { timeout: 30000, windowsHide: true, env: utf8Env });
      return mp3Path;
    } catch (err) {
      throw new ProviderBlockedError('tts', `edge-tts failed (${err.message}). Install edge-tts or configure Piper Hindi TTS.`);
    }
  }
}

const exhaustedTtsModelsUntil = new Map();

function parseRpmRetrySeconds(message = '') {
  const msg = String(message || '');
  if (/per\s+day|\d+h/i.test(msg)) return null;
  const durMatch = msg.match(/retry in\s+(?:(\d+)m)?(\d+(?:\.\d+)?)s\b/i);
  if (durMatch) {
    const secs = Number(durMatch[1] || 0) * 60 + Number(durMatch[2] || 0);
    if (Number.isFinite(secs) && secs > 0 && secs <= 120) {
      return Math.min(125, Math.ceil(secs) + 2);
    }
    return null;
  }
  if (/per\s+minute/i.test(msg)) return 25;
  return null;
}

function isDailyQuotaExceeded(status, message = '') {
  return status === 429 && (/per\s+day|\d+h/i.test(String(message || '')));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function synthGemini(text, outPath, t, { preferredModel = null, onProgress = () => {} } = {}) {
  if (!t.geminiApiKey) {
    throw new ProviderBlockedError('tts', 'GEMINI_API_KEY is missing for Gemini TTS.');
  }
  if (!t.allowPaidApi) {
    throw new ProviderBlockedError(
      'tts',
      'Gemini TTS paused: set GEMINI_UNBILLED_CONFIRMED=yes (for a free unbilled AI Studio project) or FLOW_ALLOW_PAID_API=1 in .env.',
    );
  }
  const headers = { 'content-type': 'application/json', 'x-goog-api-key': t.geminiApiKey };
  const keyTag = t.geminiApiKey.slice(-6);
  const candidateModels = [
    ...new Set([preferredModel, t.geminiTtsModel, 'gemini-3.8-flash-lite-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts'].filter(Boolean)),
  ];
  const nowMs = Date.now();
  const activePool = candidateModels.filter((m) => (exhaustedTtsModelsUntil.get(`${keyTag}:${m}`) || 0) <= nowMs);
  const models = activePool.length > 0 ? activePool : candidateModels;

  const ledaPayload = {
    contents: [{ role: 'user', parts: [{ text, speech_metadata: { style: t.geminiDirection } }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      responseFormat: { audio: { mimeType: 'AUDIO_WAV', sampleRate: 24000 } },
      speechConfig: { voiceConfig: { voice: t.geminiVoice } },
    },
  };
  const prebuiltPayload = {
    contents: [{ role: 'user', parts: [{ text: `${t.geminiDirection}\n\nSpeak this exact Hindi line:\n${text}` }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: t.geminiVoice } } },
    },
  };

  async function tryModel(model) {
    const url = `${t.geminiBaseUrl.replace(/\/$/, '')}/models/${encodeURIComponent(model)}:generateContent`;
    const payloads = /^gemini-2\.5/i.test(model) ? [prebuiltPayload, ledaPayload] : [ledaPayload, prebuiltPayload];
    let errText = 'unavailable';
    let rpmWaitSec = null;
    for (const body of payloads) {
      const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (res.ok && !json.error) {
        const found = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data) || null;
        if (found) return { part: found, model, errText: null, rpmWaitSec: null };
      }
      const msg = json.error?.message || 'unavailable';
      errText = `(${res.status} on ${model}) ${msg}`;
      if (res.status === 429) {
        if (isDailyQuotaExceeded(res.status, msg)) {
          exhaustedTtsModelsUntil.set(`${keyTag}:${model}`, Date.now() + 30 * 60 * 1000);
        } else {
          rpmWaitSec = parseRpmRetrySeconds(msg);
        }
        break;
      }
      if (res.status === 404) {
        exhaustedTtsModelsUntil.set(`${keyTag}:${model}`, Date.now() + 30 * 60 * 1000);
        break;
      }
      if ([500, 502, 503, 504].includes(res.status)) break;
      if (![400, 422].includes(res.status)) break;
    }
    return { part: null, model, errText, rpmWaitSec };
  }

  let part = null;
  let usedModel = null;
  let lastError = 'unavailable';
  const rpmRetries = [];

  for (const model of models) {
    const res = await tryModel(model);
    if (res.part) {
      part = res.part;
      usedModel = res.model;
      break;
    }
    lastError = res.errText;
    if (res.rpmWaitSec) {
      rpmRetries.push({ model, waitSec: res.rpmWaitSec });
    }
  }

  // If models failed because of a short free-tier per-minute (RPM) throttle, wait and retry up to 2 times.
  if (!part && rpmRetries.length > 0) {
    rpmRetries.sort((a, b) => a.waitSec - b.waitSec);
    let target = rpmRetries[0];
    for (let attempt = 0; attempt < 2 && !part; attempt++) {
      onProgress(`Gemini TTS per-minute limit on ${target.model} — waiting ${target.waitSec}s and retrying automatically...`);
      await sleep(target.waitSec * 1000);
      const retry = await tryModel(target.model);
      if (retry.part) {
        part = retry.part;
        usedModel = retry.model;
        break;
      }
      lastError = retry.errText;
      if (!retry.rpmWaitSec) break;
      target = { model: target.model, waitSec: retry.rpmWaitSec };
    }
  }

  if (!part) throw new ProviderBlockedError('tts', `Gemini TTS error ${lastError}`);
  const raw = Buffer.from(part.inlineData.data, 'base64');
  const mime = String(part.inlineData.mimeType || '');
  const wavPath = outPath.replace(/\.[^.]+$/, '.wav');
  const isRiffWave = raw.length >= 12 && raw.subarray(0, 4).toString('ascii') === 'RIFF' && raw.subarray(8, 12).toString('ascii') === 'WAVE';
  if (isRiffWave || /wav/i.test(mime)) {
    fs.writeFileSync(wavPath, raw);
    return { filePath: wavPath, model: usedModel };
  }
  const pcmPath = outPath.replace(/\.[^.]+$/, '.pcm');
  fs.writeFileSync(pcmPath, raw);
  const bin = ffmpeg();
  if (!bin) throw new ProviderBlockedError('tts', 'FFmpeg required to wrap Gemini PCM audio.');
  await run(bin, ['-y', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', pcmPath, wavPath], { windowsHide: true });
  fs.unlinkSync(pcmPath);
  return { filePath: wavPath, model: usedModel };
}

async function synthLocalTone(durationSec, outPath) {
  const bin = ffmpeg();
  if (!bin) throw new ProviderBlockedError('tts', 'FFmpeg is required for local audio synthesis.');
  const wavPath = outPath.replace(/\.[^.]+$/, '.wav');
  const dur = Math.max(1.5, Math.min(8, Number(durationSec) || 4.5));
  await run(bin, [
    '-y', '-f', 'lavfi', '-i', `sine=frequency=293.66:duration=${dur.toFixed(2)}`,
    '-af', `volume=0.06,afade=t=in:st=0:d=0.2,afade=t=out:st=${(dur - 0.3).toFixed(2)}:d=0.3`,
    '-ar', '44100', '-ac', '1', wavPath,
  ], { windowsHide: true });
  return wavPath;
}

/**
 * Synthesizes an array of Hindi lines into individual audio files in outDir.
 * Accepts optional pre-recorded file paths (overrides) for deterministic offline runs.
 */
export async function synthesizeHindiLines(
  beats,
  outDir,
  { providerOverride = null, audioOverrides = null, onProgress = () => {}, cfg = envConfig() } = {},
) {
  fs.mkdirSync(outDir, { recursive: true });
  const t = ttsConfig(cfg);
  t.provider = await resolveTtsProvider(cfg, providerOverride);

  const files = [];
  let activeGeminiModel = null;
  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    if (audioOverrides?.[i] && fs.existsSync(audioOverrides[i])) {
      files.push(audioOverrides[i]);
      continue;
    }
    const base = path.join(outDir, `vo-${i}.wav`);
    if (t.provider === 'piper') files.push(await synthPiper(beat.lineHindi, base, t));
    else if (t.provider === 'edge') files.push(await synthEdge(beat.lineHindi, base, t));
    else if (t.provider === 'gemini') {
      const res = await synthGemini(beat.lineHindi, base, t, { preferredModel: activeGeminiModel, onProgress });
      activeGeminiModel = res.model || activeGeminiModel;
      files.push(res.filePath);
    }
    else if (t.provider === 'local_tone') files.push(await synthLocalTone(beat.durationSec || 4.5, base));
    else throw new ProviderBlockedError('tts', `Unsupported FLOW_TTS_PROVIDER "${t.provider}". Use piper, edge, or gemini.`);
  }
  return files;
}
