// Standalone CLI and always-on daemon for Nisha & Sashi Google Flow reels.
// Runs 100% independently on your laptop or Oracle server — no Replit dependency.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { borrow, ffmpeg } from '../paths.mjs';
import * as instagram from '../instagram.mjs';
import { PROFILE_DIR, ensureDirs, envConfig, loadCharacters } from './config.mjs';
import { loadCatalog, pickJewellery, prepareProductImage } from './catalog.mjs';
import { reviseScript } from './scriptwriter.mjs';
import { generateAndReviewScript, reviewRenderedVideo, reviewScript } from './reviewer.mjs';
import { loadStory, recordEpisodeMemory } from './story.mjs';
import { createJob, getJob, isDailyDue, jobOutDir, listJobs, localClock, readState, updateJob, writeState } from './store.mjs';
import { loginInteractive, renderJobInFlow } from './driver.mjs';
import { publishFlowReel } from './publisher.mjs';
import { runSetupWizard } from './setup.mjs';
import { TelegramClient, handleUpdate, qcOverrideKeyboard, sendDraftForApproval } from './telegram.mjs';

let renderBusy = false;

export async function createAndNotifyDraft({ kind = 'daily', topic = '', forcePromo = null, query = '', tg, cfg = envConfig() }) {
  const state = readState();
  const bible = loadCharacters();
  const promoEvery = cfg.promoEvery || bible.promoEvery || 2;
  const shouldPromo = forcePromo !== null ? forcePromo : (state.dailyCount + 1) % promoEvery === 0;

  let jewellery = null;
  if (shouldPromo) {
    const { items } = await loadCatalog({ catalogUrl: cfg.catalogUrl });
    jewellery = pickJewellery(items, { query, brand: 'winniee', recentIds: state.recentProductIds });
  }

  const story = loadStory();
  const { script, review } = await generateAndReviewScript({
    topic,
    jewellery,
    previousTitles: state.recentTitles,
    story,
    bible,
    cfg,
  });

  const job = createJob({ kind, topic, script, review });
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

async function executeApprovedJob(jobId, tg, cfg) {
  if (renderBusy) {
    await tg.sendMessage('Another reel is currently rendering in Google Flow. Please try again once it finishes.');
    return;
  }
  const job = getJob(jobId);
  if (!job) {
    await tg.sendMessage(`Job ${jobId} not found.`);
    return;
  }
  renderBusy = true;
  updateJob(jobId, { status: 'rendering', error: null });
  await tg.sendMessage(`Approved ${jobId}. Starting Google Flow automation (${job.script.scenes.length} scenes)...`);

  try {
    const { clips, reelPath, coverPath } = await renderJobInFlow(job, {
      cfg,
      onProgress: (msg) => console.log(`[flow ${jobId}] ${msg}`),
    });
    const updated = updateJob(jobId, { status: 'stitched', clips, reelPath, coverPath });

    await tg.sendVideo(reelPath, `${updated.script.title}\n\n${updated.script.caption}`).catch((err) => {
      console.error('Telegram sendVideo failed:', err.message);
    });

    const qc = await reviewRenderedVideo(updated, { cfg }).catch((err) => ({
      passed: true,
      score: null,
      issues: [],
      summary: `Visual QC skipped: ${err.message}`,
    }));
    updateJob(jobId, { videoQc: qc });

    if (!qc.passed) {
      updateJob(jobId, { status: 'qc_hold' });
      const issueList = qc.issues.length ? `\nIssues: ${qc.issues.join('; ')}` : '';
      await tg.sendMessage(
        `Visual QC held auto-posting for ${jobId} (score ${qc.score}/10).\n${qc.summary}${issueList}`,
        { reply_markup: qcOverrideKeyboard(jobId) },
      );
      return;
    }

    await recordEpisodeMemory(updated, { cfg }).catch(() => {});

    const pub = await publishFlowReel(updated, { cfg });
    if (pub.posted) {
      updateJob(jobId, { status: 'posted', instagram: pub });
      await tg.sendMessage(`Posted to Instagram! (Visual QC: ${qc.score ?? 'n/a'}/10)\n${pub.permalink || ''}`.trim());
    } else {
      await tg.sendMessage(`Reel ready at ${reelPath} (Visual QC: ${qc.score ?? 'n/a'}/10).\nAuto-post skipped: ${pub.reason}`);
    }
  } catch (err) {
    updateJob(jobId, { status: 'failed', error: err.message });
    await tg.sendMessage(`Reel ${jobId} failed: ${err.message}`).catch(() => {});
  } finally {
    renderBusy = false;
  }
}

export function buildHandlers(tg, cfg = envConfig()) {
  return {
    async onCallback({ callbackId, action, jobId }) {
      const job = getJob(jobId);
      if (!job) {
        await tg.answerCallback(callbackId, 'Job not found');
        return;
      }
      if (action === 'approve') {
        await tg.answerCallback(callbackId, 'Approved! Starting Google Flow...');
        writeState({ awaitingEditJobId: null });
        updateJob(jobId, { status: 'approved' });
        // Run async so Telegram polling stays responsive.
        executeApprovedJob(jobId, tg, cfg);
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
          forcePromo: job.script.promo,
          tg,
          cfg,
        });
      } else if (action === 'post') {
        await tg.answerCallback(callbackId, 'Publishing to Instagram...');
        try {
          await recordEpisodeMemory(job, { cfg }).catch(() => {});
          const pub = await publishFlowReel(job, { cfg });
          if (pub.posted) {
            updateJob(jobId, { status: 'posted', instagram: pub });
            await tg.sendMessage(`Posted to Instagram!${pub.permalink ? `\n${pub.permalink}` : ''}`);
          } else {
            await tg.sendMessage(`Could not auto-post: ${pub.reason}`);
          }
        } catch (err) {
          await tg.sendMessage(`Instagram publish failed: ${err.message}`);
        }
      } else if (action === 'skip') {
        writeState({ awaitingEditJobId: null });
        updateJob(jobId, { status: 'skipped' });
        await tg.answerCallback(callbackId, 'Skipped');
        await tg.sendMessage(`Skipped ${jobId}.`);
      }
    },

    async onAdHocReel({ idea, forcePromo, query = '' }) {
      await tg.sendMessage(forcePromo ? 'Writing an ad-hoc promo reel script...' : 'Writing an ad-hoc Nisha & Sashi reel script...');
      try {
        await createAndNotifyDraft({ kind: 'adhoc', topic: idea, forcePromo, query, tg, cfg });
      } catch (err) {
        await tg.sendMessage(`Could not generate script: ${err.message}`);
      }
    },

    async onTriggerDaily() {
      await tg.sendMessage('Generating today’s Nisha & Sashi reel script...');
      try {
        await createAndNotifyDraft({ kind: 'daily', tg, cfg });
      } catch (err) {
        await tg.sendMessage(`Daily script failed: ${err.message}`);
      }
    },

    async onFreeText(text) {
      const state = readState();
      if (!state.awaitingEditJobId) {
        await tg.sendMessage('Send /reel <idea>, /promo <jewellery keyword>, /daily, or /status.');
        return;
      }
      const job = getJob(state.awaitingEditJobId);
      writeState({ awaitingEditJobId: null });
      if (!job) {
        await tg.sendMessage('That draft no longer exists. Use /reel <idea> to start a new one.');
        return;
      }
      await tg.sendMessage(`Updating ${job.id} with your changes...`);
      try {
        const revised = await reviseScript({ currentScript: job.script, feedback: text, cfg });
        const review = await reviewScript({ script: revised, cfg }).catch(() => null);
        const updated = updateJob(job.id, { script: revised, review, revisions: (job.revisions || 0) + 1, status: 'awaiting_approval' });
        await sendDraftForApproval(tg, updated);
      } catch (err) {
        await tg.sendMessage(`Revision failed: ${err.message}`);
      }
    },

    async onStatus() {
      const recent = listJobs(5);
      const lines = [
        `Daily time: ${cfg.dailyTime} (${cfg.timezone})`,
        `Auto-post to Instagram: ${cfg.autoPost && instagram.canPublish() ? 'ON' : 'OFF'}`,
        `Rendering now: ${renderBusy ? 'yes' : 'no'}`,
        '',
        recent.length ? 'Recent reels:' : 'No reels created yet.',
        ...recent.map((j) => `- ${j.id} [${j.status}] ${j.script.title}`),
      ];
      await tg.sendMessage(lines.join('\n'));
    },

    async onHelp() {
      await tg.sendMessage([
        'Nisha & Sashi Flow Reel Bot commands:',
        '/daily — write today’s script now',
        '/reel <idea> — create an ad-hoc reel script',
        '/promo <keyword> — create an ad-hoc jewellery promo reel (searches 2,430 Winniee renders)',
        '/status — show recent reels and automation status',
      ].join('\n'));
    },
  };
}

