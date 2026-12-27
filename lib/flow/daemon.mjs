import { publishHold } from './reel-quality.mjs';
// Standalone CLI and always-on daemon for Nisha & Sashi Google Flow reels.
// Runs 100% independently on your laptop or Oracle server — no Replit dependency.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { borrow, ffmpeg } from '../paths.mjs';
import * as instagram from '../instagram.mjs';
import { FLOW_OUT, PROFILE_DIR, ensureDirs, envConfig, loadCharacters } from './config.mjs';
import { loadCatalog, pickJewellery, prepareProductImage } from './catalog.mjs';
import { adaptUserScript, reviseScript } from './scriptwriter.mjs';
import { generateAndReviewScript, reviewRenderedVideo, reviewScript } from './reviewer.mjs';
import { lovedIds } from './shortlist.mjs';
import { formatStoryContext, loadStory, recordEpisodeMemory } from './story.mjs';
import { createJob, deleteJob, getJob, isDailyDue, jobOutDir, listJobs, localClock, readState, updateJob, writeState } from './store.mjs';
import { checkCdpHealth } from './browser.mjs';
import { loginInteractive, renderJobInFlow } from './driver.mjs';
import { checkFlowMusicProvider, generateFlowMusicTrack } from './music-driver.mjs';
import { analyzeHookVideo, loadScoutedReels, scoutInstagramReels } from './hook-scout.mjs';
import { publishFlowReel } from './publisher.mjs';
import { runSetupWizard } from './setup.mjs';
import { TelegramClient, handleUpdate, finalKeyboard, sendDraftForApproval } from './telegram.mjs';

import { budget } from './credits.mjs';
import { renderProduct } from './product.mjs';
import { formatRatingsSummary, recordHumanRating, summarizeRatings } from './ratings.mjs';
import { forkFacelessTake, produceFacelessReel, publishApprovedReel } from './standalone.mjs';
import { checkTtsProvider } from './tts.mjs';
import { checkVisualProvider } from './visuals.mjs';

let renderBusy = false;

// Keep headroom for temporary clips, stitching and the worker's state files.
const reserveGiB = 5;
let sendingStorageAlert = false;

function reelStorage() {
  if (process.env.CHARCHA_ORACLE !== '1') return null;
  let free;
  try {
    // FLOW_OUT resolves under the service's CHARCHA_OUT, not the install directory.
    const { bavail, bsize } = fs.statfsSync(FLOW_OUT());
    if (bavail >= 0 && bsize > 0) free = bavail * bsize / 1024 ** 3;
  } catch {
    // Don't start paid work when we cannot verify the output volume.
  }
  const blocked = !Number.isFinite(free) || free < reserveGiB;
  const reading = Number.isFinite(free) ? `${free.toFixed(2)} GiB free` : 'free space unavailable';
  const line = `Reel storage: ${reading} · ${reserveGiB} GiB required · ${blocked ? 'new renders PAUSED' : 'OK'}`;
  return { blocked, line };
}

export function requireReelStorage() {
  const storage = reelStorage();
  // Studio returns status-bearing errors to the caller without logging them.
  if (storage?.blocked) throw Object.assign(new Error(storage.line), { status: 503 });
}

function privateChat(tg) {
  return tg?.configured && /^[1-9]\d*$/.test(tg.chatId);
}

function formatBytes(bytes) {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let unit = 0;
  while (bytes >= 1024 && unit < units.length - 1) {
    bytes /= 1024;
    unit++;
  }
  return `${bytes.toFixed(unit ? 2 : 0)} ${units[unit]}`;
}

async function storageBreakdown() {
  const root = path.resolve(FLOW_OUT());
  const unavailable = 'Reel storage breakdown unavailable.';
  const jobs = [];
  let incomplete = false;

  async function sizeOf(file, jobRoot = false) {
    try {
      const stat = await fs.promises.lstat(file);
      if (!stat.isDirectory()) return !jobRoot && stat.isFile() ? stat.size : null;
      let bytes = 0;
      for (const name of await fs.promises.readdir(file)) {
        bytes += (await sizeOf(path.join(file, name))) ?? 0;
      }
      return bytes;
    } catch {
      // A render may move files while we scan. Never expose local paths in chat.
      incomplete = true;
      return null;
    }
  }

  try {
    if (!(await fs.promises.lstat(root)).isDirectory()) return unavailable;
    for (const id of await fs.promises.readdir(root)) {
      if (!/^flow-\d{8}-[a-f0-9]{6}$/.test(id)) continue;
      const bytes = await sizeOf(path.join(root, id), true);
      if (bytes !== null) jobs.push({ id, bytes });
    }
  } catch {
    return unavailable;
  }
  jobs.sort((a, b) => b.bytes - a.bytes || a.id.localeCompare(b.id));
  const largest = jobs.slice(0, 10);
  return [
    jobs.length ? `Reel storage: ${formatBytes(jobs.reduce((sum, job) => sum + job.bytes, 0))} · largest ${largest.length} of ${jobs.length}:`
      : 'No reel folders found.',
    ...largest.map(({ id, bytes }) => `${id} — ${formatBytes(bytes)}`),
    ...(incomplete ? ['Partial scan: some files or folders were unavailable.'] : []),
  ].join('\n');
}

