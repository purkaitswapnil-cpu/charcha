import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { recordHumanRating, summarizeRatings } from '../lib/flow/ratings.mjs';
import {
  buildOfflineFacelessScript,
  checkStandaloneScriptRules,
  produceFacelessReel,
  publishApprovedReel,
  runTechnicalQc,
} from '../lib/flow/standalone.mjs';
import { checkTtsProvider } from '../lib/flow/tts.mjs';
import { checkVisualProvider } from '../lib/flow/visuals.mjs';
import { FLOW_API, serveReelVideo } from '../lib/flow/studio-api.mjs';
import { handleUpdate } from '../lib/flow/telegram.mjs';
import { buildHandlers } from '../lib/flow/daemon.mjs';
import { toggleLove } from '../lib/flow/shortlist.mjs';
import { getJob } from '../lib/flow/store.mjs';
import { ffmpeg } from '../lib/paths.mjs';

function withTempFlowEnv(fn) {
  const prevData = process.env.FLOW_DATA_DIR;
  const prevOut = process.env.FLOW_OUT_DIR;
  const prevPaid = process.env.FLOW_ALLOW_PAID_API;
  const prevTts = process.env.FLOW_TTS_PROVIDER;
  const prevVis = process.env.FLOW_VISUAL_PROVIDER;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-faceless-'));
  process.env.FLOW_DATA_DIR = path.join(root, 'data');
  process.env.FLOW_OUT_DIR = path.join(root, 'out');
  delete process.env.FLOW_ALLOW_PAID_API;
  delete process.env.FLOW_TTS_PROVIDER;
  delete process.env.FLOW_VISUAL_PROVIDER;
  return Promise.resolve()
    .then(() => fn(root))
    .finally(() => {
      if (prevData === undefined) delete process.env.FLOW_DATA_DIR; else process.env.FLOW_DATA_DIR = prevData;
      if (prevOut === undefined) delete process.env.FLOW_OUT_DIR; else process.env.FLOW_OUT_DIR = prevOut;
      if (prevPaid === undefined) delete process.env.FLOW_ALLOW_PAID_API; else process.env.FLOW_ALLOW_PAID_API = prevPaid;
      if (prevTts === undefined) delete process.env.FLOW_TTS_PROVIDER; else process.env.FLOW_TTS_PROVIDER = prevTts;
      if (prevVis === undefined) delete process.env.FLOW_VISUAL_PROVIDER; else process.env.FLOW_VISUAL_PROVIDER = prevVis;
      fs.rmSync(root, { recursive: true, force: true });
    });
}

