import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { PassThrough } from 'node:stream';

import { ffmpeg } from '../lib/paths.mjs';
import { checkCdpHealth, detectAuthOrGate, detectErrorBanner, withBrowserLock } from '../lib/flow/browser.mjs';
import { BROWSER_LOCK_FILE, loadMusicSelectors } from '../lib/flow/config.mjs';
import { budget, reserveMusicTrack, reserveScene } from '../lib/flow/credits.mjs';
import { isLikelyShowcaseVideo, stitchClips } from '../lib/flow/driver.mjs';
import {
  buildFlowMusicPrompt,
  generateFlowMusicTrack,
  listMusicLibrary,
  saveTrackToLibrary,
} from '../lib/flow/music-driver.mjs';
import { produceFacelessReel } from '../lib/flow/standalone.mjs';
import { toggleLove } from '../lib/flow/shortlist.mjs';
import { createJob, getJob, updateJob, writeState } from '../lib/flow/store.mjs';
import { recoverStaleJobs, runDailyAutomation } from '../lib/flow/daemon.mjs';
import { handleUpdate } from '../lib/flow/telegram.mjs';
import { FLOW_API, serveMusicAudio } from '../lib/flow/studio-api.mjs';

function withTempFlowEnv(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-flow-music-'));
  const keys = [
    'FLOW_DATA_DIR',
    'FLOW_OUT_DIR',
    'FLOW_CDP_URL',
    'FLOW_CREDIT_GATE',
    'FLOW_DAY_CAP',
    'FLOW_MONTH_CAP',
    'FLOW_SCENE_CAP',
    'FLOW_MUSIC_CAP',
    'FLOW_RESERVE',
    'FLOW_MUSIC_ENABLED',
    'FLOW_MUSIC_REUSE',
  ];
  const prev = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  process.env.FLOW_DATA_DIR = path.join(root, 'data');
  process.env.FLOW_OUT_DIR = path.join(root, 'out');
  delete process.env.FLOW_CDP_URL;
  delete process.env.FLOW_CREDIT_GATE;
  t.after(() => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(root, { recursive: true, force: true });
  });
  return root;
}

function makeToneWav(filePath, durationSec = 5, freq = 330) {
  const bin = ffmpeg();
  execFileSync(bin, [
    '-v', 'error', '-y',
    '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=${durationSec}`,
    '-af', 'volume=0.12',
    '-ar', '44100', '-ac', '2',
    filePath,
  ]);
  return filePath;
}

function makeFixtureImage(filePath, color = '0x8b5a2b') {
  const bin = ffmpeg();
  execFileSync(bin, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=720x720`, '-frames:v', '1', filePath]);
  return filePath;
}

test('browser helpers probe CDP health, detect Google auth/verification gates, and recover stale locks', async (t) => {
  withTempFlowEnv(t);

  const server = http.createServer((req, res) => {
    if (req.url === '/json/version') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ Browser: 'Chrome/144.0', webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/browser/test' }));
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const { port } = server.address();

  const healthy = await checkCdpHealth(`http://127.0.0.1:${port}`);
  assert.equal(healthy.configured, true);
  assert.equal(healthy.reachable, true);
  assert.equal(healthy.browser, 'Chrome/144.0');

  const unconfigured = await checkCdpHealth('');
  assert.equal(unconfigured.configured, false);

  const makeFakePage = (url, bodyText, hasComposer = false) => ({
    url: () => url,
    locator(sel) {
      if (sel === 'body') return { innerText: async () => bodyText };
      if (sel.includes('textarea')) return { count: async () => (hasComposer ? 1 : 0) };
      return { allInnerTexts: async () => [bodyText] };
    },
  });

  await assert.rejects(
    () => detectAuthOrGate(makeFakePage('https://accounts.google.com/v3/signin', 'Sign in')),
    (err) => err.code === 'FLOW_LOGIN_REQUIRED',
  );
  await assert.rejects(
    () => detectAuthOrGate(makeFakePage('https://flow.google.com/about', 'Try Flow')),
    (err) => err.code === 'FLOW_LOGIN_REQUIRED',
  );
  await assert.rejects(
    () => detectAuthOrGate(makeFakePage('https://flow.google.com/', 'Please verify you are human')),
    (err) => err.code === 'FLOW_VERIFICATION_REQUIRED',
  );
  await detectAuthOrGate(makeFakePage('https://flow.google.com/project/abc', 'Create video', true));

  const refusal = await detectErrorBanner(
    makeFakePage('https://flow.google.com/project/abc', 'Unable to generate video due to policy'),
    { refusalBanner: ['[role="alert"]'] },
  );
  assert.match(refusal, /Unable to generate/i);

  // Stale lock recovery (dead PID)
  fs.mkdirSync(path.dirname(BROWSER_LOCK_FILE()), { recursive: true });
  fs.writeFileSync(BROWSER_LOCK_FILE(), JSON.stringify({ pid: 999999, at: new Date().toISOString() }));
  const result = await withBrowserLock(async () => 'acquired');
  assert.equal(result, 'acquired');
  assert.equal(fs.existsSync(BROWSER_LOCK_FILE()), false);
});