async function checkStorageAlert(storage, state, tg) {
  if (sendingStorageAlert || state.storageAlertSent || !privateChat(tg)) return;
  sendingStorageAlert = true;
  try {
    await tg.sendMessage(`${storage.line}. Check the Oracle output volume and restore free space. Renders will be allowed automatically once space recovers.`);
    writeState({ storageAlertSent: true });
  } catch {
    console.warn('Storage alert could not be delivered or recorded; will retry.');
  } finally {
    sendingStorageAlert = false;
  }
}

export async function createAndNotifyDraft({
  kind = 'daily',
  canon = true,
  topic = '',
  forcePromo = null,
  query = '',
  productId = '',
  hookClipId = '',
  userScript = '',
  scriptMode = 'exact',
  tg,
  cfg = envConfig(),
}) {
  const state = readState();
  const bible = loadCharacters();
  const promoEvery = cfg.promoEvery || bible.promoEvery || 2;
  const shouldPromo = productId ? true : forcePromo !== null ? forcePromo : (state.dailyCount + 1) % promoEvery === 0;

  let jewellery = null;
  if (shouldPromo) {
    const { items } = await loadCatalog({ catalogUrl: cfg.catalogUrl });
    jewellery = pickJewellery(items, {
      id: productId,
      query,
      brand: 'winniee',
      recentIds: state.recentProductIds,
      shortlistIds: lovedIds(),
    });
  }

  const story = loadStory();
  let script;
  let review = null;
  let scriptSource = 'ai';

  if (userScript && userScript.trim()) {
    scriptSource = scriptMode === 'polish' ? 'user_polish' : 'user_exact';
    script = await adaptUserScript({
      rawScript: userScript,
      mode: scriptMode,
      jewellery,
      storyContext: canon ? formatStoryContext(story) : '',
      bible,
      cfg,
    });
    review = await reviewScript({ script, storyContext: canon ? formatStoryContext(story) : 'Standalone reel', bible, cfg }).catch(() => null);
  } else {
    const res = await generateAndReviewScript({
      topic,
      jewellery,
      previousTitles: state.recentTitles,
      story: canon ? story : { episodeNumber: 0, relationshipArc: 'Standalone special episode (independent of main serial timeline).', episodes: [] },
      bible,
      cfg,
    });
    script = res.script;
    review = res.review;
  }

  const job = createJob({ kind, canon, scriptSource, hookClipId: hookClipId || null, topic, script, review });
  job.sceneCap = budget().perScene;
  updateJob(job.id,{sceneCap: job.sceneCap});
  if (jewellery) {
    const imgPath = await prepareProductImage(jewellery, jobOutDir(job.id));
    updateJob(job.id, { productImagePath: imgPath });
    job.productImagePath = imgPath;
  }

  if (kind === 'daily') {
    const { date } = localClock(cfg.timezone);
    writeState({ lastDailyDate: date, dailyCount: state.dailyCount + 1 });
  }

  if (tg?.configured) {
    await sendDraftForApproval(tg, job);
  }
  return getJob(job.id);
}

export async function reviewFinal(job,tg,cfg) {
  const videoQc = await reviewRenderedVideo(job,{cfg}).catch(() => ({passed:false,score:null,issues:[],summary:'Review unavailable. Check Gemini and FFmpeg, then recheck.'}));
  const updated = updateJob(job.id,{videoQc,status:videoQc.passed ? 'final_review' : 'qc_hold',take:job.take || 1});
  if (tg?.configured) {
    await tg.sendVideo(job.reelPath, `${job.script.title} · Take ${updated.take}\n${job.script.caption}`);
    await tg.sendMessage(`${videoQc.passed?'Ready for final approval':'On hold'} · ${videoQc.score ?? '—'}/100\n${videoQc.summary}\n${videoQc.issues.join('\n')}`,
      {reply_markup:finalKeyboard(updated,cfg.autoPost)});
  }
  return updated;
}

export async function localReel(options, tg, cfg=envConfig()) {
  if (renderBusy) throw new Error('Already rendering.');
  requireReelStorage();
  renderBusy = true;
  try {
    const job = await renderProduct(options);
    return options.review ? await reviewFinal(job,tg,cfg) : updateJob(job.id,{status:'preview_only'});
  } finally { renderBusy = false; }
}

async function executeApprovedJob(jobId, tg, cfg, retryScene=null) {
  if (renderBusy) return tg.sendMessage('Busy rendering another job. Try again later.');
  const old = getJob(jobId);
  if (retryScene ? !['qc_hold','final_review'].includes(old.status) : old.status !== 'awaiting_approval') return;
  if (!old.sceneCap || old.review?.verdict !== 'pass') return tg.sendMessage('Paid render blocked: edit and review your draft first.');
  renderBusy = true;
  const job = updateJob(jobId,{status:'rendering',error:null,retryScene,take:(old.take || 0)+1});
  try {
    let musicPath = job.musicPath || null;
    if (!musicPath && (cfg.flowMusicEnabled || job.useFlowMusic)) {
      const trackRes = await generateFlowMusicTrack({
        script: job.script,
        style: 'serial',
        instrumental: cfg.flowMusicInstrumental ?? true,
        outDir: path.join(job.outDir, 'music'),
        jobId: job.id,
        reuseLibrary: cfg.flowMusicReuse,
        cfg,
      });
      musicPath = trackRes?.trackPath || null;
      if (musicPath) updateJob(jobId, { musicPath, musicTrackId: trackRes?.track?.id || null });
    }
    const render = await renderJobInFlow(job, { cfg, musicPath });
    const stitched = updateJob(jobId, { ...render, musicPath, status: 'stitched', retryScene: null });
    await reviewFinal(stitched, tg, cfg);
  } catch (err) {
    if (getJob(jobId).status === 'rendering') {
      const current = getJob(jobId);
      const remaining = current.script.scenes.filter(sc => !current.sceneFiles?.[sc.sceneNumber] || sc.sceneNumber === retryScene).length;
      updateJob(jobId,{status:'paused'});
      await tg.sendMessage(`Paused: ${err.message}. Resume only after checking Flow history. Up to ${remaining*job.sceneCap} credits.`,{reply_markup:{inline_keyboard:[[{text:'Resume missing scenes',callback_data:`resume_${job.take}:${job.id}`}]]}});
    } else await tg.sendMessage(`Review delivery interrupted for ${jobId}. Check Studio.`);
  } finally { renderBusy=false; }
}

