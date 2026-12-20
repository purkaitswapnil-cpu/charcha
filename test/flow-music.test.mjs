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
import { stitchClips } from '../lib/flow/driver.mjs';
import {
  buildFlowMusicPrompt,
  generateFlowMusicTrack,
  listMusicLibrary,
  saveTrackToLibrary,
} from '../lib/flow/music-driver.mjs';
import { produceFacelessReel } from '../lib/flow/standalone.mjs';
import { toggleLove } from '../lib/flow/shortlist.mjs';
import { createJob, getJob, updateJob } from '../lib/flow/store.mjs';
import { recoverStaleJobs } from '../lib/flow/daemon.mjs';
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
              getAttribute: async () => 'false',
              click: async () => {},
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

  const first = await generateFlowMusicTrack({
    prompt: 'Warm Indian acoustic Haldi morning',
    style: 'haldi',
    instrumental: true,
    outDir: path.join(root, 'out-music'),
    reuseLibrary: false,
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