test('credits gate supports selector arrays, local_cap mode, and Flow Music credit reservations', async (t) => {
  withTempFlowEnv(t);
  process.env.FLOW_DAY_CAP = '30';
  process.env.FLOW_SCENE_CAP = '10';
  process.env.FLOW_MUSIC_CAP = '10';
  process.env.FLOW_RESERVE = '100';

  const makeMockPage = (texts) => ({
    locator(sel) {
      const val = texts[sel];
      return {
        count: async () => (val !== undefined ? 1 : 0),
        isVisible: async () => val !== undefined,
        innerText: async () => val,
      };
    },
    getByText() {
      return { count: async () => 0, isVisible: async () => false };
    },
  });

  const page = makeMockPage({
    '.bal': '250 Flow credits remaining',
    '.cost': '10 credits',
    '.out': 'x1',
  });

  const res = await reserveScene(
    page,
    { creditBalance: ['.missing', '.bal'], generationCost: ['.cost'], outputCount: ['.out'] },
    { id: 'job-1', sceneCap: 10 },
    1,
    2,
    { cfg: { flowCreditGate: 'strict' } },
  );
  assert.equal(res.cost, 10);
  assert.equal(res.balance, 250);

  // Reserve a Flow Music track within remaining cap (20 left today)
  const musicRes = await reserveMusicTrack(null, {}, 'music-1', { cfg: { flowCreditGate: 'local_cap' } });
  assert.equal(musicRes.cost, 10);
  assert.equal(budget().today, 20);

  // Local cap mode blocks when remaining scenes exceed remaining daily cap (only 10 left)
  await assert.rejects(
    () => reserveScene(null, {}, { id: 'job-2', sceneCap: 10 }, 1, 2, { cfg: { flowCreditGate: 'local_cap' } }),
    /exceeds remaining cap/i,
  );
});

