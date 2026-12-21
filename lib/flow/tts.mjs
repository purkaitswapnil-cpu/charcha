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
  const models = preferredModel ? [preferredModel] : (activePool.length > 0 ? activePool : candidateModels);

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

async function probeAudioDuration(filePath, bin = ffmpeg()) {
  const ffprobe = path.join(path.dirname(bin), 'ffprobe' + path.extname(bin));
  const { stdout } = await run(
    ffprobe,
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    { windowsHide: true },
  );
  return Number.parseFloat(stdout.trim());
}

async function detectSilences(filePath, { noiseDb = -35, minDur = 0.35 } = {}, bin = ffmpeg()) {
  const { stderr } = await run(
    bin,
    ['-hide_banner', '-i', filePath, '-af', `silencedetect=noise=${noiseDb}dB:d=${minDur}`, '-f', 'null', '-'],
    { windowsHide: true },
  );
  const gaps = [];
  let pendingStart = null;
  for (const line of stderr.split(/\r?\n/)) {
    const startMatch = line.match(/silence_start:\s*([\d.]+)/);
    if (startMatch) {
      pendingStart = Number.parseFloat(startMatch[1]);
      continue;
    }
    const endMatch = line.match(/silence_end:\s*([\d.]+)\s*\|\s*silence_duration:\s*([\d.]+)/);
    if (endMatch) {
      const end = Number.parseFloat(endMatch[1]);
      const dur = Number.parseFloat(endMatch[2]);
      const start = pendingStart ?? Math.max(0, end - dur);
      gaps.push({ start, end, dur, mid: (start + end) / 2 });
      pendingStart = null;
    }
  }
  return gaps;
}

/**
 * Splits a single multi-beat narration WAV into `count` per-beat WAV files using
 * the `count - 1` longest internal silences. Returns { ok, files?, reason? }.
 */
