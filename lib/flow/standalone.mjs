// Standalone faceless Winniee product-ad pipeline (zero Replit dependency).
// Orchestrates shortlist picking, standalone Hindi script + rubric critic, free Hindi TTS,
// Nano Banana or local backdrops, optional credit-gated Google Flow reveal, local FFmpeg render,
// deterministic technical QC, and dual-channel review (Charcha + Telegram).
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ffmpeg, python } from '../paths.mjs';
import { envConfig } from './config.mjs';
import { loadCatalog, pickJewellery, prepareProductImage } from './catalog.mjs';
import { budget } from './credits.mjs';
import { renderJobInFlow } from './driver.mjs';
import { generateFlowMusicTrack, getMusicTrack } from './music-driver.mjs';
import { publishFlowReel } from './publisher.mjs';
import { reviewRenderedVideo } from './reviewer.mjs';
import { callGeminiJson } from './scriptwriter.mjs';
import { lovedIds } from './shortlist.mjs';
import { createJob, getJob, jobOutDir, listJobs, readState, updateJob, writeState } from './store.mjs';
import { ProviderBlockedError, synthesizeHindiLines } from './tts.mjs';
import { animateImageOnModal, generateModalBackdrop, generateNanoBananaBackdrop, visualConfig } from './visuals.mjs';

const run = promisify(execFile);
const STYLES = ['sunroom', 'nocturne', 'tide', 'haldi', 'bloom'];

const FORBIDDEN_AD_PATTERNS = [
  /\bnisha\b|\bsashi\b|निशा|शशि/i,
  /\bdesign concept\b|\bshould we make\b|\bkaun ?sa banayein\b|कौन सा बनाएँ|पहले क्या बनाएँ/i,
];

export function checkStandaloneScriptRules(script) {
  const issues = [];
  if (!script || !Array.isArray(script.beats) || script.beats.length < 3 || script.beats.length > 5) {
    issues.push('Script must contain 3 to 5 beats.');
    return issues;
  }
  const fullText = [
    script.title,
    script.hook,
    script.caption,
    script.tagline,
    ...script.beats.flatMap((b) => [b.lineHindi, b.captionTop, b.captionBottom]),
  ].join('\n');

  if (FORBIDDEN_AD_PATTERNS[0].test(fullText)) {
    issues.push('Standalone product ads must not include Nisha or Sashi serial characters.');
  }
  if (FORBIDDEN_AD_PATTERNS[1].test(fullText)) {
    issues.push('Treat pieces as finished Winniee products — no concept labels or manufacturing polls.');
  }
  if (script.beats[0]?.visualKind === 'product' || script.beats[0]?.visualKind === 'styled') {
    issues.push('Do not reveal the product on beat 1 — build curiosity first.');
  }
  if (!script.beats.slice(2).some((b) => ['product', 'styled', 'flow_reveal'].includes(b.visualKind))) {
    issues.push('Product reveal must appear in the payoff (beat 3 or later).');
  }
  return issues;
}

export function buildOfflineFacelessScript(piece, style = 'sunroom') {
  const name = piece?.name || 'Botanical Resin Piece';
  const category = (piece?.category || 'jewellery').toLowerCase();
  const isEarring = /earring|jhumk|stud|drop/i.test(category + ' ' + name);
  const hindiItem = isEarring ? 'ईयररिंग्स' : 'पेंडेंट';
  const colours = (piece?.colours || []).join(', ') || 'botanical';
  return {
    title: name,
    hook: 'एक छोटा सा तोहफ़ा, और एक बड़ी सी शर्त।',
    tagline: 'Real preserved botanicals in clear resin.',
    caption: `${name} · असली फूलों की याद, अब हमेशा के लिए। #Winniee #ResinJewellery #HandmadeIndia #BotanicalJewellery`,
    style,
    promo: true,
    jewellery: piece,
    beats: [
      {
        beatNumber: 1,
        durationSec: 4.8,
        lineHindi: 'उसने कहा था, इस बार कोई आम सा तोहफ़ा मत लाना। कुछ ऐसा, जो मुरझाए नहीं।',
        captionTop: 'Usne kaha tha…',
        captionBottom: 'Kuch aisa jo murjhaaye nahi.',
        visualKind: 'background',
        backgroundPrompt: `Warm Indian morning window light on a linen table with pressed ${colours} petals and a closed ivory ribbon gift box`,
      },
      {
        beatNumber: 2,
        durationSec: 5.0,
        lineHindi: 'मैंने डिब्बी थमाई, तो हँस के बोली, इसमें ऐसा क्या ख़ास है?',
        captionTop: 'Dibbi thamaayi toh boli,',
        captionBottom: 'Ismein kya khaas hai?',
        visualKind: 'background',
        backgroundPrompt: `Close-up of a neatly wrapped cream and gold gift box resting on natural sage cloth with soft shadows`,
      },
      {
        beatNumber: 3,
        durationSec: 5.2,
        lineHindi: `खोलते ही चुप हो गई। अंदर असली फूलों से बने ये ${hindiItem} थे।`,
        captionTop: 'Kholte hi chup ho gayi.',
        captionBottom: `Asli phoolon ke ${isEarring ? 'earrings' : 'pendants'}.`,
        visualKind: 'product',
        backgroundPrompt: '',
      },
      {
        beatNumber: 4,
        durationSec: 5.2,
        lineHindi: 'अब रोज़ पहनती है। कहती है, ये फूल कभी सूखते ही नहीं।',
        captionTop: 'Kehti hai…',
        captionBottom: 'Ye phool kabhi sookhte nahi.',
        visualKind: 'styled',
        backgroundPrompt: '',
      },
    ],
  };
}