function makeFixtureImage(filePath, color = '0x8b5a2b') {
  const bin = ffmpeg();
  execFileSync(bin, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=720x720`, '-frames:v', '1', filePath]);
  return filePath;
}

test('human ratings ledger blocks AI scores, counts first ratings only, and pauses at 10 distinct reels', async () => {
  await withTempFlowEnv(async () => {
    assert.throws(
      () => recordHumanRating({ reelId: 'r1', score: 95, decision: 'approve', source: 'ai' }),
      /Only human ratings/i,
    );

    // Record 10 distinct reels: 8 at >=90, 2 below 90 (including a reject), plus a revision of r1 that must NOT overwrite r1's first score.
    const firstScores = [82, 91, 92, 94, 88, 95, 90, 93, 91, 94];
    for (let i = 0; i < firstScores.length; i++) {
      const decision = firstScores[i] < 85 ? 'reject' : 'approve';
      recordHumanRating({ reelId: `reel-${i + 1}`, score: firstScores[i], decision, note: `first ${i + 1}` });
    }
    // Revise reel-1 to 99 — must be logged, but first rating (82) must still govern the window mean.
    const { entry } = recordHumanRating({ reelId: 'reel-1', score: 99, decision: 'approve', note: 'revised take' });
    assert.equal(entry.isFirstRating, false);

    const summary = summarizeRatings();
    assert.equal(summary.distinctCount, 10);
    assert.equal(summary.totalRatings, 11);
    assert.equal(summary.mean, 91);
    assert.equal(summary.below90, 2);
    assert.equal(summary.status, 'on_target');
    assert.equal(summary.pauseForDecision, true);
  });
});

test('standalone script rules reject Nisha/Sashi characters, manufacturing polls, and premature product reveals', () => {
  const piece = { id: 'p1', name: 'Haldi Bloom', category: 'Earrings', colours: ['yellow'], text: 'Marigold in resin' };
  const valid = buildOfflineFacelessScript(piece, 'haldi');
  assert.deepEqual(checkStandaloneScriptRules(valid), []);

  const badSerial = structuredClone(valid);
  badSerial.beats[0].lineHindi = 'निशा ने शशि को फूल दिये।';
  assert.ok(checkStandaloneScriptRules(badSerial).some((m) => /Nisha or Sashi/i.test(m)));

  const badPoll = structuredClone(valid);
  badPoll.beats[3].captionBottom = 'Should we make this?';
  assert.ok(checkStandaloneScriptRules(badPoll).some((m) => /finished Winniee products/i.test(m)));

  const badReveal = structuredClone(valid);
  badReveal.beats[0].visualKind = 'product';
  assert.ok(checkStandaloneScriptRules(badReveal).some((m) => /beat 1/i.test(m)));
});

test('provider readiness checks report free Hindi TTS and Nano Banana gating cleanly', async () => {
  await withTempFlowEnv(async () => {
    process.env.FLOW_TTS_PROVIDER = 'auto';
    const autoTts = await checkTtsProvider({ geminiApiKey: '' });
    assert.match(autoTts.provider, /^auto→/);
    process.env.FLOW_TTS_PROVIDER = 'piper';
    const piper = await checkTtsProvider({ geminiApiKey: '' });
    assert.equal(piper.provider, 'piper');
    assert.equal(piper.commercialReady, true);

    process.env.FLOW_VISUAL_PROVIDER = 'nano_banana';
    const nb = checkVisualProvider({ geminiApiKey: 'test-key' });
    assert.equal(nb.ready, false);
    assert.match(nb.detail, /FLOW_ALLOW_PAID_API=1/);

    process.env.FLOW_ALLOW_PAID_API = '1';
    process.env.FLOW_API_SPEND_CAP_USD = '0.02';
    const capped = checkVisualProvider({ geminiApiKey: 'test-key' });
    assert.equal(capped.ready, false);
    assert.match(capped.detail, /spend cap reached/i);
    delete process.env.FLOW_API_SPEND_CAP_USD;
  });
});

test('shortlist faceless pipeline renders a 720x1280 MP4 offline without Replit and passes technical QC', async (t) => {
  const old=process.env.FLOW_MODAL_ENABLED;
  process.env.FLOW_MODAL_ENABLED='1';
  t.after(()=>{if(old===undefined) delete process.env.FLOW_MODAL_ENABLED;else process.env.FLOW_MODAL_ENABLED=old;});
  await withTempFlowEnv(async (root) => {
    const prodImg = makeFixtureImage(path.join(root, 'prod.png'), '0xd4a017');
    const styledImg = makeFixtureImage(path.join(root, 'styled.png'), '0x3b6e4c');
    const catalog = [
      {
        id: 'winniee-haldi-01',
        brand: 'winniee',
        name: 'Haldi Bloom Earrings',
        category: 'Earrings',
        colours: ['yellow', 'white'],
        text: 'Pressed marigold and white daisy in clear resin',
        photos: [
          { kind: 'product', src: prodImg, url: '' },
          { kind: 'styled', src: styledImg, url: '' },
        ],
      },
    ];
    toggleLove('winniee-haldi-01', { loved: true });

    const sentVideos = [];
    const sentMessages = [];
    const fakeTg = {
      configured: true,
      async sendVideo(filePath, caption) { sentVideos.push({ filePath, caption }); },
      async sendMessage(text, extra) { sentMessages.push({ text, extra }); },
    };

    const recorded = path.join(root,'fixture.wav');
    execFileSync(ffmpeg(),['-v','error','-f','lavfi','-i','sine=duration=4',recorded]);
    const job = await produceFacelessReel({
      useGeminiScript: false,
      audioOverrides: [recorded,recorded,recorded,recorded],
      autoPublish: true, runVideoQc: false,
      videoQcFn: async()=>({passed:true,score:95,issues:[],summary:'Fixture'}),
      publishFn: async()=>({posted:true}),
      visualProvider: 'local',
      sendToTelegram: true,
      catalogOverride: catalog,
      tg: fakeTg,
    });

    assert.equal(job.status, 'awaiting_human_review');
    assert.equal(job.reviewRequired,true);
    assert.equal(job.videoQc.score,95);
    assert.ok(fs.existsSync(job.reelPath));
    assert.ok(fs.existsSync(job.coverPath));
    assert.equal(job.technicalQc.passed, true);
    assert.ok(job.technicalQc.duration >= 20 && job.technicalQc.duration <= 30);
    assert.equal(sentVideos.length, 1);
    assert.equal(sentMessages.length, 1);

    const qcAgain = await runTechnicalQc(job.reelPath);
    assert.equal(qcAgain.passed, true);

    // Verify MP4 download handler sets attachment header and streams video bytes.
    const headersOut = {};
    let statusCode = 0;
    const chunks = [];
    await new Promise((resolve) => {
      const fakeRes = {
        writeHead(code, headers) { statusCode = code; Object.assign(headersOut, headers || {}); },
        end() { resolve(); },
        on() {},
        once() {},
        emit() {},
        write(buf) { chunks.push(buf); return true; },
      };
      // Use a real PassThrough to verify piping.
      import('node:stream').then(({ PassThrough }) => {
        const pt = new PassThrough();
        pt.writeHead = (code, headers) => { statusCode = code; Object.assign(headersOut, headers || {}); };
        pt.on('data', (c) => chunks.push(c));
        pt.on('end', resolve);
        serveReelVideo(new URL(`http://localhost:4848/api/flow/reel-video?id=${job.id}&download=1`), pt);
      });
    });
    assert.equal(statusCode, 200);
    assert.equal(headersOut['content-type'], 'video/mp4');
    assert.equal(headersOut['accept-ranges'], 'bytes');
    assert.match(headersOut['content-disposition'], /attachment; filename="flow-/);
    const fullBytes = Buffer.concat(chunks);
    assert.ok(fullBytes.length > 10000);
    assert.equal(headersOut['content-length'], fullBytes.length);

    // Verify byte-range (206) and HEAD support for native browser <video> seeking & download controls.
    const rangeHeaders = {};
    let rangeStatus = 0;
    const rangeChunks = [];
    await new Promise((resolve) => {
      import('node:stream').then(({ PassThrough }) => {
        const pt = new PassThrough();
        pt.writeHead = (code, headers) => { rangeStatus = code; Object.assign(rangeHeaders, headers || {}); };
        pt.on('data', (c) => rangeChunks.push(c));
        pt.on('end', resolve);
        serveReelVideo(new URL(`http://localhost:4848/api/flow/reel-video?id=${job.id}`), pt, {
          method: 'GET',
          headers: { range: 'bytes=0-15' },
        });
      });
    });
    assert.equal(rangeStatus, 206);
    assert.equal(rangeHeaders['content-range'], `bytes 0-15/${fullBytes.length}`);
    assert.equal(rangeHeaders['content-length'], 16);
    assert.deepEqual(Buffer.concat(rangeChunks), fullBytes.subarray(0, 16));

    let headStatus = 0;
    const headHeaders = {};
    let headEnded = false;
    serveReelVideo(
      new URL(`http://localhost:4848/api/flow/reel-video?id=${job.id}&download=1`),
      {
        writeHead(code, headers) { headStatus = code; Object.assign(headHeaders, headers || {}); return this; },
        end() { headEnded = true; },
      },
      { method: 'HEAD', headers: {} },
    );
    assert.equal(headStatus, 200);
    assert.equal(headEnded, true);
    assert.equal(headHeaders['content-length'], fullBytes.length);
    assert.match(headHeaders['content-disposition'], /attachment; filename="flow-/);

    // Verify Instagram publishing is strictly blocked before human approval AND without explicit confirmation.
    let publishCalls = 0;
    const fakePublish = async () => { publishCalls++; return { posted: true, permalink: 'https://instagram.com/reel/test' }; };
    await assert.rejects(
      () => publishApprovedReel(job.id, { explicitUserApproval: false, publishFn: fakePublish }),
      /explicit user approval/i,
    );
    await assert.rejects(
      () => publishApprovedReel(job.id, { explicitUserApproval: true, publishFn: fakePublish }),
      /approve this finished reel first/i,
    );
    assert.equal(publishCalls, 0);

    // Record human approval via Studio API, then verify explicit publish succeeds.
    const rated = await FLOW_API['POST flow/rate']({ jobId: job.id, score: 92, decision: 'approve', note: 'Clean reveal' });
    assert.equal(rated.ratings.distinctCount, 1);
    assert.equal(rated.ratings.mean, 92);
    assert.equal(getJob(job.id).status, 'final_approved');

    const published = await publishApprovedReel(job.id, { explicitUserApproval: true, publishFn: fakePublish });
    assert.equal(publishCalls, 1);
    assert.equal(published.status, 'posted');

    // Verify POST flow/delete removes both job JSON and output media directory, and blocks invalid/missing IDs.
    await assert.rejects(() => FLOW_API['POST flow/delete']({ id: '../escape' }), /invalid job id/i);
    const jobOut = job.outDir;
    assert.ok(fs.existsSync(jobOut));
    const delRes = await FLOW_API['POST flow/delete']({ id: job.id });
    assert.equal(delRes.deleted, true);
    assert.equal(getJob(job.id), null);
    assert.equal(fs.existsSync(jobOut), false);
    await assert.rejects(() => FLOW_API['POST flow/delete']({ id: job.id }), /job not found/i);
  });
});

