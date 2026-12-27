import {stockKeys} from './stock.mjs';
// REST API handlers for Flow Studio (❤️ 2.4k render shortlist, Nisha & Sashi portraits, custom scripts, Canon/Standalone).
import fs from 'node:fs';
import path from 'node:path';
import { envConfig } from './config.mjs';
import { loadCatalog } from './catalog.mjs';
import { findCharacterImage, listCharacterAssets, saveCharacterImage } from './characters.mjs';
import { budget } from './credits.mjs';
import { createAndNotifyDraft, localReel, requireReelStorage } from './daemon.mjs';
import { analyzeHookVideo } from './hook-scout.mjs';
import { deleteHookClip, getHookClip, listHookClips, listReferenceHooks, saveHookClip } from './hooks.mjs';
import { loadShortlist, setStage, toggleLove } from './shortlist.mjs';
import { deleteJob, getJob, listJobs, readState, updateJob, writeState } from './store.mjs';
import { loadStory } from './story.mjs';
import { TelegramClient } from './telegram.mjs';
import { recordHumanRating, summarizeRatings } from './ratings.mjs';
import { forkFacelessTake, produceFacelessReel, publishApprovedReel } from './standalone.mjs';
import { publishFlowReel } from './publisher.mjs';
import { checkTtsProvider } from './tts.mjs';
import { checkVisualProvider } from './visuals.mjs';
import { checkFlowMusicProvider, generateFlowMusicTrack, getMusicTrack, listMusicLibrary } from './music-driver.mjs';

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const VIDEO_MIME = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.m4v': 'video/x-m4v' };
const AUDIO_MIME = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg' };