/**
 * Generates a 4-beat faceless Hindi product ad script via Gemini, then runs the standalone
 * 5x20=100 rubric critic (no Nisha/Sashi serial checks) and auto-revises once if <85 or rule violation.
 */
export async function generateFacelessScript({ jewellery, previousTitles = [], topic = '', cfg = envConfig() }) {
  if (!cfg.geminiApiKey) {
    throw new ProviderBlockedError('gemini', 'GEMINI_API_KEY is missing in .env for script generation.');
  }
  const prompt = `You are a senior Indian ad director writing a 22–26 second FACELESS Hindi Instagram Reel for Winniee (botanical resin jewellery).

Product (treat as a finished, ready-to-wear Winniee product — NEVER ask whether to manufacture it, NEVER label as concept):
- Name: ${jewellery.name}
- Category: ${jewellery.category}
- Colours: ${(jewellery.colours || []).join(', ') || 'botanical'}
- Details: ${jewellery.text || 'Real preserved flowers in crystal-clear resin'}
${topic ? `- Requested angle: ${topic}` : ''}
${previousTitles.length ? `- Avoid repeating recent concepts: ${previousTitles.slice(-8).join('; ')}` : ''}

Hard rules:
1. NO faces, NO Nisha or Sashi serial characters, NO character portraits.
2. Natural spoken conversational Hindi in Devanagari (relatable Indian everyday situation — sister, mother, best friend, wedding, travel memory).
3. Delayed product reveal: beat 1 & 2 establish curiosity/situation with story backdrops; beat 3 reveals the jewellery; beat 4 lands the emotional/humorous punchline.
4. Make the specific botanical resin piece indispensable to the story (not interchangeable with perfume/chocolate).
5. No invented prices, discounts, waterproof claims, or more than 5 hashtags.

Return ONLY valid JSON:
{
  "title": "Short English/Hindi product title",
  "hook": "Opening 1-sentence Hindi hook",
  "tagline": "Short 5-8 word English brand end-line",
  "caption": "2-line natural Hindi Instagram caption with 3-5 hashtags",
  "style": "sunroom | nocturne | tide | haldi | bloom",
  "beats": [
    {
      "beatNumber": 1,
      "durationSec": 5,
      "lineHindi": "Spoken Devanagari Hindi line",
      "captionTop": "Short Hinglish top subtitle (3-5 words)",
      "captionBottom": "Short Hinglish punchy bottom subtitle (3-6 words)",
      "visualKind": "background | flow_reveal | product | styled",
      "backgroundPrompt": "Vertical 9:16 editorial photo description (no faces, no text, no jewellery)"
    }
  ]
}`;

  let script = await callGeminiJson(prompt, { temperature: 0.8, cfg });
  script.jewellery = jewellery;
  script.promo = true;
  if (!STYLES.includes(script.style)) script.style = 'sunroom';

  let review = await reviewFacelessScript({ script, cfg });
  if (review.verdict === 'revise' && review.fixInstructions) {
    const revisePrompt = `Revise this faceless Hindi Winniee product ad JSON to fix every issue listed below. Keep the exact JSON schema.\n\nCurrent script:\n${JSON.stringify(script, null, 2)}\n\nIssues to fix:\n${review.fixInstructions}\n\nReturn ONLY valid JSON.`;
    script = await callGeminiJson(revisePrompt, { temperature: 0.5, cfg });
    script.jewellery = jewellery;
    script.promo = true;
    review = await reviewFacelessScript({ script, cfg });
    review.autoRevised = true;
  }
  return { script, review };
}