export function buildHandlers(tg, cfg = envConfig()) {
  function renderBlock() {
    const storage = reelStorage();
    if (storage?.blocked) return privateChat(tg) ? storage.line : 'New renders paused.';
  }
  return {
    async onCallback({ callbackId, action, jobId }) {
      const job = getJob(jobId);
      if (!job) {
        await tg.answerCallback(callbackId, 'Job not found');
        return;
      }
      const [op, take] = action.split('_');
      if (['fredo', 'resume', 'fresume', 'approve'].includes(op) || /^redo\d+$/.test(op)) {
        const blocked = renderBlock();
        if (blocked) return tg.answerCallback(callbackId, blocked);
      }
      const final = ['final_review','qc_hold'].includes(job.status) && job.take === Number(take);
      const stale = () => tg.answerCallback(callbackId,'Inactive or outdated action');
      if (job.kind==='faceless' && ['ftry','fredo'].includes(op)) {
        if (!['story1','story2','music','reveal'].includes(take) || !job.renderOptions || job.status==='posted') return stale();
        if (op==='ftry') {
          await tg.answerCallback(callbackId,'Confirm retake');
          return tg.sendMessage(`Use Flow credits for ${take} on ${jobId}? A new draft will be created without publishing.`, {
            reply_markup:{inline_keyboard:[[{text:'Confirm retake',callback_data:`fredo_${take}:${jobId}`}]]},
          });
        }
        if (renderBusy) return tg.answerCallback(callbackId,'Busy rendering another reel');
        let child;
        try { child=forkFacelessTake(jobId,take); }
        catch (error) { return tg.answerCallback(callbackId,error.message); }
        renderBusy=true;
        produceFacelessReel({resumeJobId:child.id,sendToTelegram:true,autoPublish:false,cfg,tg})
          .catch(err=>tg.sendMessage(`Retake failed: ${err.message}`).catch(()=>{}))
          .finally(()=>{renderBusy=false;});
        return tg.answerCallback(callbackId,'Creating a new draft');
      }
      if (job.kind==='faceless' && job.status==='posted') return stale();
      if (op === 'resume' && job.status === 'paused' && job.take === Number(take) && !renderBusy) {
        updateJob(jobId,{status:job.retryScene ? 'qc_hold' : 'awaiting_approval'});
        executeApprovedJob(jobId,tg,cfg,job.retryScene);
        return tg.answerCallback(callbackId,'Resuming');
      }
      if (job.kind === 'faceless' && ['fapprove', 'fpublish', 'freject', 'fresume'].includes(op)) {
        if (op === 'fresume') {
          if (renderBusy) return tg.answerCallback(callbackId, 'Busy rendering another reel');
          if (job.status !== 'paused') return stale();
          await tg.answerCallback(callbackId, 'Resuming from checkpoint...');
          renderBusy = true;
          produceFacelessReel({ resumeJobId: jobId, sendToTelegram: true, cfg, tg })
            .catch((err) => tg.sendMessage(`Resume failed for ${jobId}: ${err.message}`).catch(() => {}))
            .finally(() => { renderBusy = false; });
          return;
        }
        if (op === 'freject') {
          updateJob(jobId, { status: 'rejected' });
          await tg.answerCallback(callbackId, 'Rejected');
          return tg.sendMessage(`Rejected ${jobId}. Record a 0–100 score with /rate ${jobId} <score> reject <note> to keep the 10-reel average accurate.`);
        }
        if (op === 'fapprove') {
          updateJob(jobId, { status: 'final_approved' });
          await tg.answerCallback(callbackId, 'Approved & saved');
          return tg.sendMessage(`Approved and saved locally: ${job.reelPath}\nLog your 0–100 score with /rate ${jobId} <score> approve <note>.`);
        }
        if (op === 'fpublish') {
          if (publishHold(job)) return tg.answerCallback(callbackId,publishHold(job));
          updateJob(jobId, { status: 'final_approved' });
          await tg.answerCallback(callbackId, 'Publishing approved reel...');
          try {
            const out = await publishApprovedReel(jobId, {
              explicitUserApproval: true,
              publishFn: publishFlowReel,
              cfg,
            });
            const posted = out?.instagram?.posted || out?.status === 'posted';
            return tg.sendMessage(
              posted
                ? `Posted ${out.instagram?.permalink || jobId}`
                : `Approved and saved locally: ${out?.result?.reason || 'Instagram publishing not enabled.'}`,
            );
          } catch (err) {
            return tg.sendMessage(`Publish paused for ${jobId}: ${err.message}`);
          }
        }
      }
      if (final) {
        if (op === 'reject') {
          updateJob(jobId,{status:'rejected'});
          return tg.answerCallback(callbackId,'Rejected');
        }
        if (op === 'recheck') {
          const next = updateJob(jobId,{status:'reviewing',take:job.take+1});
          await tg.answerCallback(callbackId,'Rechecking');
          return reviewFinal(next,tg,cfg);
        }
        if (/^redo\d+$/.test(op) && job.kind !== 'local') {
          const n = Number(op.slice(4));
          if (!job.sceneFiles?.[n]) return stale();
          executeApprovedJob(jobId,tg,cfg,n);
          return tg.answerCallback(callbackId,'Scene retry requested');
        }
        if (!['final','publish'].includes(op) || !job.videoQc?.passed || job.status !== 'final_review') return stale();
        updateJob(jobId,{status:'final_approved'});
        await tg.answerCallback(callbackId,'Final approved');
        await recordEpisodeMemory(job,{cfg});
        try {
          if (op === 'final') return tg.sendMessage('Approved and saved locally.');
          const pub = await publishFlowReel(job,{cfg});
          if (pub.posted) updateJob(jobId,{status:'posted',instagram:pub});
          return tg.sendMessage(pub.posted ? `Posted ${pub.permalink || jobId}` : `Approved and saved: ${pub.reason}`);
        } catch {
          updateJob(jobId,{status:'check_publish'});
          return tg.sendMessage('Check Instagram before retrying. Publish outcome unknown.');
        }
      }
      if (job.status !== 'awaiting_approval' || job.kind === 'local') return stale();
      if (action === 'approve') {
        writeState({ awaitingEditJobId: null });
        executeApprovedJob(jobId,tg,cfg);
        await tg.answerCallback(callbackId,'Checking draft and Flow limits');
      } else if (action === 'edit') {
        writeState({ awaitingEditJobId: jobId });
        await tg.answerCallback(callbackId, 'Reply with your edits');
        await tg.sendMessage(`Reply with the changes you want for ${jobId} (Hindi or English).`);
      } else if (action === 'regen') {
        await tg.answerCallback(callbackId, 'Regenerating...');
        writeState({ awaitingEditJobId: null });
        updateJob(jobId, { status: 'skipped' });
        await createAndNotifyDraft({
          kind: job.kind,
          topic: job.topic,
          canon: job.canon,
          hookClipId: job.hookClipId,
          productId: job.script.jewellery?.id,
          forcePromo: job.script.promo,
          tg,
          cfg,
        });
      } else if (action === 'skip') {
        writeState({ awaitingEditJobId: null });
        updateJob(jobId, { status: 'skipped' });
        await tg.answerCallback(callbackId, 'Skipped');
        await tg.sendMessage(`Skipped ${jobId}.`);
      }
    },

    async onAdHocReel({ idea, forcePromo, query = '', canon = true }) {
      const label = forcePromo ? 'promo reel' : canon ? 'canon serial reel' : 'standalone reel';
      await tg.sendMessage(`Writing an ad-hoc ${label} script...`);
      try {
        await createAndNotifyDraft({ kind: 'adhoc', canon, topic: idea, forcePromo, query, tg, cfg });
      } catch (err) {
        await tg.sendMessage(`Could not generate script: ${err.message}`);
      }
    },

    async onUserScript({ rawScript, mode = 'exact', canon = true }) {
      if (!rawScript) {
        await tg.sendMessage('Usage: /script <paste your Hindi script or dialogue lines>');
        return;
      }
      await tg.sendMessage('Structuring your script into Google Flow scenes (keeping your dialogue exact)...');
      try {
        await createAndNotifyDraft({ kind: 'adhoc', canon, userScript: rawScript, scriptMode: mode, forcePromo: false, tg, cfg });
      } catch (err) {
        await tg.sendMessage(`Could not adapt script: ${err.message}`);
      }
    },

    async onTriggerDaily() {
      const blocked = renderBlock();
      if (blocked) return tg.sendMessage(blocked);
      if (cfg.dailyMode === 'faceless') {
        if (renderBusy) return tg.sendMessage('Busy rendering another reel. Try again in a moment.');
        renderBusy = true;
        await tg.sendMessage('Running today’s automated faceless reel...');
        try {
          const job = await produceFacelessReel({ autoResume: true, sendToTelegram: true, cfg, tg });
          if (job.status === 'paused') {
            await tg.sendMessage(`Daily faceless reel paused: ${job.pausedReason}`);
          }
        } catch (err) {
          await tg.sendMessage(`Daily faceless reel failed: ${err.message}`);
        } finally {
          renderBusy = false;
        }
        return;
      }
      await tg.sendMessage('Generating today’s Nisha & Sashi reel script...');
      try {
        await createAndNotifyDraft({ kind: 'daily', tg, cfg });
      } catch (err) {
        await tg.sendMessage(`Daily script failed: ${err.message}`);
      }
    },

    async onPause() {
      writeState({ dailyPaused: true });
      await tg.sendMessage(`Daily ${cfg.dailyMode} automation PAUSED. Send /resume to turn it back on.`);
    },

    async onResume() {
      writeState({ dailyPaused: false });
      await tg.sendMessage(`Daily ${cfg.dailyMode} automation RESUMED (${cfg.dailyTime} ${cfg.timezone}).`);
    },

    async onFreeText(text) {
      const state = readState();
      if (!state.awaitingEditJobId) {
        await tg.sendMessage('Send /faceless [keyword], /music [prompt], /daily, /pause, /resume, or /status.');
        return;
      }
      const job = getJob(state.awaitingEditJobId);
      writeState({ awaitingEditJobId: null });
      if (!job || job.status !== 'awaiting_approval') {
        await tg.sendMessage('That draft no longer exists. Use /reel <idea> to start a new one.');
        return;
      }
      await tg.sendMessage(`Updating ${job.id} with your changes...`);
      try {
        const revised = await reviseScript({ currentScript: job.script, feedback: text, cfg });
        const review = await reviewScript({ script: revised, cfg }).catch(() => null);
        if (getJob(job.id).status !== 'awaiting_approval') return;
        const updated = updateJob(job.id, { sceneCap: budget().perScene, script: revised, review, revisions: (job.revisions || 0) + 1, status: 'awaiting_approval' });
        await sendDraftForApproval(tg, updated);
      } catch (err) {
        await tg.sendMessage(`Revision failed: ${err.message}`);
      }
    },

    async onFlowMusic({ prompt = '' } = {}) {
      const blocked = renderBlock();
      if (blocked) return tg.sendMessage(blocked);
      if (renderBusy) return tg.sendMessage('Busy rendering another job. Try again in a moment.');
      renderBusy = true;
      await tg.sendMessage('Generating audio track in Google Flow Music using your Flow account...');
      try {
        const res = await generateFlowMusicTrack({
          prompt,
          style: 'sunroom',
          instrumental: cfg.flowMusicInstrumental ?? true,
          reuseLibrary: false,
          cfg,
        });
        await tg.sendAudio(
          res.trackPath,
          `Google Flow Music [${res.track.id}]${res.durationSec ? ` (${res.durationSec.toFixed(1)}s)` : ''}\nPrompt: ${res.prompt}`,
          res.track.id,
        );
      } catch (err) {
        await tg.sendMessage(`Google Flow Music paused: ${err.message}`);
      } finally {
        renderBusy = false;
      }
    },

    async onFacelessReel({ query = '' } = {}) {
      const blocked = renderBlock();
      if (blocked) return tg.sendMessage(blocked);
      if (renderBusy) return tg.sendMessage('Busy rendering another reel. Try again in a moment.');
      renderBusy = true;
      const isFresh = /(?:^|\s)--fresh\b/i.test(query);
      const hybrid = /(?:^|\s)--(hybrid|board)\b/i.test(query);
      const storyboardOnly=/(?:^|\s)--board\b/i.test(query);
      const cleanQuery = query.replace(/(?:^|\s)--(?:hybrid|board|fresh)\b/gi, '').trim();
      await tg.sendMessage('Building a faceless Winniee shortlist reel (zero Replit dependency)...');
      try {
        const job = await produceFacelessReel({ pipeline:hybrid?"hybrid":undefined,storyboardOnly,autoResume: !isFresh&&!storyboardOnly, query: cleanQuery, sendToTelegram: true, cfg, tg });
        if (job.status === 'paused') {
          await tg.sendMessage(`Paused before render: ${job.pausedReason}`);
        }
      } catch (err) {
        await tg.sendMessage(`Faceless reel failed: ${err.message}`);
      } finally {
        renderBusy = false;
      }
    },

    async onRateReel(raw = '') {
      const parts = String(raw || '').trim().split(/\s+/);
      const [jobId, scoreStr, decision, ...noteParts] = parts;
      if (!jobId || !scoreStr || !decision) {
        return tg.sendMessage('Usage: /rate <jobId> <0-100> <approve|revise|reject> [note]');
      }
      const job = getJob(jobId);
      try {
        const { entry, summary } = recordHumanRating({
          reelId: job?.id || jobId,
          jobId: job?.id || null,
          productId: job?.script?.jewellery?.id || null,
          title: job?.script?.title || '',
          score: Number(scoreStr),
          decision,
          note: noteParts.join(' '),
          source: 'human',
        });
        if (job) {
          const nextStatus = decision === 'approve' ? 'final_approved' : decision === 'reject' ? 'rejected' : 'needs_revision';
          updateJob(job.id, { status: nextStatus, humanRating: entry });
        }
        return tg.sendMessage(`Recorded ${entry.score}/100 (${entry.decision}) for ${entry.reelId}.\n\n${formatRatingsSummary(summary)}`);
      } catch (err) {
        return tg.sendMessage(`Could not record rating: ${err.message}`);
      }
    },

    async onScores() {
      return tg.sendMessage(formatRatingsSummary(summarizeRatings()));
    },

    async onStorage() {
      if (!privateChat(tg)) return;
      await tg.sendMessage(await storageBreakdown());
    },

    async onStatus() {
      const state = readState();
      const recent = listJobs(5);
      const storage = privateChat(tg) && reelStorage();
      const lines = [
        `Daily mode: ${cfg.dailyMode} · ${cfg.dailyTime} (${cfg.timezone}) · ${state.dailyPaused ? 'PAUSED' : 'ACTIVE'}`,
        `Faceless auto-publish: ${cfg.facelessAutopublish && cfg.autoPost && instagram.canPublish() ? `ON (QC >= ${cfg.facelessMinQcScore})` : 'OFF (manual approval)'}`,
        `Google Flow Video: story=${cfg.useFlowStoryClips ? 'ON' : 'off'} · reveal=${cfg.useFlowReveal ? 'ON' : 'off'}`,
        `Google Flow Music: ${cfg.flowMusicEnabled ? (cfg.flowMusicReuse ? 'ON (reuse cache)' : 'ON (fresh track)') : 'on-demand (/music)'}`,
        ...(storage ? [storage.line] : []),
        `Rendering now: ${renderBusy ? 'yes' : 'no'}`,
        '',
        recent.length ? 'Recent reels:' : 'No reels created yet.',
        ...recent.map((j) => `- ${j.id} [${j.status}] ${j.script.title}`),
      ];
      await tg.sendMessage(lines.join('\n'));
    },

    async onHelp() {
      await tg.sendMessage([
        'Charcha Flow & Faceless Reel Bot commands:',
        '/faceless [keyword] — build an automated faceless Winniee reel now',
        '/music [prompt] — generate a Google Flow Music track using your Flow account & save to library',
        '/daily — run today’s scheduled reel now (faceless or serial based on FLOW_DAILY_MODE)',
        '/pause — pause daily scheduled automation',
        '/resume — resume daily scheduled automation',
        '/rate <jobId> <0-100> <approve|revise|reject> [note] — log your first human rating',
        '/scores — show your 10-reel first-rating average and quality status',
        '/reel <idea> — create an ad-hoc CANON Nisha & Sashi reel',
        '/standalone <idea> — create a STANDALONE reel',
        '/promo <keyword> — create a promo reel',
        '/script <your script> — use your own Hindi script verbatim',
        '/status — show recent reels and automation status',
        ...(privateChat(tg) ? ['/storage — show the largest reel folders by size'] : []),
      ].join('\n'));
    },
  };
}

