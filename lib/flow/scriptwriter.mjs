import {modalEnabled,tryModal} from './modal.mjs';
import { tryLocal } from './open-weights.mjs';
// Gemini first, with opt-in open-weight inference for transient errors.
import { envConfig, loadCharacters } from './config.mjs';

function buildCharacterContext(bible) {
  const chars = (bible.characters || [])
    .map((c) => `- ${c.name} (Flow character name: "${c.flowReferenceName || c.name}"): ${c.description} Speaking style: ${c.speakingStyle}`)
    .join('\n');
  const rules = (bible.brandRules || []).map((r) => `- ${r}`).join('\n');
  return `Brand: ${bible.brand || 'Winniee'} (Indian botanical resin jewellery brand)
Language for spoken dialogue and Instagram caption: ${bible.language || 'Hindi'} (write Hindi in natural Devanagari script)
Format: ${bible.showFormat}

Characters (saved inside Google Flow):
${chars}

Rules:
${rules}`;
}

function buildGenerationPrompt({ bible, topic, jewellery, previousTitles = [], storyContext = '' }) {
  const promoBlock = jewellery
    ? `THIS IS A PRODUCT PROMOTION REEL. Feature this exact Winniee resin jewellery piece naturally in the story:
- Name: ${jewellery.name}
- Category: ${jewellery.category}
- Colours: ${(jewellery.colours || []).join(', ') || 'botanical resin'}
- Description: ${jewellery.text || 'Handcrafted botanical resin jewellery'}
Mark exactly ONE scene (the product close-up or gifting/admiring moment) with "useProductImage": true so the automation uploads this exact render into Google Flow.`
    : `THIS IS A STORY-ONLY REEL (no hard product promotion; focus on Nisha & Sashi's charming contrast and Nisha's resin-flower craft world). Set "useProductImage": false on all scenes.`;

  const storyBlock = storyContext
    ? `\nSerial continuity so far (continue Nisha & Sashi's ongoing story naturally without repeating past beats):\n${storyContext}`
    : '';

  const avoidBlock = previousTitles.length > 0
    ? `\nAvoid repeating these recent episode concepts:\n${previousTitles.slice(-10).map((t) => `- ${t}`).join('\n')}`
    : '';

  return `${buildCharacterContext(bible)}

${promoBlock}${storyBlock}
${topic ? `\nUser requested topic/idea: ${topic}` : '\nCreate a fresh, engaging everyday slice-of-life episode idea.'}${avoidBlock}

Return ONLY valid JSON (no markdown fences) matching this exact schema:
{
  "title": "Short episode title in Hindi (plus short English subtitle in parentheses)",
  "hook": "1-sentence Hindi hook for the first 2 seconds",
  "caption": "Natural Hindi Instagram caption (2-3 short lines) followed by 3 to 5 relevant hashtags",
  "scenes": [
    {
      "sceneNumber": 1,
      "durationSec": 7,
      "characters": ["Nisha", "Sashi"],
      "useProductImage": false,
      "visualPrompt": "Detailed English cinematic prompt for Google Flow (Veo) in 9:16 vertical framing, naming Nisha and Sashi clearly, describing setting, lighting, expressions, camera movement, and exact Hindi spoken dialogue to generate with lip-sync.",
      "dialogueHindi": "Character: Hindi dialogue in Devanagari"
    }
  ]
}

Make 3 or 4 scenes total. Keep every visualPrompt vivid, cinematic, and faithful to Nisha (calm, cute, smiling resin-flower artist) and Sashi (strict, handsome professor in specs who rarely smiles).`;
}

function buildRevisionPrompt({ bible, currentScript, feedback }) {
  return `${buildCharacterContext(bible)}

Here is the current reel script JSON:
${JSON.stringify(currentScript, null, 2)}

The owner asked for these changes:
"${feedback}"

Apply the requested changes cleanly while keeping the exact same JSON schema (title, hook, caption, scenes with sceneNumber, durationSec, characters, useProductImage, visualPrompt, dialogueHindi). Return ONLY valid JSON with no markdown fences.`;
}