export async function splitBatchedVoiceover(batchWavPath, count, outPaths, bin = ffmpeg()) {
  if (!bin) return { ok: false, reason: 'FFmpeg is unavailable for splitting batched narration.' };
  if (count < 2 || outPaths.length !== count) return { ok: false, reason: 'Invalid batch split count.' };

  const totalDur = await probeAudioDuration(batchWavPath, bin);
  if (!Number.isFinite(totalDur) || totalDur < count * 0.5) {
    return { ok: false, reason: `Batched audio too short (${totalDur || 0}s) for ${count} beats.` };
  }

  let internal = [];
  for (const params of [
    { noiseDb: -35, minDur: 0.35 },
    { noiseDb: -32, minDur: 0.22 },
  ]) {
    const gaps = await detectSilences(batchWavPath, params, bin);
    internal = gaps.filter((g) => g.start > 0.25 && g.end < totalDur - 0.25);
    if (internal.length >= count - 1) break;
  }

  if (internal.length < count - 1) {
    return { ok: false, reason: `Found only ${internal.length} pause(s) for ${count} lines.` };
  }

  const chosen = [...internal]
    .sort((a, b) => b.dur - a.dur)
    .slice(0, count - 1)
    .sort((a, b) => a.mid - b.mid);

  const bounds = [0, ...chosen.map((g) => g.mid), totalDur];
  for (let i = 0; i < count; i++) {
    const segDur = bounds[i + 1] - bounds[i];
    if (segDur < 0.45 || segDur > 14) {
      return { ok: false, reason: `Split segment ${i + 1} duration (${segDur.toFixed(2)}s) out of range.` };
    }
  }

  for (let i = 0; i < count; i++) {
    const start = Math.max(0, bounds[i]);
    const dur = Math.max(0.1, bounds[i + 1] - start);
    await run(
      bin,
      [
        '-v', 'error', '-y',
        '-ss', start.toFixed(3), '-t', dur.toFixed(3), '-i', batchWavPath,
        '-af', 'silenceremove=start_periods=1:start_threshold=-42dB:start_duration=0.04:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_duration=0.04:start_silence=0.04,areverse',
        '-ar', '24000', '-ac', '1', outPaths[i],
      ],
      { windowsHide: true },
    );
    const outDur = await probeAudioDuration(outPaths[i], bin);
    if (!fs.existsSync(outPaths[i]) || fs.statSync(outPaths[i]).size < 1024 || !Number.isFinite(outDur) || outDur < 0.35) {
      return { ok: false, reason: `Split segment ${i + 1} produced invalid audio (${outDur || 0}s).` };
    }
  }

  return { ok: true, files: outPaths };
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

  const lockPath = path.join(outDir, 'voice.json');
  const locked = fs.existsSync(lockPath) ? JSON.parse(fs.readFileSync(lockPath, 'utf8')) : null;
  let activeGeminiModel = locked?.model || null;

  const files = new Array(beats.length).fill(null);
  const missingIndices = [];
  for (let i = 0; i < beats.length; i++) {
    if (audioOverrides?.[i] && fs.existsSync(audioOverrides[i])) {
      files[i] = audioOverrides[i];
    } else {
      missingIndices.push(i);
    }
  }

  if (missingIndices.length > 0 && locked && (locked.provider !== t.provider || (t.provider === 'gemini' && locked.voice !== t.geminiVoice))) {
    throw new ProviderBlockedError('tts', 'Voice settings changed. Restore the original provider or start a fresh reel.');
  }

  // Batch all missing Gemini beats into 1 API call (reduces 4 requests/reel -> 1 request/reel).
  if (t.provider === 'gemini' && missingIndices.length >= 2 && process.env.FLOW_TTS_BATCH !== '0') {
    const batchText = missingIndices.map((idx) => String(beats[idx].lineHindi || '').trim()).join('\n\n');
    const batchT = {
      ...t,
      geminiDirection:
        `${t.geminiDirection} Speak each paragraph below in order, leaving a clear 1.2-second silent pause between paragraphs. Do not speak any numbers, labels, or extra words.`,
    };
    const batchPath = path.join(outDir, 'vo-batch.wav');
    onProgress(`Synthesizing ${missingIndices.length} Hindi lines in 1 Gemini TTS request (${t.geminiVoice})...`);
    const batchRes = await synthGemini(batchText, batchPath, batchT, { preferredModel: activeGeminiModel, onProgress });
    activeGeminiModel = batchRes.model || activeGeminiModel;
    fs.writeFileSync(lockPath, JSON.stringify({ provider: t.provider, voice: t.geminiVoice, model: activeGeminiModel }));

    const targetPaths = missingIndices.map((idx) => path.join(outDir, `vo-${idx}.wav`));
    const split = await splitBatchedVoiceover(batchRes.filePath, missingIndices.length, targetPaths);
    try { fs.unlinkSync(batchRes.filePath); } catch {}

    if (split.ok) {
      missingIndices.forEach((beatIdx, k) => { files[beatIdx] = targetPaths[k]; });
      return files;
    }
    for (const p of targetPaths) {
      try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch {}
    }
    onProgress(`Batched voiceover could not be cleanly split (${split.reason}); falling back to per-beat synthesis...`);
  }

  for (const i of missingIndices) {
    const beat = beats[i];
    const base = path.join(outDir, `vo-${i}.wav`);
    if (t.provider === 'piper') files[i] = await synthPiper(beat.lineHindi, base, t);
    else if (t.provider === 'edge') files[i] = await synthEdge(beat.lineHindi, base, t);
    else if (t.provider === 'gemini') {
      const res = await synthGemini(beat.lineHindi, base, t, { preferredModel: activeGeminiModel, onProgress });
      activeGeminiModel = res.model || activeGeminiModel;
      files[i] = res.filePath;
    }
    else if (t.provider === 'local_tone') files[i] = await synthLocalTone(beat.durationSec || 4.5, base);
    else throw new ProviderBlockedError('tts', `Unsupported FLOW_TTS_PROVIDER "${t.provider}". Use piper, edge, or gemini.`);
    fs.writeFileSync(lockPath, JSON.stringify({ provider: t.provider, voice: t.geminiVoice, model: activeGeminiModel }));
  }
  return files;
}