export function recoverStaleJobs() {
  const stale = listJobs(100).filter((j) => j.status === 'rendering');
  for (const job of stale) {
    updateJob(job.id, {
      status: 'paused',
      pausedReason: 'Recovered after daemon restart while rendering. Verify Flow history before resuming.',
    });
  }
  return stale.length;
}

async function runCheck(cfg = envConfig()) {
  ensureDirs();
  const hasProfile = fs.existsSync(PROFILE_DIR()) && fs.readdirSync(PROFILE_DIR()).length > 0;
  const cdp = await checkCdpHealth(cfg.flowCdpUrl);
  const flowMusic = await checkFlowMusicProvider(cfg);
  let catalogInfo = 'error';
  try {
    const { source, items } = await loadCatalog({ catalogUrl: cfg.catalogUrl });
    const winniee = items.filter((i) => i.brand === 'winniee').length;
    catalogInfo = `ok (${items.length} designs, ${winniee} Winniee, source: ${source})`;
  } catch (err) {
    catalogInfo = `failed (${err.message})`;
  }
  const b = budget();
  console.log('Google Flow & Flow Music Reel Automation — Preflight Check');
  console.log(`- GEMINI_API_KEY:       ${cfg.geminiApiKey ? 'set' : 'MISSING'}`);
  console.log(`- TELEGRAM_BOT_TOKEN:   ${cfg.telegramBotToken ? 'set' : 'MISSING'}`);
  console.log(`- TELEGRAM_CHAT_ID:     ${cfg.telegramChatId ? 'set' : 'MISSING'}`);
  console.log(`- FLOW_PROJECT_URL:     ${cfg.flowProjectUrl}`);
  console.log(`- FLOW_MUSIC_URL:       ${cfg.flowMusicUrl}`);
  console.log(`- Chrome CDP mode:      ${cdp.configured ? (cdp.reachable ? `CONNECTED (${cdp.browser} @ ${cfg.flowCdpUrl})` : `UNREACHABLE (${cfg.flowCdpUrl} — run Start Chrome for Flow.cmd)`) : 'off (using persistent profile)'}`);
  console.log(`- Flow browser profile: ${hasProfile ? 'present' : 'not logged in yet (run npm run flow:login or set FLOW_CDP_URL)'}`);
  console.log(`- Flow Music provider:  ${flowMusic.ready ? 'ready' : 'setup'} — ${flowMusic.detail}`);
  console.log(`- Credit budget (local): ${b.today}/${b.daily} today · ${b.month}/${b.monthly} month · gate=${cfg.flowCreditGate}`);
  console.log(`- Playwright:           ${borrow('playwright') ? 'available' : 'MISSING (install playwright)'}`);
  console.log(`- ffmpeg:               ${ffmpeg() || 'MISSING'}`);
  console.log(`- Jewellery catalog:    ${catalogInfo}`);
  const tts = await checkTtsProvider(cfg);
  const vis = checkVisualProvider(cfg);
  const ratingSum = summarizeRatings();
  const state = readState();
  console.log(`- Daily automation:     mode=${cfg.dailyMode} · time=${cfg.dailyTime} (${cfg.timezone}) · ${state.dailyPaused ? 'PAUSED' : 'ACTIVE'}`);
  console.log(`- Faceless Flow video:  story=${cfg.useFlowStoryClips ? 'ON' : 'off'} · reveal=${cfg.useFlowReveal ? 'ON' : 'off'} · music=${cfg.flowMusicEnabled ? 'ON' : 'off'} (reuse=${cfg.flowMusicReuse ? 'yes' : 'no'})`);
  console.log(`- Faceless auto-publish: ${cfg.facelessAutopublish ? `ENABLED (requires FLOW_AUTO_POST=1 + IG creds + QC >= ${cfg.facelessMinQcScore})` : 'off (manual approval)'}`);
  console.log(`- Hindi TTS (${tts.provider}):  ${tts.ready ? 'ready' : 'not ready'} — ${tts.detail}`);
  console.log(`- Visuals (${vis.provider}):    ${vis.ready ? 'ready' : 'paused'} — ${vis.detail}`);
  console.log(`- Quality ledger:       ${ratingSum.distinctCount}/${ratingSum.windowSize} first reviews${ratingSum.mean != null ? ` (mean ${ratingSum.mean}/100, <90: ${ratingSum.below90})` : ''}`);
  console.log(`- Instagram auto-post:  ${cfg.autoPost && instagram.canPublish() ? 'ready' : 'off / incomplete (.env)'}`);
}