export function extractJson(text) {
  const cleaned = String(text || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Gemini did not return a JSON object');
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

export function validateScript(script, jewellery = null) {
  if (!script || typeof script !== 'object') throw new Error('Invalid script object');
  if (!Array.isArray(script.scenes) || script.scenes.length < 1) {
    throw new Error('Script must include at least 1 scene');
  }
  const scenes = script.scenes.slice(0, 6).map((s, idx) => ({
    sceneNumber: idx + 1,
    durationSec: Number(s.durationSec) || 7,
    characters: Array.isArray(s.characters) ? s.characters.map(String) : ['Nisha', 'Sashi'],
    useProductImage: Boolean(jewellery && s.useProductImage),
    visualPrompt: String(s.visualPrompt || '').trim(),
    dialogueHindi: String(s.dialogueHindi || '').trim(),
  }));
  if (scenes.some((s) => !s.visualPrompt)) {
    throw new Error('Every scene must have a visualPrompt');
  }
  if (jewellery && !scenes.some((s) => s.useProductImage)) {
    scenes[Math.min(1, scenes.length - 1)].useProductImage = true;
  }
  return {
    title: String(script.title || 'निशा और शशि').trim(),
    hook: String(script.hook || '').trim(),
    caption: String(script.caption || '').trim(),
    promo: Boolean(jewellery),
    jewellery: jewellery || null,
    scenes,
  };
}

function parseShortRetryMs(message = '') {
  const msg = String(message || '');
  if (/per\s+day|\d+h/i.test(msg)) return 0;
  const m = msg.match(/retry in\s+(?:(\d+)m)?(\d+(?:\.\d+)?)s\b/i);
  if (m) {
    const totalSec = Number(m[1] || 0) * 60 + Number(m[2] || 0);
    if (Number.isFinite(totalSec) && totalSec > 0 && totalSec <= 95) {
      return Math.ceil(totalSec + 2) * 1000;
    }
  }
  if (/per\s+minute/i.test(msg)) return 22000;
  return 0;
}

export async function callGeminiJson(parts, { temperature = 0.7, cfg = envConfig(), stage, boardSession, boardProgress, boardBudget = { remainingMs: 3600000 }, wait = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  if (!cfg.geminiApiKey) {
    throw new Error('GEMINI_API_KEY is missing in .env (get a free key from aistudio.google.com)');
  }
  const normalizedParts = typeof parts === 'string' ? [{ text: parts }] : parts;
  const body = JSON.stringify({
    contents: [{ role: 'user', parts: normalizedParts }],
    generationConfig: {
      temperature,
      responseMimeType: 'application/json',
    },
  });
  const requested = cfg.geminiModel?.trim().replace(/^models\//, '');
  const models = [...new Set([requested, 'gemini-3.8-flash'].filter(m => m && !/^gemini-2\.0-/i.test(m)))];
  const failures = [];
  let lastErr = null;
  let bestRpmRetry = null;

  const send = async url => {
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(120000) });
      return [res,await res.json().catch(err=>{if(res.ok)throw err;return {};})];
    } catch(err){
      if(err.name==='SyntaxError')throw Error('Invalid Gemini JSON');
      return [{status:504},{error:{message:'Gemini network request unavailable'}}];
    }
  };
  for (const model of models) {
    let unavailable = false;
    const url = `${cfg.geminiBaseUrl.replace(/\/$/, '')}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.geminiApiKey)}`;
    const delays = boardProgress ? [1, 3, 5, 10, 15, 30, 30, 30].map(minutes => minutes * 60000) : [1500];
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      const [res,json] = await send(url);
      if (res.ok && !json.error) {
        const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        if (!text) throw new Error('Gemini returned an empty response');
        return extractJson(text);
      }
      const errMsg = json.error?.message || JSON.stringify(json).slice(0, 200);
      lastErr = new Error(`Gemini API error (${res.status} on ${model}): ${errMsg}`);
      failures.push(lastErr.message);
      unavailable = res.status === 404;
      // One fallback pass per request, before waiting on a busy Gemini endpoint.
      if (attempt === 0 && [429, 500, 502, 503, 504].includes(res.status)) {
        const fallback = boardSession ? await boardSession.begin(normalizedParts,temperature,stage) : await (modalEnabled()?tryModal:tryLocal)(normalizedParts, temperature, res.status, cfg.fallbackProgress ?? boardProgress, cfg.onFallbackModel);
        if (fallback) return fallback;
      }
      if (res.status === 429) {
        const waitMs = parseShortRetryMs(errMsg);
        if (waitMs > 0 && (!bestRpmRetry || waitMs < bestRpmRetry.waitMs)) {
          bestRpmRetry = { url, model, waitMs };
        }
        break;
      }
      if (![500, 502, 503, 504].includes(res.status)) break;
      if (attempt === delays.length) break;
      let delay = delays[attempt];
      if (boardProgress) {
        const hint = res.headers?.get?.('retry-after');
        const suggested = hint && (/^\d+$/.test(hint) ? Number(hint)*1000 : Date.parse(hint)-Date.now());
        if (boardBudget.remainingMs <= 0 || suggested > boardBudget.remainingMs) break;
        delay = Math.min(boardBudget.remainingMs, Math.max(delay, suggested || 0));
        boardBudget.remainingMs -= delay;
        const duration = delay % 60000 ? `${Math.ceil(delay/1000)}s` : `${delay/60000} min`;
        const next = new Date(Date.now() + delay).toLocaleTimeString();
        boardProgress(`Gemini HTTP ${res.status}: waiting ${duration}. Next attempt at ${next}${boardBudget.remainingMs === 0 ? ' (final retry)' : ''}.`);
      }
      await wait(delay);
    }
    // Only switch models for unavailable endpoints, not quotas or bad requests.
    if (!unavailable) break;
  }

  if (bestRpmRetry) {
    await wait(bestRpmRetry.waitMs);
    const [res,json] = await send(bestRpmRetry.url);
    if (res.ok && !json.error) {
      const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      if (text) return extractJson(text);
    }
    lastErr = new Error(`Gemini API error (${res.status} on ${bestRpmRetry.model}): ${json.error?.message || JSON.stringify(json).slice(0, 200)}`);
  }

  if ((boardProgress || modalEnabled()) && /Gemini API error \((429|500|502|503|504) on /.test(lastErr?.message)) {
    throw Object.assign(lastErr,{code:'GEMINI_BUSY'});
  }
  throw new Error([...new Set([...failures, lastErr.message])].join('\n'));
}

/** Generates a new Nisha & Sashi Hindi reel script. */
export async function generateScript({ topic = '', jewellery = null, previousTitles = [], storyContext = '', bible = loadCharacters(), cfg = envConfig() } = {}) {
  const prompt = buildGenerationPrompt({ bible, topic, jewellery, previousTitles, storyContext });
  const raw = await callGeminiJson(prompt, { temperature: 0.85, cfg });
  return validateScript(raw, jewellery);
}

/** Revises an existing script based on the owner's Telegram edit instructions. */
export async function reviseScript({ currentScript, feedback, bible = loadCharacters(), cfg = envConfig() }) {
  const prompt = buildRevisionPrompt({ bible, currentScript, feedback });
  const raw = await callGeminiJson(prompt, { temperature: 0.7, cfg });
  return validateScript(raw, currentScript.jewellery || null);
}

/**
 * Adapts a user-supplied script into structured Google Flow scenes.
 * mode: 'exact' keeps the owner's Hindi dialogue verbatim; 'polish' lightly refines pacing/flow.
 */
export async function adaptUserScript({ rawScript, mode = 'exact', jewellery = null, storyContext = '', bible = loadCharacters(), cfg = envConfig() }) {
  const text = String(rawScript || '').trim();
  if (!text) throw new Error('Custom script text is required');
  const keepRule = mode === 'polish'
    ? 'Keep the owner’s exact plot, characters, and key lines, lightly polishing pacing and natural Hindi rhythm where helpful.'
    : 'KEEP THE OWNER’S SPOKEN DIALOGUE VERBATIM. Do not rewrite or replace their Hindi lines — only split them into 3 to 4 scenes and write vivid English visualPrompt directions for Google Flow (Veo) around their exact lines.';
  const promoBlock = jewellery
    ? `Feature this Winniee resin jewellery piece ("${jewellery.name}", ${jewellery.category}, ${jewellery.text || 'botanical resin'}) and mark the best product-moment scene with "useProductImage": true.`
    : 'No product image attached — set "useProductImage": false on all scenes.';
  const storyBlock = storyContext ? `\nOptional serial continuity context:\n${storyContext}` : '';

  const prompt = `${buildCharacterContext(bible)}

${keepRule}
${promoBlock}${storyBlock}

Owner's script / notes:
"""
${text}
"""

Return ONLY valid JSON matching the exact schema:
{
  "title": "Short episode title in Hindi (plus short English subtitle)",
  "hook": "1-sentence Hindi hook",
  "caption": "Natural Hindi Instagram caption with 3 to 5 relevant hashtags",
  "scenes": [
    {
      "sceneNumber": 1,
      "durationSec": 7,
      "characters": ["Nisha", "Sashi"],
      "useProductImage": false,
      "visualPrompt": "Detailed English cinematic prompt for Google Flow (Veo) in 9:16 vertical framing...",
      "dialogueHindi": "Character: Hindi dialogue"
    }
  ]
}`;

  const raw = await callGeminiJson(prompt, { temperature: mode === 'polish' ? 0.5 : 0.25, cfg });
  return validateScript(raw, jewellery);
}