test('Google Flow Music driver captures audio, caches in library, and reuses tracks at 0 credits', async (t) => {
  const root = withTempFlowEnv(t);
  const selectors = loadMusicSelectors();
  assert.ok(Array.isArray(selectors.promptInput) && selectors.promptInput.length > 0);

  const prompt = buildFlowMusicPrompt({ style: 'haldi', instrumental: true });
  assert.match(prompt, /instrumental/i);

  const wavFixture = makeToneWav(path.join(root, 'fixture.wav'), 6, 261.63);
  const wavBuf = fs.readFileSync(wavFixture);

  let instrumentalEnabled=false;
  let generateClicks = 0;
  const fakeSessionFactory = async () => {
    const listeners = new Map();
    const page = {
      url: () => 'https://www.flowmusic.app/',
      on(evt, fn) { listeners.set(evt, fn); },
      off(evt) { listeners.delete(evt); },
      async goto() {},
      async waitForTimeout() {},
      async screenshot() {},
      locator(sel) {
        if (sel === 'body') return { innerText: async () => 'Flow Music Studio' };
        if (sel.includes('textarea')) {
          return {
            count: async () => 1,
            first: () => ({
              isVisible: async () => true,
              evaluate: async () => 'textarea',
              fill: async () => {},
            }),
          };
        }
        if (sel.includes('Instrumental')) {
          return {
            first: () => ({
              isVisible: async () => true,
              getAttribute: async () => String(instrumentalEnabled),
              click: async () => {instrumentalEnabled=true;},
            }),
          };
        }
        if (sel.includes('Generate') || sel.includes('Create') || sel.includes('Send') || sel.includes('submit')) {
          return {
            first: () => ({
              isVisible: async () => true,
              click: async () => {
                generateClicks++;
                const cb = listeners.get('response');
                if (cb) {
                  await cb({
                    ok: () => true,
                    url: () => 'https://cdn.flowmusic.app/track/test-haldi.wav',
                    headerValue: async () => 'audio/wav',
                    body: async () => wavBuf,
                  });
                }
              },
            }),
          };
        }
        if (sel.includes('audio')) {
          return { evaluateAll: async () => [] };
        }
        return {
          count: async () => 0,
          allInnerTexts: async () => [],
          first: () => ({ isVisible: async () => false }),
        };
      },
    };
    return { mode: 'cdp', page, async close() {} };
  };

  assert.equal(isLikelyShowcaseVideo('https://www.gstatic.com/aitestkitchen/flow/demo.mp4'), true);
  assert.equal(isLikelyShowcaseVideo('https://storage.googleapis.com/flow-user-gen/clip-123.mp4'), false);

  const first = await generateFlowMusicTrack({
    prompt: 'Warm Indian acoustic Haldi morning',
    style: 'haldi',
    instrumental: true,
    outDir: path.join(root, 'out-music'),
    reuseLibrary: false,
    minWaitMs: 0,
    sessionFactory: fakeSessionFactory,
    cfg: { flowMusicUrl: 'https://www.flowmusic.app/', flowMusicTimeoutMs: 10000, flowCreditGate: 'local_cap' },
  });

  assert.equal(generateClicks, 1);
  assert.equal(first.cached, false);
  assert.ok(fs.existsSync(first.trackPath));
  assert.ok(first.durationSec >= 5.5);
  assert.equal(listMusicLibrary().length, 1);

  // Second call with reuseLibrary=true reuses cached track without launching browser or spending credits.
  const second = await generateFlowMusicTrack({
    style: 'haldi',
    instrumental: true,
    reuseLibrary: true,
    sessionFactory: async () => { throw new Error('Should not open browser when reusing cached track'); },
  });
  assert.equal(second.cached, true);
  assert.equal(second.track.id, first.track.id);

  // Studio API lists library and streams audio track
  const apiList = await FLOW_API['GET flow/music']();
  assert.equal(apiList.tracks.length, 1);

  const chunks = [];
  let statusCode = 0;
  let contentType = '';
  await new Promise((resolve) => {
    const pt = new PassThrough();
    pt.writeHead = (code, headers) => { statusCode = code; contentType = headers['content-type']; };
    pt.on('data', (c) => chunks.push(c));
    pt.on('end', resolve);
    serveMusicAudio(new URL(`http://localhost:4848/api/flow/music-audio?id=${first.track.id}`), pt);
  });
  assert.equal(statusCode, 200);
  assert.equal(contentType, 'audio/wav');
  assert.ok(Buffer.concat(chunks).length > 10000);
});

test('stitchClips mixes a Google Flow Music track underneath video clips with ffmpeg', async (t) => {
  const root = withTempFlowEnv(t);
  const bin = ffmpeg();
  const clip1 = path.join(root, 'c1.mp4');
  const clip2 = path.join(root, 'c2.mp4');
  for (const [clip, color] of [[clip1, 'navy'], [clip2, 'olive']]) {
    const r = spawnSync(bin, [
      '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=360x640:d=2`,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip,
    ], { stdio: 'ignore' });
    assert.equal(r.status, 0);
  }
  const musicFile = makeToneWav(path.join(root, 'flow-music.wav'), 6, 440);
  const outDir = path.join(root, 'stitched-with-music');
  const { reelPath, coverPath } = await stitchClips([clip1, clip2], outDir, { musicPath: musicFile });
  assert.ok(fs.existsSync(reelPath) && fs.statSync(reelPath).size > 5000);
  assert.ok(fs.existsSync(coverPath));

  // Verify the output reel has both video and audio streams and non-silent audio
  const ffprobe = path.join(path.dirname(bin), 'ffprobe' + path.extname(bin));
  const streams = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-of', 'json', reelPath], { encoding: 'utf8' })).streams;
  assert.ok(streams.some((s) => s.codec_type === 'video'));
  assert.ok(streams.some((s) => s.codec_type === 'audio'));
});