export async function reviewFacelessScript({ script, cfg = envConfig() }) {
  const ruleIssues = checkStandaloneScriptRules(script);
  if (!cfg.geminiApiKey) {
    return {
      mode: 'standalone_faceless',
      overall: ruleIssues.length ? 50 : 85,
      verdict: ruleIssues.length ? 'revise' : 'pass',
      ruleIssues,
      notes: ruleIssues.length ? ruleIssues.join(' ') : 'Passed deterministic standalone ad checks (Gemini key not set).',
      fixInstructions: ruleIssues.join(' '),
      autoRevised: false,
    };
  }

  const prompt = `Review this FACELESS Hindi Winniee product ad script against the 100-point standalone ad rubric (NOT a serial episode):
${JSON.stringify(script, null, 2)}

Score each out of 20 (total /100):
1. hookStrength (scroll-stopping opening without giving away the product)
2. storyLogic (beats connect naturally, no contradictions)
3. humanHindi (real spoken Indian Hindi, not stiff translation)
4. productIndispensability (story specifically needs this preserved botanical resin piece; reveal lands at beat 3+)
5. facelessBrandFit (finished Winniee product, no faces, no Nisha/Sashi, no manufacturing poll, no fake claims)

Return ONLY valid JSON:
{
  "scores": { "hookStrength": 18, "storyLogic": 18, "humanHindi": 18, "productIndispensability": 18, "facelessBrandFit": 18 },
  "verdict": "pass or revise",
  "notes": "1 concise sentence",
  "fixInstructions": "Concrete fixes if revise, else empty string"
}`;
  const raw = await callGeminiJson(prompt, { temperature: 0.2, cfg });
  const s = raw?.scores || {};
  const clamp20 = (v) => Math.max(0, Math.min(20, Math.round(Number(v) || 15)));
  const scores = {
    hookStrength: clamp20(s.hookStrength),
    storyLogic: clamp20(s.storyLogic),
    humanHindi: clamp20(s.humanHindi),
    productIndispensability: clamp20(s.productIndispensability),
    facelessBrandFit: clamp20(s.facelessBrandFit),
  };
  const overall = Object.values(scores).reduce((a, b) => a + b, 0);
  const needsRevise = ruleIssues.length > 0 || raw?.verdict === 'revise' || overall < 85;
  return {
    mode: 'standalone_faceless',
    scores,
    overall,
    verdict: needsRevise ? 'revise' : 'pass',
    ruleIssues,
    notes: String(raw?.notes || '').trim(),
    fixInstructions: [...ruleIssues, String(raw?.fixInstructions || '').trim()].filter(Boolean).join(' '),
    autoRevised: false,
  };
}

/**
 * Deterministic technical QC on a rendered reel MP4 (dimensions, codec, sync, black frames, loudness).
 */
export async function runTechnicalQc(reelPath) {
  const bin = ffmpeg();
  if (!bin) throw new Error('FFmpeg is required for technical QC.');
  const ffprobe = path.join(path.dirname(bin), 'ffprobe' + path.extname(bin));
  const { stdout } = await run(ffprobe, ['-v', 'error', '-show_streams', '-of', 'json', reelPath], { windowsHide: true });
  const streams = JSON.parse(stdout).streams || [];
  const v = streams.find((s) => s.codec_type === 'video');
  const a = streams.find((s) => s.codec_type === 'audio');
  const issues = [];
  if (!v || v.codec_name !== 'h264' || v.width !== 720 || v.height !== 1280) {
    issues.push(`Expected 720x1280 H.264 video, got ${v ? `${v.width}x${v.height} ${v.codec_name}` : 'none'}.`);
  }
  const duration = Number(v?.duration || 0);
  const audioDur = Number(a?.duration || 0);
  if (duration < 20 || duration > 30) {
    issues.push(`Duration ${duration.toFixed(2)}s outside 20–30s target.`);
  }
  if (!a || a.codec_name !== 'aac' || Math.abs(audioDur - duration) > 0.25) {
    issues.push(`Audio stream missing or out of sync (video ${duration.toFixed(2)}s, audio ${audioDur.toFixed(2)}s).`);
  }

  let meanVolume = null;
  let maxVolume = null;
  const { stderr } = await run(
    bin,
    ['-xerror', '-hide_banner', '-i', reelPath, '-vf', 'blackdetect=d=0.5:pix_th=0.08', '-af', 'volumedetect', '-f', 'null', '-'],
    { windowsHide: true },
  );
  if (/black_start:/i.test(stderr)) issues.push('Detected black frame segment >= 0.5s.');
  const meanMatch = stderr.match(/mean_volume:\s*([\d.-]+)\s*dB/i);
  const maxMatch = stderr.match(/max_volume:\s*([\d.-]+)\s*dB/i);
  if (meanMatch) meanVolume = Number(meanMatch[1]);
  if (maxMatch) maxVolume = Number(maxMatch[1]);
  if (meanVolume !== null && (meanVolume < -30 || meanVolume > -10)) {
    issues.push(`Mean volume ${meanVolume} dB outside [-30, -10] dB range.`);
  }
  if (maxVolume !== null && maxVolume > -0.3) {
    issues.push(`Peak volume ${maxVolume} dB risks clipping.`);
  }
  return {
    passed: issues.length === 0,
    duration: Math.round(duration * 100) / 100,
    meanVolume,
    maxVolume,
    issues,
  };
}

function selectStyleForPiece(item, recentStyles = [], requested = 'auto') {
  if (requested === 'auto' || !requested) return 'auto';
  if (STYLES.includes(requested)) return requested;
  return 'auto';
}

function collectSavedAudioOverrides(outDir, beatCount) {
  const audioDir = path.join(outDir, 'audio');
  const overrides = {};
  for (let i = 0; i < beatCount; i++) {
    for (const ext of ['.wav', '.mp3']) {
      const candidate = path.join(audioDir, `vo-${i}${ext}`);
      if (fs.existsSync(candidate) && fs.statSync(candidate).size > 1024) {
        overrides[i] = candidate;
        break;
      }
    }
  }
  return overrides;
}