export const FLOW_API = {
  'GET flow/state': async () => {
    const shortlist = loadShortlist();
    const cfg = envConfig();
    const state = readState();
    const flowMusic = await checkFlowMusicProvider(cfg);
    return {
      budget: budget(),
      shortlistCount: Object.keys(shortlist.items).length,
      shortlist: shortlist.items,
      characters: listCharacterAssets(),
      hooks: listHookClips(),
      musicLibrary: listMusicLibrary(),
      story: loadStory(),
      stock:Object.entries(stockKeys()).filter(([,key])=>key).map(([p])=>p),
      jobs: listJobs(20),
      ratings: summarizeRatings(),
      schedule: {
        dailyMode: cfg.dailyMode,
        dailyTime: cfg.dailyTime,
        timezone: cfg.timezone,
        paused: Boolean(state.dailyPaused),
        lastDailyDate: state.lastDailyDate || null,
        facelessAutopublish: Boolean(cfg.facelessAutopublish && cfg.autoPost),
        minQcScore: cfg.facelessMinQcScore,
      },
      defaults: {Story:cfg.useFlowStoryClips || checkVisualProvider(cfg).provider==='flow',Reveal:cfg.useFlowReveal,Music:cfg.flowMusicEnabled},
      providers: {
        tts: await checkTtsProvider(cfg),
        visual: checkVisualProvider(cfg),
        flowMusic,
        geminiConfigured: Boolean(cfg.geminiApiKey),
        telegramConfigured: Boolean(cfg.telegramBotToken && cfg.telegramChatId),
        instagramAutoPost: Boolean(cfg.autoPost),
      },
    };
  },

  'POST flow/schedule': async (body = {}) => {
    const paused = Boolean(body.paused);
    const next = writeState({ dailyPaused: paused });
    return { paused: Boolean(next.dailyPaused), lastDailyDate: next.lastDailyDate || null };
  },

  'GET flow/music': async () => {
    const cfg = envConfig();
    return {
      provider: await checkFlowMusicProvider(cfg),
      tracks: listMusicLibrary(),
    };
  },

  'POST flow/music': async (body = {}) => {
    requireReelStorage();
    const cfg = envConfig();
    const res = await generateFlowMusicTrack({
      prompt: String(body.prompt || '').trim(),
      style: String(body.style || 'sunroom').trim(),
      instrumental: body.instrumental !== false,
      reuseLibrary: Boolean(body.reuseLibrary),
      cfg,
    });
    return {
      track: res.track,
      cached: res.cached,
      tracks: listMusicLibrary(),
    };
  },

  'POST flow/retake': async (body={}) => {
    if(body.confirmCredits!==true) throw Error('Confirm the selected Flow regeneration');
    requireReelStorage();
    const take = forkFacelessTake(body.jobId,body.part);
    return {job:await produceFacelessReel({resumeJobId:take.id,autoPublish:false})};
  },

  'POST flow/render-board':async (body={})=>{
    if(!/^flow-\d{8}-[a-f0-9]{6}$/.test(body.id)||!getJob(body.id)?.script?.hybrid||body.confirm!==true)throw Error('Select a saved hybrid storyboard and confirm rendering.');
    requireReelStorage();
    const cfg=envConfig();
    return {job:await produceFacelessReel({resumeJobId:body.id,cfg,sendToTelegram:Boolean(body.sendToTelegram),tg:body.sendToTelegram?new TelegramClient(cfg):null})};
  },
  'POST flow/faceless': async (body = {}) => {
    requireReelStorage();
    const cfg = envConfig();
    const tg = body.sendToTelegram ? new TelegramClient(cfg) : null;
    const job = await produceFacelessReel({
      productId: String(body.productId || '').trim(),
      query: String(body.query || '').trim(),
      topic: String(body.topic || '').trim(),
      style: String(body.style || 'auto').trim(),
      pipeline:body.pipeline==='hybrid'?'hybrid':'classic',format:String(body.format||'auto'),storyboardOnly:body.storyboardOnly===true,
      useGeminiScript: typeof body.useGeminiScript === 'boolean' ? body.useGeminiScript : undefined,
      ttsProvider: body.ttsProvider ? String(body.ttsProvider).trim() : null,
      visualProvider: body.visualProvider ? String(body.visualProvider).trim() : null,
      useFlowStoryClips: typeof body.useFlowStoryClips === 'boolean' ? body.useFlowStoryClips : undefined,
      useFlowReveal: typeof body.useFlowReveal === 'boolean' ? body.useFlowReveal : undefined,
      useFlowMusic: typeof body.useFlowMusic === 'boolean' ? body.useFlowMusic : undefined,
      musicTrackId: String(body.musicTrackId || '').trim(),
      musicPrompt: String(body.musicPrompt || '').trim(),
      reuseLibraryMusic: typeof body.reuseLibraryMusic === 'boolean' ? body.reuseLibraryMusic : undefined,
      runVideoQc: typeof body.runVideoQc === 'boolean' ? body.runVideoQc : undefined,
      autoPublish: typeof body.autoPublish === 'boolean' ? body.autoPublish : undefined,
      sendToTelegram: Boolean(body.sendToTelegram),
      cfg,
      tg,
    });
    return { job, ratings: summarizeRatings() };
  },

  'GET flow/ratings': async () => {
    return summarizeRatings();
  },

  'POST flow/rate': async (body = {}) => {
    const jobId = String(body.jobId || '').trim();
    const job = jobId ? getJob(jobId) : null;
    const { entry, summary } = recordHumanRating({
      reelId: String(body.reelId || job?.id || jobId).trim(),
      jobId: job?.id || null,
      productId: job?.script?.jewellery?.id || body.productId || null,
      title: job?.script?.title || body.title || '',
      score: body.score,
      decision: body.decision,
      note: body.note || '',
      source: body.source || 'human',
    });
    let updatedJob = job;
    if (job) {
      const nextStatus = entry.decision === 'approve' ? 'final_approved' : entry.decision === 'reject' ? 'rejected' : 'needs_revision';
      updatedJob = updateJob(job.id, { status: nextStatus, humanRating: entry });
    }
    return { entry, job: updatedJob, ratings: summary };
  },

  'POST flow/publish': async (body = {}) => {
    const jobId = String(body.jobId || '').trim();
    if (!jobId) throw new Error('jobId is required');
    const out = await publishApprovedReel(jobId, {
      explicitUserApproval: body.confirmPublish === true,
      publishFn: publishFlowReel,
      cfg: envConfig(),
    });
    return { job: getJob(jobId), outcome: out };
  },

  'POST flow/delete': async (body = {}) => {
    const id = String(body.id || body.jobId || '').trim();
    deleteJob(id);
    return { deleted: true, id, jobs: listJobs(20) };
  },

  'GET flow/reference-hooks': async (q = {}) => {
    return listReferenceHooks({ tag: q.tag || '', platform: q.platform || 'all', search: q.q || '', limit: q.limit || 120 });
  },

  'POST flow/watch-hook': async (body = {}) => {
    const url = String(body.url || '').trim();
    if (!url) throw new Error('Paste an Instagram Reel, YouTube Short, or TikTok URL');
    const record = await analyzeHookVideo({ url, caption: String(body.caption || '').trim(), cfg: envConfig() });
    return { record };
  },

  'GET flow/hooks': async () => {
    return { hooks: listHookClips() };
  },

  'POST flow/hooks': async (body = {}) => {
    const dataUrl = String(body.dataUrl || '');
    const m = dataUrl.match(/^data:video\/([a-z0-9.+-]+);base64,(.+)$/i);
    if (!m) throw new Error('Expected base64 video dataUrl (MP4, MOV, or WebM)');
    const rawExt = path.extname(String(body.fileName || '')).toLowerCase() || (m[1].includes('webm') ? '.webm' : '.mp4');
    const buffer = Buffer.from(m[2], 'base64');
    if (buffer.length > 25e6) throw new Error('Hook clip too large (max 25 MB)');
    const clip = saveHookClip({
      name: body.name,
      tag: body.tag,
      cutSec: body.cutSec,
      bridgeLine: body.bridgeLine,
      buffer,
      ext: rawExt,
    });
    return { clip, hooks: listHookClips() };
  },

  'POST flow/hooks/delete': async (body = {}) => {
    deleteHookClip(String(body.id || ''));
    return { hooks: listHookClips() };
  },

  'POST flow/product': async (body = {}) => {
    const cfg = envConfig();
    const tg = body.review ? new TelegramClient(cfg) : null;
    if (tg && (!tg.configured || !cfg.geminiApiKey)) throw new Error('Configure Gemini and Telegram or choose local preview only.');
    const job = await localReel({productId:body.productId,style:body.style,hookClipId:body.hookClipId,review:Boolean(tg)},tg,cfg);
    return { id:job.id, status:job.status, style:job.style };
  },

  'GET flow/catalog': async (q = {}) => {
    const { source, items } = await loadCatalog();
    const shortlist = loadShortlist().items;
    const brand = (q.brand || 'winniee').toLowerCase();
    const filter = (q.filter || 'all').toLowerCase();
    const category = (q.category || '').toLowerCase();
    const search = (q.q || '').trim().toLowerCase();
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(100, Math.max(12, Number(q.limit) || 48));

    let list = items.filter((it) => brand === 'all' || it.brand === brand);
    const categories = [...new Set(list.map((it) => it.category).filter(Boolean))].sort();

    if (filter === 'shortlisted') list = list.filter((it) => Boolean(shortlist[it.id]));
    if (category) list = list.filter((it) => it.category === category);
    if (search) {
      const tokens = search.split(/\s+/).filter(Boolean);
      list = list.filter((it) => {
        const hay = `${it.name} ${it.category} ${it.colours.join(' ')} ${it.text}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      });
    }

    const total = list.length;
    const start = (page - 1) * limit;
    const slice = list.slice(start, start + limit).map((it) => {
      const p = it.photos.find((ph) => ph.kind === 'product') || it.photos[0];
      const entry = shortlist[it.id] || null;
      return {
        id: it.id,
        name: it.name,
        category: it.category,
        colours: it.colours,
        text: it.text,
        thumbUrl: p?.thumbUrl || p?.url || '',
        photoUrl: p?.url || '',
        loved: Boolean(entry),
        stage: entry?.stage || null,
      };
    });

    return {
      source,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      shortlistCount: Object.keys(shortlist).length,
      categories,
      items: slice,
    };
  },

  'POST flow/shortlist': async (body = {}) => {
    if (body.stage && body.onlyStage) {
      const entry = setStage(body.id, body.stage);
      return { id: body.id, loved: true, entry };
    }
    return toggleLove(body.id, {
      loved: typeof body.loved === 'boolean' ? body.loved : undefined,
      stage: body.stage || 'shortlisted',
      note: body.note,
    });
  },

  'POST flow/character-image': async (body = {}) => {
    const name = String(body.name || '').trim();
    const dataUrl = String(body.dataUrl || '');
    const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (!name || !m) throw new Error('Expected character name and base64 image dataUrl');
    const ext = m[1].toLowerCase() === 'jpeg' ? '.jpg' : `.${m[1].toLowerCase()}`;
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 10e6) throw new Error('Image too large (max 10 MB)');
    saveCharacterImage(name, buf, ext);
    return { characters: listCharacterAssets() };
  },

  'POST flow/create': async (body = {}) => {
    const cfg = envConfig();
    const tg = body.sendToTelegram === false ? null : new TelegramClient(cfg);
    const canon = body.canon !== false;
    const isUserScript = body.mode === 'user';
    const job = await createAndNotifyDraft({
      kind: 'adhoc',
      canon,
      topic: isUserScript ? '' : String(body.topic || '').trim(),
      userScript: isUserScript ? String(body.userScript || '').trim() : '',
      scriptMode: body.scriptMode === 'polish' ? 'polish' : 'exact',
      productId: String(body.productId || '').trim(),
      hookClipId: String(body.hookClipId || '').trim(),
      forcePromo: body.productId ? true : Boolean(body.forcePromo),
      tg,
      cfg,
    });
    return { job };
  },
};

/** Serves character portrait image bytes for GET /api/flow/character-image?slug=nisha. */
export function serveCharacterImage(url, res) {
  const slug = url.searchParams.get('slug') || '';
  const file = findCharacterImage(slug);
  if (!file || !fs.existsSync(file)) {
    res.writeHead(404).end();
    return true;
  }
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, { 'content-type': MIME[ext] || 'image/png', 'cache-control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
  return true;
}

/** Serves uploaded hook clip video bytes for GET /api/flow/hook-video?id=... */
export function serveHookVideo(url, res) {
  const id = url.searchParams.get('id') || '';
  const clip = getHookClip(id);
  if (!clip) {
    res.writeHead(404).end();
    return true;
  }
  const ext = path.extname(clip.filePath).toLowerCase();
  res.writeHead(200, { 'content-type': VIDEO_MIME[ext] || 'video/mp4', 'cache-control': 'no-cache' });
  fs.createReadStream(clip.filePath).pipe(res);
  return true;
}

function parseByteRange(value, size) {
  if (value === undefined) return [0, Math.max(0, size - 1)];
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(value).trim());
  if (!match || !(match[1] || match[2]) || size <= 0) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start <= end && start < size ? [start, end] : null;
}

/** Streams or downloads a finished reel MP4 for GET/HEAD /api/flow/reel-video?id=<jobId>[&download=1]. */
export function serveReelVideo(url, res, req = null) {
  const id = String(url.searchParams.get('id') || '').trim();
  const job = id ? getJob(id) : null;
  if (!job || !job.reelPath || !fs.existsSync(job.reelPath)) {
    res.writeHead(404).end();
    return true;
  }
  const stat = fs.statSync(job.reelPath);
  if (!stat.isFile()) {
    res.writeHead(404).end();
    return true;
  }
  const size = stat.size;
  const rangeHeader = req?.headers?.range;
  const bounds = parseByteRange(rangeHeader, size);
  const headers = {
    'content-type': 'video/mp4',
    'cache-control': 'no-cache',
    'accept-ranges': 'bytes',
  };
  if (url.searchParams.get('download') === '1') {
    const slug = String(job.script?.title || job.title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);
    const safeId = String(job.id).replace(/[^a-z0-9._-]/gi, '_');
    const safeName = slug ? `${safeId}-${slug}.mp4` : `${safeId}.mp4`;
    headers['content-disposition'] = `attachment; filename="${safeName}"`;
  }
  if (!bounds) {
    res.writeHead(416, { ...headers, 'content-range': `bytes */${size}` }).end();
    return true;
  }
  const [start, end] = bounds;
  if (rangeHeader !== undefined) {
    headers['content-range'] = `bytes ${start}-${end}/${size}`;
    headers['content-length'] = size > 0 ? end - start + 1 : 0;
    res.writeHead(206, headers);
  } else {
    headers['content-length'] = size;
    res.writeHead(200, headers);
  }
  if (req?.method === 'HEAD' || size === 0) {
    res.end();
    return true;
  }
  fs.createReadStream(job.reelPath, rangeHeader !== undefined ? { start, end } : undefined).pipe(res);
  return true;
}

/** Streams a cached Google Flow Music track for GET /api/flow/music-audio?id=<trackId>. */
export function serveMusicAudio(url, res) {
  const id = String(url.searchParams.get('id') || '').trim();
  const track = id ? getMusicTrack(id) : null;
  if (!track || !track.filePath || !fs.existsSync(track.filePath)) {
    res.writeHead(404).end();
    return true;
  }
  const ext = path.extname(track.filePath).toLowerCase();
  res.writeHead(200, { 'content-type': AUDIO_MIME[ext] || 'audio/mpeg', 'cache-control': 'no-cache' });
  fs.createReadStream(track.filePath).pipe(res);
  return true;
}