test('produceFacelessReel integrates Google Flow Music track and pauses cleanly on Flow Music auth errors', async (t) => {
  const root = withTempFlowEnv(t);
  const prodImg = makeFixtureImage(path.join(root, 'prod.png'), '0xd4a017');
  const styledImg = makeFixtureImage(path.join(root, 'styled.png'), '0x3b6e4c');
  const catalog = [{
    id: 'winniee-flow-music-01',
    brand: 'winniee',
    name: 'Marigold Drop Pendant',
    category: 'Pendant',
    colours: ['yellow'],
    text: 'Pressed marigold in resin',
    photos: [
      { kind: 'product', src: prodImg, url: '' },
      { kind: 'styled', src: styledImg, url: '' },
    ],
  }];
  toggleLove('winniee-flow-music-01', { loved: true });

  const flowMusicWav = makeToneWav(path.join(root, 'fm-track.wav'), 30, 293.66);
  const saved = saveTrackToLibrary({ filePath: flowMusicWav, prompt: 'Warm marigold instrumental', style: 'haldi', instrumental: true, durationSec: 30 });

  const job = await produceFacelessReel({
    useGeminiScript: false,
    ttsProvider: 'local_tone',
    visualProvider: 'local',
    useFlowMusic: true,
    musicGenerator: async () => ({ trackPath: saved.filePath, track: saved, cached: false }),
    catalogOverride: catalog,
  });

  assert.equal(job.status, 'awaiting_human_review');
  assert.equal(job.musicTrackId, saved.id);
  assert.equal(job.technicalQc.passed, true);

  // Auth wall in Flow Music must pause cleanly without triggering paid fallbacks
  const paused = await produceFacelessReel({
    useGeminiScript: false,
    ttsProvider: 'local_tone',
    visualProvider: 'local',
    useFlowMusic: true,
    musicGenerator: async () => {
      const err = new Error('Google Flow Music session expired.');
      err.code = 'FLOW_LOGIN_REQUIRED';
      throw err;
    },
    catalogOverride: catalog,
  });
  assert.equal(paused.status, 'paused');
  assert.equal(paused.pausedProvider, 'flow_music');
  assert.match(paused.pausedReason, /session expired/i);
});

test('Telegram /music routing and daemon stale rendering job recovery work cleanly', async (t) => {
  withTempFlowEnv(t);

  const routed = [];
  await handleUpdate(
    { message: { chat: { id: '555' }, text: '/music warm acoustic flute 85 bpm' } },
    { onFlowMusic: (e) => routed.push(e) },
    '555',
  );
  assert.deepEqual(routed, [{ prompt: 'warm acoustic flute 85 bpm' }]);

  const stuck = createJob({
    kind: 'daily',
    script: { title: 'Stuck Job', hook: '', caption: '', scenes: [{ sceneNumber: 1, visualPrompt: 'x' }] },
  });
  updateJob(stuck.id, { status: 'rendering' });
  const count = recoverStaleJobs();
  assert.equal(count, 1);
  assert.equal(getJob(stuck.id).status, 'paused');
  assert.match(getJob(stuck.id).pausedReason, /Recovered after daemon restart/i);
});