test('unattended Google provider failure pauses cleanly and sends a Telegram notification without paid fallback', async () => {
  await withTempFlowEnv(async (root) => {
    const prodImg = makeFixtureImage(path.join(root, 'prod.png'), '0x4a2c6b');
    const catalog = [
      {
        id: 'winniee-aster-01',
        brand: 'winniee',
        name: 'Purple Aster',
        category: 'Earrings',
        colours: ['purple'],
        text: 'Purple aster in resin',
        photos: [{ kind: 'product', src: prodImg, url: '' }],
      },
    ];
    toggleLove('winniee-aster-01', { loved: true });

    const notices = [];
    const fakeTg = {
      configured: true,
      async sendMessage(text) { notices.push(text); },
    };

    const job = await produceFacelessReel({
      useGeminiScript: false,
      ttsProvider: 'local_tone',
      visualProvider: 'nano_banana',
      sendToTelegram: true,
      catalogOverride: catalog,
      cfg: { geminiApiKey: 'demo-key', geminiBaseUrl: 'https://example.invalid', catalogUrl: '' },
      tg: fakeTg,
    });

    assert.equal(job.status, 'paused');
    assert.equal(job.pausedProvider, 'nano_banana');
    assert.match(job.pausedReason, /FLOW_ALLOW_PAID_API=1/);
    assert.equal(notices.length, 1);
    assert.match(notices[0], /Paused \[flow-/);
    assert.match(notices[0], /No paid fallback was triggered/);
  });
});

test('Telegram /rate and /scores commands log human ratings and report quality summary', async () => {
  await withTempFlowEnv(async () => {
    const messages = [];
    const fakeTg = {
      configured: true,
      async sendMessage(text) { messages.push(text); },
      async answerCallback() {},
    };
    const handlers = buildHandlers(fakeTg, { dailyTime: '09:00', timezone: 'Asia/Kolkata', autoPost: false });

    await handleUpdate({ message: { chat: { id: '123' }, text: '/rate demo-reel-1 91 approve Strong hook' } }, handlers, '123');
    await handleUpdate({ message: { chat: { id: '123' }, text: '/scores' } }, handlers, '123');

    assert.equal(messages.length, 2);
    assert.match(messages[0], /Recorded 91\/100 \(approve\) for demo-reel-1/);
    assert.match(messages[1], /Mean: 91\/100/);
  });
});