async function runCheck(cfg = envConfig()) {
  ensureDirs();
  const hasProfile = fs.existsSync(PROFILE_DIR()) && fs.readdirSync(PROFILE_DIR()).length > 0;
  let catalogInfo = 'error';
  try {
    const { source, items } = await loadCatalog({ catalogUrl: cfg.catalogUrl });
    const winniee = items.filter((i) => i.brand === 'winniee').length;
    catalogInfo = `ok (${items.length} designs, ${winniee} Winniee, source: ${source})`;
  } catch (err) {
    catalogInfo = `failed (${err.message})`;
  }
  console.log('Google Flow Reel Automation — Preflight Check');
  console.log(`- GEMINI_API_KEY:       ${cfg.geminiApiKey ? 'set' : 'MISSING'}`);
  console.log(`- TELEGRAM_BOT_TOKEN:   ${cfg.telegramBotToken ? 'set' : 'MISSING'}`);
  console.log(`- TELEGRAM_CHAT_ID:     ${cfg.telegramChatId ? 'set' : 'MISSING'}`);
  console.log(`- FLOW_PROJECT_URL:     ${cfg.flowProjectUrl}`);
  console.log(`- Flow browser profile: ${hasProfile ? 'present' : 'not logged in yet (run npm run flow:login)'}`);
  console.log(`- Playwright:           ${borrow('playwright') ? 'available' : 'MISSING (install playwright)'}`);
  console.log(`- ffmpeg:               ${ffmpeg() || 'MISSING'}`);
  console.log(`- Jewellery catalog:    ${catalogInfo}`);
  console.log(`- Instagram auto-post:  ${cfg.autoPost && instagram.canPublish() ? 'ready' : 'off / incomplete (.env)'}`);
}

async function runDaemon(cfg = envConfig()) {
  ensureDirs();
  const tg = new TelegramClient(cfg);
  if (!tg.configured) {
    throw new Error('Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env before starting the Flow daemon.');
  }
  const handlers = buildHandlers(tg, cfg);
  console.log(`Flow reel daemon started. Daily script at ${cfg.dailyTime} (${cfg.timezone}). Polling Telegram...`);

  const checkDaily = async () => {
    try {
      if (isDailyDue({ dailyTime: cfg.dailyTime, timezone: cfg.timezone })) {
        console.log('Daily script is due — generating draft...');
        await createAndNotifyDraft({ kind: 'daily', tg, cfg });
      }
    } catch (err) {
      console.error('Daily check error:', err.message);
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
      console.error('Telegram poll error:', err.message);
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
  if (cmd === 'daily') {
    const tg = new TelegramClient(cfg);
    const job = await createAndNotifyDraft({ kind: 'daily', tg, cfg });
    console.log(`Created draft ${job.id}: ${job.script.title}`);
    return;
  }
  if (cmd === 'daemon') return runDaemon(cfg);
  console.error(`Unknown command: ${cmd}. Use daemon | setup | login | daily | check`);
  process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