/**
 * Runs today's scheduled automation tick if due and not paused.
 * Supports FLOW_DAILY_MODE=faceless (full faceless reel pipeline with Flow Video + Flow Music + QC + opt-in IG autopublish)
 * as well as legacy serial/local modes.
 */
export async function runDailyAutomation({
  tg = null,
  cfg = envConfig(),
  now = new Date(),
  facelessRunner = produceFacelessReel,
  serialRunner = createAndNotifyDraft,
  localRunner = localReel,
} = {}) {
  const state = readState();
  // Check even outside the schedule, without consuming today's run or changing /pause.
  const storage = reelStorage();
  if (storage?.blocked) {
    await checkStorageAlert(storage, state, tg);
    return { ran: false, reason: 'storage' };
  }
  if (storage && state.storageAlertSent) writeState({ storageAlertSent: false });
  if (state.dailyPaused) return { ran: false, reason: 'paused' };
  if (!isDailyDue({ dailyTime: cfg.dailyTime, timezone: cfg.timezone, now })) {
    return { ran: false, reason: 'not_due' };
  }
  if (renderBusy) return { ran: false, reason: 'busy' };

  const today = localClock(cfg.timezone, now).date;
  if (cfg.dailyMode === 'faceless') {
    renderBusy = true;
    writeState({ lastDailyDate: today, dailyCount: (state.dailyCount || 0) + 1 });
    try {
      const job = await facelessRunner({ autoResume: true, sendToTelegram: Boolean(tg?.configured), cfg, tg });
      return { ran: true, mode: 'faceless', job };
    } finally {
      renderBusy = false;
    }
  }

  if (process.env.FLOW_DAILY_LOCAL === '1' || budget().remaining < budget().perScene) {
    writeState({ lastDailyDate: today });
    try {
      const job = await localRunner({ review: true }, tg, cfg);
      return { ran: true, mode: 'local', job };
    } catch (err) {
      if (tg?.configured) await tg.sendMessage(`Daily product preview paused: ${err.message}`).catch(() => {});
      return { ran: true, mode: 'local', error: err.message };
    }
  }

  const job = await serialRunner({ kind: 'daily', tg, cfg });
  return { ran: true, mode: 'serial', job };
}