function collectSavedSceneFiles(existingJob, outDir, sceneCount) {
  const saved = {};
  for (const [k, filePath] of Object.entries(existingJob?.sceneFiles || {})) {
    if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).size > 1024) {
      saved[Number(k)] = filePath;
    }
  }
  const clipsDir = path.join(outDir, 'flow-clips');
  for (let n = 1; n <= sceneCount; n++) {
    if (saved[n]) continue;
    const candidate = path.join(clipsDir, `take-1-scene-${String(n).padStart(2, '0')}.mp4`);
    if (fs.existsSync(candidate) && fs.statSync(candidate).size > 1024) {
      saved[n] = candidate;
    }
  }
  return saved;
}

function findLatestResumableFacelessJob({ maxAgeMs = 36 * 3600 * 1000, productId = '', query = '', requireSavedAssets = false } = {}) {
  const now = Date.now();
  const tokens = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  const candidates = listJobs(50).filter((j) => {
    if (j.kind !== 'faceless' || j.status !== 'paused') return false;
    if (!Array.isArray(j.script?.beats) || j.script.beats.length === 0) return false;
    if (maxAgeMs > 0 && j.createdAt) {
      const age = now - Date.parse(j.createdAt);
      if (Number.isFinite(age) && age > maxAgeMs) return false;
    }
    if (productId && j.script?.jewellery?.id !== productId) return false;
    if (tokens.length > 0) {
      const hay = `${j.script?.jewellery?.name || ''} ${j.script?.jewellery?.category || ''} ${j.script?.title || ''}`.toLowerCase();
      if (!tokens.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
  if (!candidates.length) return null;

  let best = null;
  let bestScore = -1;
  for (const j of candidates) {
    const dir = jobOutDir(j.id);
    const audioCount = Object.keys(collectSavedAudioOverrides(dir, j.script.beats.length)).length;
    const clipCount = Object.keys(collectSavedSceneFiles(j, dir, 4)).length;
    const hasImg = ['product.png', 'product.jpg', 'product.webp'].some((f) => fs.existsSync(path.join(dir, f)));
    const score = clipCount * 100 + audioCount * 10 + (hasImg ? 1 : 0);
    if (requireSavedAssets && score === 0) continue;
    if (score > bestScore) {
      bestScore = score;
      best = j;
    }
  }
  return best;
}

/**
 * Produces a finished faceless Winniee vertical reel from the shortlist without Replit.
 * On any unattended Google/TTS provider failure, pauses cleanly (status: 'paused') and notifies Telegram.
 */
export async function produceFacelessReel({
  resumeJobId = '',
  autoResume = false,
  productId = '',
  query = '',
  topic = '',
  style = 'auto',
  useGeminiScript = null,
  ttsProvider = null,
  visualProvider = null,
  audioOverrides = null,
  useFlowStoryClips = null,
  useFlowReveal = null,
  flowClipPath = null,
  flowOffset = 0,
  reverseFlowReveal = null,
  useFlowMusic = null,
  musicTrackId = '',
  musicPrompt = '',
  reuseLibraryMusic = null,
  musicPath = null,
  runVideoQc = null,
  autoPublish = null,
  requireShortlist = null,
  flowRenderer = null,
  musicGenerator = null,
  videoQcFn = null,
  publishFn = null,
  onProgress = () => {},
  sendToTelegram = false,
  catalogOverride = null,
  cfg = envConfig(),
  tg = null,
} = {}) {
  const existingJob = resumeJobId
    ? (resumeJobId === 'latest'
      ? findLatestResumableFacelessJob({ maxAgeMs: 0, productId, query })
      : getJob(resumeJobId))
    : autoResume
      ? findLatestResumableFacelessJob({ maxAgeMs: 36 * 3600 * 1000, productId, query, requireSavedAssets: true })
      : null;

  if (resumeJobId && !existingJob) {
    throw new Error(
      resumeJobId === 'latest'
        ? 'No paused faceless job with saved progress found to resume.'
        : `Job not found: ${resumeJobId}`,
    );
  }

  onProgress(
    existingJob
      ? `[1/6] Resuming paused job ${existingJob.id} (reusing saved script, voiceover, and Flow clips)...`
      : '[1/6] Picking Winniee piece from catalogue/shortlist...',
  );
  const { items } = catalogOverride ? { items: catalogOverride } : await loadCatalog({ catalogUrl: cfg.catalogUrl });
  const loved = lovedIds();
  const state = readState();
  const winnieePool = items.filter((x) => x.brand === 'winniee');

  let piece = null;
  if (existingJob?.script?.jewellery) {
    const savedPiece = existingJob.script.jewellery;
    const catalogMatch = winnieePool.find((x) => x.id === savedPiece.id) || null;
    const primary = catalogMatch?.photos?.find((p) => p.kind === 'product') || catalogMatch?.photos?.[0] || null;
    piece = {
      ...(catalogMatch || {}),
      ...savedPiece,
      photoSrc: savedPiece.photoSrc || primary?.src || '',
      photoUrl: savedPiece.photoUrl || primary?.url || '',
      thumbUrl: savedPiece.thumbUrl || primary?.thumbUrl || '',
    };
  } else {
    const mustUseShortlist = requireShortlist ?? Boolean(cfg.facelessRequireShortlist);
    if (mustUseShortlist && !productId && !query && loved.length === 0) {
      throw new ProviderBlockedError(
        'shortlist',
        'Faceless automation paused: your ❤️ Shortlist is empty. Heart at least one Winniee piece in Flow Studio or unset FLOW_FACELESS_REQUIRE_SHORTLIST.',
      );
    }
    const shortlistPool = productId
      ? winnieePool.filter((x) => x.id === productId)
      : loved.length
        ? winnieePool.filter((x) => loved.includes(x.id))
        : winnieePool;

    piece = pickJewellery(shortlistPool, {
      id: productId,
      query,
      recentIds: state.recentProductIds,
      shortlistIds: loved,
    });
  }
  if (!piece) {
    throw new Error('Select a product or shortlist at least one Winniee piece first.');
  }
  const fullItem = winnieePool.find((x) => x.id === piece.id) || piece;
  const chosenStyle = existingJob?.style || selectStyleForPiece(fullItem, state.recentStyles || [], style);
  const shouldUseGemini = useGeminiScript ?? Boolean(cfg.geminiApiKey);
  const initialScript = existingJob?.script || buildOfflineFacelessScript(piece, chosenStyle);
  const job = existingJob || createJob({
    kind: 'faceless',
    canon: false,
    scriptSource: shouldUseGemini ? 'gemini_faceless' : 'offline_faceless',
    topic,
    script: initialScript,
  });
  const outDir = jobOutDir(job.id);
  updateJob(job.id, { status: 'rendering', style: chosenStyle, sceneCap: budget().perScene, pausedReason: null, error: null });

  try {
    let script = initialScript;
    let scriptReview = existingJob?.review || {
      mode: 'standalone_faceless',
      overall: 85,
      verdict: 'pass',
      notes: 'Offline template script (zero API spend).',
      autoRevised: false,
    };

    if (existingJob) {
      onProgress(`[2/6] Reusing saved Hindi script for "${piece.name}" (0 API calls)...`);
    } else if (shouldUseGemini) {
      onProgress(`[2/6] Writing & reviewing Hindi script for "${piece.name}"...`);
      const gen = await generateFacelessScript({
        jewellery: piece,
        previousTitles: state.recentTitles,
        topic,
        cfg,
      });
      script = gen.script;
      scriptReview = gen.review;
      updateJob(job.id, { script, review: scriptReview });
    } else {
      updateJob(job.id, { review: scriptReview });
    }

    // Prepare original catalogue images (never altered by AI) and checkpoint paths immediately.
    const productImagePath = (existingJob?.productImagePath && fs.existsSync(existingJob.productImagePath))
      ? existingJob.productImagePath
      : await prepareProductImage(piece, outDir);
    const styledPhoto = (fullItem.photos || []).find((p) => p.kind === 'styled');
    const styledImagePath = (existingJob?.styledImagePath && fs.existsSync(existingJob.styledImagePath))
      ? existingJob.styledImagePath
      : styledPhoto
        ? await prepareProductImage({ photoSrc: styledPhoto.src, photoUrl: styledPhoto.url }, path.join(outDir, 'styled'))
        : productImagePath;
    updateJob(job.id, { productImagePath, styledImagePath });

    // Synthesize Hindi narration via configured provider (reusing any already-recorded WAVs on disk).
    const savedAudio = collectSavedAudioOverrides(outDir, script.beats.length);
    const mergedAudioOverrides = { ...savedAudio, ...(audioOverrides || {}) };
    const reusedAudioCount = Object.keys(savedAudio).length;
    onProgress(
      reusedAudioCount === script.beats.length
        ? `[3/6] Reusing all ${reusedAudioCount} saved Hindi voiceover clips (0 TTS calls)...`
        : `[3/6] Recording Hindi voiceover (${script.beats.length - reusedAudioCount} remaining of ${script.beats.length} lines)...`,
    );
    const audioClips = await synthesizeHindiLines(script.beats, path.join(outDir, 'audio'), {
      providerOverride: ttsProvider,
      audioOverrides: mergedAudioOverrides,
      onProgress,
      cfg,
    });
    updateJob(job.id, { audioClips });

    // Deterministically align beat visuals so pre-reveal beats are story scenes, revealBeatIndex is product/flow_reveal, and trailing beat is styled.
    const visMode = (visualProvider || visualConfig(cfg).provider || 'local').toLowerCase();
    const shouldUseFlowStory = useFlowStoryClips ?? (visMode === 'flow' || Boolean(cfg.useFlowStoryClips));
    const shouldUseFlowReveal = useFlowReveal ?? Boolean(cfg.useFlowReveal);
    const foundRevealIdx = script.beats.findIndex((b, idx) => idx >= 2 && ['product', 'styled', 'flow_reveal'].includes(b.visualKind));
    const revealBeatIndex = foundRevealIdx >= 0 ? foundRevealIdx : Math.min(2, script.beats.length - 1);

    for (let i = 0; i < script.beats.length; i++) {
      if (i < revealBeatIndex) {
        script.beats[i].visualKind = 'background';
      } else if (i > revealBeatIndex && !['styled', 'product'].includes(script.beats[i].visualKind)) {
        script.beats[i].visualKind = 'styled';
      }
    }

    const backgroundImages = [];
    const beatVideos = [];
    const flowScenes = [];
    const flowSceneTargets = [];
    const hasModalVideo = Boolean(process.env.MODAL_VIDEO_URL?.trim());

    for (let i = 0; i < script.beats.length; i++) {
      const beat = script.beats[i];
      const isProductBeat = i >= revealBeatIndex;
      const scenePrompt = (beat.backgroundPrompt || '').trim()
        || `Warm sunlit Indian home table scene evoking: ${beat.captionTop || ''} ${beat.captionBottom || ''}, soft botanical petals, linen cloth, gift box`;
      let bgPath = null;
      if (!isProductBeat && !shouldUseFlowStory) {
        if (visMode === 'modal') {
          bgPath = await generateModalBackdrop(scenePrompt, path.join(outDir, `bg-${i}.jpg`));
        } else if (visMode === 'nano_banana') {
          bgPath = await generateNanoBananaBackdrop(scenePrompt, path.join(outDir, `bg-${i}.jpg`), { cfg });
        }
      }
      backgroundImages.push(bgPath);

      let vidPath = null;
      if (!isProductBeat && shouldUseFlowStory) {
        const sceneNumber = flowScenes.length + 1;
        flowScenes.push({
          sceneNumber,
          durationSec: Math.max(4, Math.min(8, Math.round(Number(beat.durationSec) || 5))),
          characters: [],
          useProductImage: false,
          visualPrompt: `Vertical 9:16 Indian luxury lifestyle video in warm natural daylight: ${scenePrompt}. Gentle cinematic camera movement, tactile petals and fabric, no faces, no people, no text, no jewellery.`,
          dialogueHindi: '',
        });
        flowSceneTargets.push({ kind: 'story', beatIndex: i });
      } else if (hasModalVideo && !isProductBeat && bgPath && fs.existsSync(bgPath)) {
        const motionPrompt = `${scenePrompt}, gentle handheld breeze, warm shifting sunlight`;
        vidPath = await animateImageOnModal(bgPath, motionPrompt, path.join(outDir, `beat-${i}.mp4`));
      }
      beatVideos.push(vidPath);
    }

    let resolvedFlowClip = flowClipPath;
    if (shouldUseFlowReveal && !resolvedFlowClip) {
      const sceneNumber = flowScenes.length + 1;
      const flowPrompt = `Vertical 9:16 macro luxury jewellery reveal in warm natural Indian daylight: a pair of slender hands gently opens a velvet-lined ivory gift box revealing the exact ${piece.name} (${piece.category}) resting inside, crisp sparkling resin clarity, preserve every petal and gold detail unchanged, smooth slow camera push-in, no faces, no text.`;
      flowScenes.push({
        sceneNumber,
        durationSec: 6,
        characters: [],
        useProductImage: true,
        visualPrompt: flowPrompt,
        dialogueHindi: '',
      });
      flowSceneTargets.push({ kind: 'reveal' });
    }

    // Batch all Google Flow video scenes (story beats + reveal) into ONE browser session.
    if (flowScenes.length > 0) {
      const savedSceneFiles = collectSavedSceneFiles(existingJob || job, outDir, flowScenes.length);
      const missingCount = flowScenes.filter((sc) => !savedSceneFiles[sc.sceneNumber]).length;
      if (missingCount === 0) {
        onProgress(`[4/6] Reusing all ${flowScenes.length} saved Google Flow video clip(s) (0 credits)...`);
        for (let idx = 0; idx < flowSceneTargets.length; idx++) {
          const target = flowSceneTargets[idx];
          const clip = savedSceneFiles[flowScenes[idx].sceneNumber] || null;
          if (!clip) continue;
          if (target.kind === 'story') beatVideos[target.beatIndex] = clip;
          else if (target.kind === 'reveal') resolvedFlowClip = clip;
        }
      } else {
        onProgress(
          Object.keys(savedSceneFiles).length > 0
            ? `[4/6] Reusing ${Object.keys(savedSceneFiles).length} saved clip(s); generating ${missingCount} remaining clip(s) in Google Flow...`
            : `[4/6] Generating ${flowScenes.length} video clip(s) in Google Flow...`,
        );
        const flowJob = {
          ...getJob(job.id),
          take: 1,
          sceneCap: budget().perScene,
          sceneFiles: savedSceneFiles,
          productImagePath,
          outDir: path.join(outDir, 'flow-clips'),
          script: {
            title: script.title,
            scenes: flowScenes,
          },
        };
        try {
          const renderFn = flowRenderer || renderJobInFlow;
          const rendered = await renderFn(flowJob, { cfg, onProgress, skipStitch: true });
          const renderedClips = rendered?.clips || [];
          for (let idx = 0; idx < flowSceneTargets.length; idx++) {
            const target = flowSceneTargets[idx];
            const clip = renderedClips[idx] || null;
            if (!clip) continue;
            if (target.kind === 'story') {
              beatVideos[target.beatIndex] = clip;
            } else if (target.kind === 'reveal') {
              resolvedFlowClip = clip;
            }
          }
        } catch (flowErr) {
          throw new ProviderBlockedError('flow', `Google Flow video paused: ${flowErr.message}`);
        }
      }
    }

    if (resolvedFlowClip && fs.existsSync(resolvedFlowClip)) {
      const revealBeat = script.beats[revealBeatIndex] || script.beats[script.beats.length - 1];
      revealBeat.visualKind = 'flow_reveal';
    } else if (script.beats[revealBeatIndex]?.visualKind === 'flow_reveal') {
      script.beats[revealBeatIndex].visualKind = 'product';
    }

    // Resolve Google Flow Music soundtrack (cached library track or live generation via your Google Flow account).
    let resolvedMusicPath = musicPath || (existingJob?.musicPath && fs.existsSync(existingJob.musicPath) ? existingJob.musicPath : null);
    let resolvedMusicTrackId = musicTrackId || existingJob?.musicTrackId || null;
    if (!resolvedMusicPath && resolvedMusicTrackId) {
      const savedTrack = getMusicTrack(resolvedMusicTrackId);
      if (savedTrack?.filePath && fs.existsSync(savedTrack.filePath)) {
        resolvedMusicPath = savedTrack.filePath;
      }
    }
    const shouldUseFlowMusic = useFlowMusic ?? Boolean(cfg.flowMusicEnabled);
    if (shouldUseFlowMusic && !resolvedMusicPath) {
      onProgress('[5/6] Getting Google Flow Music soundtrack...');
      const genFn = musicGenerator || generateFlowMusicTrack;
      try {
        const generated = await genFn({
          prompt: musicPrompt,
          script,
          style: script.style || chosenStyle,
          instrumental: cfg.flowMusicInstrumental ?? true,
          outDir: path.join(outDir, 'music'),
          jobId: job.id,
          reuseLibrary: reuseLibraryMusic ?? Boolean(cfg.flowMusicReuse),
          onProgress,
          cfg,
        });
        resolvedMusicPath = generated?.trackPath || null;
        resolvedMusicTrackId = generated?.track?.id || null;
        updateJob(job.id, { musicPath: resolvedMusicPath, musicTrackId: resolvedMusicTrackId });
      } catch (musicErr) {
        throw new ProviderBlockedError('flow_music', `Google Flow Music paused: ${musicErr.message}`);
      }
    } else if (resolvedMusicPath) {
      onProgress('[5/6] Reusing saved Google Flow Music soundtrack (0 credits)...');
    }

    const bin = ffmpeg();
    if (!bin) throw new Error('Install FFmpeg to render reels locally.');

    const manifestPath = path.join(outDir, 'manifest.json');
    fs.writeFileSync(
      manifestPath,
      JSON.stringify(
        {
          outDir,
          ffmpeg: bin,
          style: style === 'auto' ? 'auto' : (script.style || chosenStyle),
          title: script.title,
          tagline: script.tagline || 'Preserved real botanicals in resin.',
          beats: script.beats,
          audioClips,
          backgroundImages,
          beatVideos,
          productImage: productImagePath,
          styledImage: styledImagePath,
          flowRevealClip: resolvedFlowClip || null,
          flowRevealOffset: flowOffset,
          reverseFlowReveal: reverseFlowReveal ?? Boolean(cfg.reverseFlowReveal),
          musicPath: resolvedMusicPath || null,
        },
        null,
        2,
      ),
    );

    onProgress('[6/6] Rendering final 9:16 reel with FFmpeg + running QC...');
    const renderer = fileURLToPath(new URL('./faceless_render.py', import.meta.url));
    await run(python(), [renderer, manifestPath], { windowsHide: true, timeout: 180000 });

    const reelPath = path.join(outDir, 'reel.mp4');
    const coverPath = path.join(outDir, 'cover.jpg');
    const technicalQc = await runTechnicalQc(reelPath);

    writeState({ recentStyles: [...(state.recentStyles || []), chosenStyle].slice(-2) });
    let doneJob = updateJob(job.id, {
      status: technicalQc.passed ? 'awaiting_human_review' : 'qc_hold',
      productImagePath,
      musicPath: resolvedMusicPath || null,
      musicTrackId: resolvedMusicTrackId,
      reelPath,
      coverPath,
      technicalQc,
      take: 1,
    });

    const shouldAutoPublish = autoPublish ?? Boolean(cfg.facelessAutopublish);
    const shouldRunVideoQc = runVideoQc ?? (shouldAutoPublish || Boolean(cfg.facelessRunVideoQc));
    let videoQc = null;

    if (shouldRunVideoQc && technicalQc.passed) {
      onProgress('Running Gemini full video + audio QC...');
      const qcRunner = videoQcFn || reviewRenderedVideo;
      try {
        videoQc = await qcRunner(doneJob, { cfg });
      } catch (qcErr) {
        videoQc = {
          passed: false,
          score: null,
          issues: [qcErr.message],
          summary: `Video QC unavailable: ${qcErr.message}`,
        };
      }
      const minScore = cfg.facelessMinQcScore ?? 90;
      const qcPassed = Boolean(videoQc?.passed && (videoQc.score ?? 0) >= minScore);
      videoQc = { ...videoQc, passed: qcPassed };
      onProgress(`Video QC finished: ${videoQc.score ?? '—'}/100 (${qcPassed ? 'PASS' : 'HOLD'})`);
      doneJob = updateJob(job.id, {
        videoQc,
        status: qcPassed ? 'awaiting_human_review' : 'qc_hold',
      });
    }

    // Opt-in hands-off autopilot publishing: ONLY runs when FLOW_FACELESS_AUTOPUBLISH=1, FLOW_AUTO_POST=1,
    // technical QC passes, AND Gemini full video+audio QC meets the score threshold.
    let autoPublishNote = null;
    if (shouldAutoPublish) {
      if (!technicalQc.passed || !videoQc?.passed) {
        autoPublishNote = `Auto-publish held: ${!technicalQc.passed ? 'technical QC failed' : `AI video QC ${videoQc?.score ?? '—'}/100 below ${cfg.facelessMinQcScore ?? 90}`}.`;
      } else {
        const pubRunner = publishFn || publishFlowReel;
        try {
          const pubResult = await pubRunner(doneJob, { cfg });
          if (pubResult?.posted) {
            doneJob = updateJob(job.id, {
              status: 'posted',
              instagram: pubResult,
              autoPublished: true,
            });
            autoPublishNote = `Auto-published to Instagram: ${pubResult.permalink || pubResult.id}`;
          } else {
            autoPublishNote = `Auto-publish skipped: ${pubResult?.reason || 'Instagram publishing not configured.'}`;
          }
        } catch (pubErr) {
          doneJob = updateJob(job.id, { status: 'check_publish', error: pubErr.message });
          autoPublishNote = `Auto-publish error (check Instagram before retrying): ${pubErr.message}`;
        }
      }
    }

    if (sendToTelegram && tg?.configured) {
      const qcLine = `Technical QC: ${technicalQc.passed ? 'PASS' : 'HOLD'} (${technicalQc.duration}s · ${technicalQc.meanVolume ?? '—'} dB)${videoQc ? ` · AI QC: ${videoQc.score ?? '—'}/100 (${videoQc.passed ? 'PASS' : 'HOLD'})` : ''}`;
      await tg.sendVideo(
        reelPath,
        `${doneJob.status === 'posted' ? 'Faceless Auto-Posted' : 'Faceless Draft'} [${doneJob.id}]\n${script.title} (${technicalQc.duration}s)\n${script.caption}`,
      );
      if (doneJob.status === 'posted') {
        await tg.sendMessage(`${autoPublishNote}\n${qcLine}\nLog a human rating anytime with /rate ${doneJob.id} <0-100> approve <note>.`);
      } else {
        await tg.sendMessage(
          [
            `Ready for your rating [${doneJob.id}]`,
            qcLine,
            autoPublishNote || '',
            `Reply /rate ${doneJob.id} <0-100> <approve|revise|reject> <note> or tap below.`,
          ].filter(Boolean).join('\n'),
          {
            reply_markup: {
              inline_keyboard: [
                [
                  { text: 'Approve & Save MP4', callback_data: `fapprove_1:${doneJob.id}` },
                  { text: 'Approve & Publish IG', callback_data: `fpublish_1:${doneJob.id}` },
                ],
                [
                  { text: 'Reject', callback_data: `freject_1:${doneJob.id}` },
                ],
              ],
            },
          },
        );
      }
    }

    return doneJob;
  } catch (err) {
    const isPaused =
      err instanceof ProviderBlockedError ||
      ['PROVIDER_PAUSED', 'FLOW_LOGIN_REQUIRED', 'FLOW_VERIFICATION_REQUIRED', 'FLOW_CDP_UNREACHABLE', 'BROWSER_BUSY'].includes(err?.code);
    const pausedJob = updateJob(job.id, {
      status: isPaused ? 'paused' : 'failed',
      error: err.message,
      pausedReason: isPaused ? err.message : null,
      pausedProvider: err.provider || null,
    });
    if (isPaused && tg?.configured) {
      await tg.sendMessage(
        `Paused [${pausedJob.id}] (${err.provider || 'provider'}): ${err.message}\nSaved progress is checkpointed. No paid fallback was triggered.`,
        {
          reply_markup: {
            inline_keyboard: [
              [{ text: '▶️ Resume from Checkpoint', callback_data: `fresume_1:${pausedJob.id}` }],
            ],
          },
        },
      ).catch(() => {});
    }
    if (isPaused) return pausedJob;
    throw err;
  }
}

/**
 * Approval-gated Instagram publishing for a faceless or Flow reel.
 * Refuses to publish unless explicitUserApproval === true AND job was approved by the human owner.
 */
export async function publishApprovedReel(jobId, { explicitUserApproval = false, publishFn, cfg = envConfig() } = {}) {
  const job = getJob(jobId);
  if (!job) throw new Error(`Job not found: ${jobId}`);
  if (explicitUserApproval !== true) {
    throw new Error('Instagram publishing is blocked: explicit user approval is required.');
  }
  const humanApproved = job.humanRating?.decision === 'approve' || job.status === 'final_approved';
  if (!humanApproved) {
    throw new Error('Instagram publishing is blocked: approve this finished reel first before publishing.');
  }
  if (!job.reelPath || !fs.existsSync(job.reelPath)) {
    throw new Error('Finished reel.mp4 is missing.');
  }
  const result = await publishFn(job, { cfg });
  if (result?.posted) {
    return updateJob(jobId, { status: 'posted', instagram: result });
  }
  return { job: getJob(jobId), result };
}