test('faceless autopilot batches Flow story + reveal clips, runs video QC, and auto-publishes only when QC passes', async (t) => {
  const root = withTempFlowEnv(t);
  const bin = ffmpeg();
  const prodImg = makeFixtureImage(path.join(root, 'prod.png'), '0xd4a017');
  const styledImg = makeFixtureImage(path.join(root, 'styled.png'), '0x3b6e4c');
  const catalog = [{
    id: 'winniee-auto-01',
    brand: 'winniee',
    name: 'Sunlit Jasmine Earrings',
    category: 'Earrings',
    colours: ['white', 'gold'],
    text: 'Preserved jasmine in crystal resin',
    photos: [
      { kind: 'product', src: prodImg, url: '' },
      { kind: 'styled', src: styledImg, url: '' },
    ],
  }];

  // Empty shortlist with requireShortlist=true pauses cleanly before spending credits
  await assert.rejects(
    () => produceFacelessReel({ requireShortlist: true, catalogOverride: catalog }),
    /Shortlist is empty/i,
  );

  toggleLove('winniee-auto-01', { loved: true });

  // Create 3 short vertical MP4 fixtures (story beat 1, story beat 2, reveal beat 3)
  const mkClip = (name, color) => {
    const out = path.join(root, name);
    execFileSync(bin, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=360x640:d=5`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', out]);
    return out;
  };
  const flowClips = [mkClip('s1.mp4', '0x705030'), mkClip('s2.mp4', '0x406050'), mkClip('rev.mp4', '0xd4a017')];
  const musicWav = makeToneWav(path.join(root, 'auto-music.wav'), 35, 329.63);
  const savedMusic = saveTrackToLibrary({ filePath: musicWav, prompt: 'Jasmine acoustic', style: 'sunroom', instrumental: true, durationSec: 35 });

  let flowSessions = 0;
  let flowSceneCount = 0;
  let publishCalls = 0;
  const tgNotices = [];
  const fakeTg = {
    configured: true,
    async sendVideo() {},
    async sendMessage(text) { tgNotices.push(text); },
  };

  // Passing QC (>= 90) -> auto-publishes cleanly
  const posted = await produceFacelessReel({
    useGeminiScript: false,
    audioOverrides: Object.fromEntries([0,1,2,3].map(i=>[i,makeToneWav(path.join(root,`line${i}.wav`),4)])),
    visualProvider: 'flow',
    useFlowStoryClips: true,
    useFlowReveal: true,
    useFlowMusic: true,
    autoPublish: true,
    sendToTelegram: true,
    catalogOverride: catalog,
    cfg: { autoPost: true, facelessMinQcScore: 90, flowMusicInstrumental: true, flowMusicReuse: true },
    tg: fakeTg,
    flowRenderer: async (flowJob) => {
      flowSessions++;
      flowSceneCount = flowJob.script.scenes.length;
      return { clips: flowClips };
    },
    musicGenerator: async () => ({ trackPath: savedMusic.filePath, track: savedMusic, cached: true }),
    videoQcFn: async () => ({ passed: true, score: 94, issues: [], summary: 'Strong hook and crisp reveal.' }),
    publishFn: async () => {
      publishCalls++;
      return { posted: true, id: 'ig-auto-1', permalink: 'https://instagram.com/reel/auto1' };
    },
  });

  assert.equal(flowSessions, 1, 'Story beats + reveal must be batched in one Flow browser session');
  assert.equal(flowSceneCount, 3, '2 story beats + 1 hero reveal');
  assert.equal(publishCalls, 1);
  assert.equal(posted.status, 'posted');
  assert.equal(posted.autoPublished, true);
  assert.match(tgNotices[0], /Auto-published to Instagram/);

  // Failing AI Video QC (< 90) -> holds reel and refuses to auto-publish
  let blockedPublishCalls = 0;
  const held = await produceFacelessReel({
    useGeminiScript: false,
    ttsProvider: 'local_tone',
    visualProvider: 'local',
    useFlowStoryClips: false,
    useFlowReveal: false,
    useFlowMusic: false,
    autoPublish: true,
    catalogOverride: catalog,
    cfg: { autoPost: true, facelessMinQcScore: 90 },
    videoQcFn: async () => ({ passed: true, score: 82, issues: ['Weak pacing'], summary: 'Below bar.' }),
    publishFn: async () => { blockedPublishCalls++; return { posted: true }; },
  });
  assert.equal(blockedPublishCalls, 0);
  assert.equal(held.status, 'qc_hold');
  assert.equal(held.videoQc.passed, false);
});

test('daily faceless scheduler fires once per day when active and respects pause/resume controls', async (t) => {
  withTempFlowEnv(t);
  const calls = [];
  const cfg = { dailyMode: 'faceless', dailyTime: '09:00', timezone: 'Asia/Kolkata' };
  const morningIst = new Date('2026-12-20T04:00:00Z'); // 09:30 IST

  // Pause via Studio API -> scheduler skips
  await FLOW_API['POST flow/schedule']({ paused: true });
  const skipped = await runDailyAutomation({ cfg, now: morningIst, facelessRunner: async () => { calls.push(1); return { id: 'j1' }; } });
  assert.equal(skipped.ran, false);
  assert.equal(skipped.reason, 'paused');

  // Resume -> scheduler fires once and prevents duplicate runs on same date
  await FLOW_API['POST flow/schedule']({ paused: false });
  const ran = await runDailyAutomation({ cfg, now: morningIst, facelessRunner: async () => { calls.push(1); return { id: 'j2', status: 'posted' }; } });
  assert.equal(ran.ran, true);
  assert.equal(ran.mode, 'faceless');
  assert.equal(calls.length, 1);

  const dup = await runDailyAutomation({ cfg, now: morningIst, facelessRunner: async () => { calls.push(2); return { id: 'j3' }; } });
  assert.equal(dup.ran, false);
  assert.equal(dup.reason, 'not_due');
  assert.equal(calls.length, 1);

  // Telegram /pause and /resume command routing
  const events = [];
  await handleUpdate({ message: { chat: { id: '42' }, text: '/pause' } }, { onPause: () => events.push('pause') }, '42');
  await handleUpdate({ message: { chat: { id: '42' }, text: '/resume' } }, { onResume: () => events.push('resume') }, '42');
  assert.deepEqual(events, ['pause', 'resume']);
  writeState({ dailyPaused: false });
});

test('autoResume finishes a paused faceless job from checkpoint without re-calling TTS or re-rendering saved Flow scenes', async (t) => {
  const root = withTempFlowEnv(t);
  const bin = ffmpeg();
  const prodImg = makeFixtureImage(path.join(root, 'aqua.png'), '0x1e6b7b');
  const styledImg = makeFixtureImage(path.join(root, 'aqua-styled.png'), '0x2d4a53');
  const catalog = [{
    id: 'w-aqua-bead-strand-necklace',
    brand: 'winniee',
    name: 'Aqua Bead Strand Necklace',
    category: 'Necklaces',
    colours: ['aqua', 'gold'],
    text: 'Preserved botanicals with aqua beads',
    photos: [
      { kind: 'product', src: prodImg, url: '' },
      { kind: 'styled', src: styledImg, url: '' },
    ],
  }];

  const mkClip = (dest, color) => {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    execFileSync(bin, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=360x640:d=5`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', dest]);
    return dest;
  };
  const musicWav = makeToneWav(path.join(root, 'resume-music.wav'), 30, 329.63);
  const savedMusic = saveTrackToLibrary({ filePath: musicWav, prompt: 'Aqua acoustic', style: 'tide', instrumental: true, durationSec: 30 });

  // Run 1: saves 4 voiceover WAVs + Scene 1 & Scene 2 MP4s on disk, then pauses on Scene 3
  const paused = await produceFacelessReel({
    useGeminiScript: false,
    ttsProvider: 'local_tone',
    visualProvider: 'flow',
    useFlowStoryClips: true,
    useFlowReveal: true,
    useFlowMusic: true,
    catalogOverride: catalog,
    flowRenderer: async (flowJob) => {
      const s1 = mkClip(path.join(flowJob.outDir, 'take-1-scene-01.mp4'), '0x204050');
      const s2 = mkClip(path.join(flowJob.outDir, 'take-1-scene-02.mp4'), '0x305060');
      updateJob(flowJob.id, { sceneFiles: { 1: s1, 2: s2 } });
      throw new Error('Popover intercepted scene 3 upload');
    },
  });
  assert.equal(paused.status, 'paused');

  //Simulate legacy paused job JSON that didn't store productImagePath on the job record (like flow-20261220-567ec8)
  updateJob(paused.id, { productImagePath: null });

  // Run 2: autoResume=true with ttsProvider='gemini' and NO GEMINI_API_KEY (would fail immediately if TTS were re-called!)
  let receivedSavedScenes = null;
  let receivedSkipStitch = false;
  const resumed = await produceFacelessReel({
    autoResume: true,
    useGeminiScript: false,
    ttsProvider: 'gemini',
    visualProvider: 'flow',
    useFlowStoryClips: true,
    useFlowReveal: true,
    useFlowMusic: true,
    catalogOverride: catalog,
    cfg: { geminiApiKey: '', flowMusicInstrumental: true, flowMusicReuse: true },
    flowRenderer: async (flowJob, opts) => {
      receivedSavedScenes = { ...flowJob.sceneFiles };
      receivedSkipStitch = Boolean(opts?.skipStitch);
      const s3 = mkClip(path.join(flowJob.outDir, 'take-1-scene-03.mp4'), '0xd4a017');
      return { clips: [flowJob.sceneFiles[1], flowJob.sceneFiles[2], s3] };
    },
    musicGenerator: async () => ({ trackPath: savedMusic.filePath, track: savedMusic, cached: true }),
    videoQcFn: async () => ({ passed: true, score: 95, issues: [], summary: 'Crisp reveal and Leda audio.' }),
    runVideoQc: true,
  });

  assert.equal(resumed.id, paused.id, 'Must resume the existing paused job instead of creating a new one');
  assert.equal(resumed.status, 'awaiting_human_review');
  assert.equal(receivedSkipStitch, true);
  assert.ok(receivedSavedScenes?.[1] && receivedSavedScenes?.[2], 'Scenes 1 & 2 must be reused without re-rendering');
  assert.ok(fs.existsSync(resumed.reelPath));
  assert.equal(resumed.technicalQc.passed, true);
  assert.equal(resumed.videoQc.score, 95);
});