async function runDaemon(cfg = envConfig()) {
  ensureDirs();
  const recovered = recoverStaleJobs();
  if (recovered > 0) {
    console.log(`Recovered ${recovered} stale rendering job(s) to paused state.`);
  }
  const tg = new TelegramClient(cfg);
  if (!tg.configured) {
    throw new Error('Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env before starting the Flow daemon.');
  }
  if (cfg.takeOverTelegram) {
    await tg.deleteWebhook({ dropPendingUpdates: false }).then(
      () => console.log('Cleared existing Telegram webhook (FLOW_TAKE_OVER_TELEGRAM=1).'),
      (err) => console.warn('Could not clear Telegram webhook:', err.message),
    );
  }
  const handlers = buildHandlers(tg, cfg);
  console.log(`Flow reel daemon started (mode=${cfg.dailyMode}). Daily run at ${cfg.dailyTime} (${cfg.timezone}). Polling Telegram...`);

  const checkDaily = async () => {
    try {
      const res = await runDailyAutomation({ tg, cfg });
      if (res.ran) {
        console.log(`Daily ${res.mode} run finished (${res.job?.id || res.error || 'ok'}).`);
      }
    } catch (err) {
      console.error('Daily check error:', err.message);
      await tg.sendMessage(`Daily ${cfg.dailyMode} run failed: ${err.message}`).catch(() => {});
    }
  };

  setInterval(checkDaily, 60000).unref?.();
  await checkDaily();

  while (true) {
    try {
      const { telegramOffset } = readState();
      const updates = await tg.getUpdates(telegramOffset, 25);
      for (const u of updates) {
        writeState({ telegramOffset: u.update_id + 1 });
        await handleUpdate(u, handlers, cfg.telegramChatId);
      }
    } catch (err) {
      if (/409|conflict|webhook/i.test(err.message)) {
        console.error('Telegram poll 409 conflict: another bot instance or Modal webhook is active on this TELEGRAM_BOT_TOKEN. Use a separate bot token for Modal vs local daemon, or delete the webhook.');
        if (process.env.CHARCHA_ORACLE === "1") process.exit(78);
      } else {
        console.error('Telegram poll error:', err.message);
      }
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

async function main() {
  const cmd = process.argv[2] || 'daemon';
  const cfg = envConfig();
  if (cmd === 'setup') return runSetupWizard({ runCheck });
  if (cmd === 'login') return loginInteractive(cfg);
  if (cmd === 'check') return runCheck(cfg);
  if (['music', 'faceless', 'resume', 'daily'].includes(cmd)) {
    ensureDirs();
    requireReelStorage();
  }
  if (cmd === 'music') {
    const prompt = process.argv.slice(3).join(' ').trim();
    const res = await generateFlowMusicTrack({
      prompt,
      style: 'sunroom',
      instrumental: cfg.flowMusicInstrumental ?? true,
      reuseLibrary: false,
      onProgress: console.log,
      cfg,
    });
    console.log(`Saved Google Flow Music track: ${res.track.id} -> ${res.trackPath}`);
    return;
  }
  if (cmd === 'faceless') {
    const rawArgs = process.argv.slice(3);
    const isFresh = rawArgs.includes('--fresh');
    const retryBoard=rawArgs.includes('--retry-board');
    const storyboardOnly=retryBoard||rawArgs.includes('--board');
    const query = rawArgs.filter((a) => !['--fresh','--hybrid','--board','--retry-board'].includes(a)&&!a.startsWith('--format=')).join(' ').trim();
    const tg = new TelegramClient(cfg);
    const job = await produceFacelessReel({
      pipeline:storyboardOnly||rawArgs.includes('--hybrid')?'hybrid':undefined,
      format:rawArgs.find(a=>a.startsWith('--format='))?.split('=')[1]||'auto',
      retryBoard,storyboardOnly,autoResume:!isFresh&&!storyboardOnly,
      query,
      onProgress: console.log,
      sendToTelegram: tg.configured,
      cfg,
      tg: tg.configured ? tg : null,
    });
    if(job.error && job.status!=='paused')console.error(job.error);
    console.log(`Faceless job ${job.id} [${job.status}]${job.reelPath ? ` -> ${job.reelPath}` : ''}${job.pausedReason ? ` (${job.pausedReason})` : ''}`);
    return;
  }
  if (cmd === 'resume') {
    const jobId = (process.argv[3] || '').trim() || 'latest';
    const tg = new TelegramClient(cfg);
    const job = await produceFacelessReel({
      resumeJobId: jobId,
      onProgress: console.log,
      sendToTelegram: tg.configured,
      cfg,
      tg: tg.configured ? tg : null,
    });
    console.log(`Resumed job ${job.id} [${job.status}]${job.reelPath ? ` -> ${job.reelPath}` : ''}${job.pausedReason ? ` (${job.pausedReason})` : ''}`);
    return;
  }
  if (cmd === 'daily') {
    const tg = new TelegramClient(cfg);
    if (cfg.dailyMode === 'faceless') {
      const job = await produceFacelessReel({ autoResume: true, onProgress: console.log, sendToTelegram: tg.configured, cfg, tg: tg.configured ? tg : null });
      console.log(`Daily faceless job ${job.id} [${job.status}]${job.reelPath ? ` -> ${job.reelPath}` : ''}`);
      return;
    }
    const job = await createAndNotifyDraft({ kind: 'daily', tg, cfg });
    console.log(`Created draft ${job.id}: ${job.script.title}`);
    return;
  }
  if (cmd === 'scout') {
    const tagIdx = process.argv.indexOf('--tag');
    const limIdx = process.argv.indexOf('--limit');
    const tag = tagIdx > -1 ? process.argv[tagIdx + 1] || '' : '';
    const limit = limIdx > -1 ? Number(process.argv[limIdx + 1]) || 50 : 50;
    await scoutInstagramReels({ tag, limit, cfg });
    return;
  }
  if (cmd === 'watch') {
    const target = process.argv[3] || '';
    if (!target || target === '--unscored') {
      const pending = loadScoutedReels().filter((r) => !r.aiScore).slice(0, 10);
      if (!pending.length) { console.log('No unscored scouted reels. Pass a URL: npm run flow:watch -- <url>'); return; }
      for (const r of pending) {
        try {
          const out = await analyzeHookVideo({ url: r.url, caption: r.hook, account: r.account, views: r.views, cfg, onProgress: console.log });
          console.log(`[${out.aiScore}/100 | ${out.tag}] ${out.url} -> ${out.winnieeHatkeIdea}`);
        } catch (err) {
          console.error(`Skipped ${r.url}: ${err.message}`);
        }
      }
      return;
    }
    const isUrl = /^https?:\/\//i.test(target);
    const out = await analyzeHookVideo({ url: isUrl ? target : '', videoPath: isUrl ? '' : target, cfg, onProgress: console.log });
    console.log(JSON.stringify(out, null, 2));
    return;
  }
  if (cmd === 'delete') {
    const ids = process.argv.slice(3).map((s) => s.trim()).filter(Boolean);
    if (!ids.length) {
      console.error('Usage: npm run flow:delete -- <jobId> [jobId...]');
      process.exit(1);
    }
    for (const id of ids) {
      deleteJob(id);
      console.log(`Deleted ${id}`);
    }
    return;
  }
  if (cmd === 'daemon') return runDaemon(cfg);
  console.error(`Unknown command: ${cmd}. Use daemon | setup | login | faceless | resume | delete | music | daily | check | scout | watch`);
  process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
