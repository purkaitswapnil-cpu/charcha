import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import { galleryServer } from '../gallery/server.mjs';
import { createJob, updateJob, jobPath, jobOutDir } from '../lib/flow/store.mjs';
import { FLOW_API } from '../lib/flow/studio-api.mjs';
import { buildHandlers } from '../lib/flow/daemon.mjs';

const video = execFileSync('ffmpeg', [
  '-loglevel',
  'error',
  '-f',
  'lavfi',
  '-i',
  'color=green:s=90x160:d=1',
  '-c:v',
  'libx264',
  '-movflags',
  'frag_keyframe+empty_moov',
  '-f',
  'mp4',
  'pipe:1',
]);
async function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-'));
  process.env.FLOW_DATA_DIR = path.join(root, 'data');
  process.env.FLOW_OUT_DIR = path.join(root, 'out');
  const server = galleryServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const get = (url, opts) => fetch(origin + url, opts);
  const list = async () => (await get('/reels.json')).json();
  const { id } = createJob({
    kind: 'faceless',
    script: { title: 'Fern', caption: 'फूल', jewellery: { name: 'Studs' }, beats: ['private'] },
  });
  const file = path.join(jobOutDir(id), 'reel.mp4');
  fs.writeFileSync(file, video);
  updateJob(id, { reelPath: file, status: 'awaiting_human_review' });
  return { id, file, get, list, url: `/media/${id}.mp4` };
}

test('Studio approval, playback, ranges and review reversal without restart', async (t) => {
  const { id, get, list, url } = await setup(t);
  const rate = (decision) =>
    FLOW_API['POST flow/rate']({ jobId: id, score: 95, decision, note: 'private' });
  assert.deepEqual(await list(), []);
  await rate('approve');
  assert.deepEqual(await list(), [{ id, title: 'Fern', product: 'Studs', caption: 'फूल' }]);
  const full = await get(url);
  assert.match(full.headers.get('cache-control'), /no-store/);
  assert.equal(full.headers.get('content-disposition'), null);
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), video);
  const dl = await get(`${url}?download=1`);
  assert.equal(dl.status, 200);
  assert.equal(dl.headers.get('content-disposition'), `attachment; filename="winniee-fern-${id}.mp4"`);
  assert.deepEqual(Buffer.from(await dl.arrayBuffer()), video);
  const html = await (await get('/')).text();
  assert.match(html, /id="download"/);
  assert.match(html, /Download MP4/);
  for (const [range, start, end] of [
    ['0-1', 0, 1],
    ['10-', 10, video.length - 1],
    ['-8', video.length - 8, video.length - 1],
  ]) {
    const res = await get(url, { headers: { Range: `bytes=${range}` } });
    assert.equal(res.status, 206);
    assert.equal(res.headers.get('content-range'), `bytes ${start}-${end}/${video.length}`);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), video.subarray(start, end + 1));
  }
  assert.equal((await get(url, { headers: { Range: 'bytes=10-4' } })).status, 416);
  await rate('revise');
  assert.deepEqual(await list(), []);
  assert.equal((await get(url, { headers: { Range: 'bytes=0-3' } })).status, 404);
  await rate('approve');
  await rate('reject');
  assert.equal((await get(url, { method: 'HEAD' })).status, 404);
  await rate('approve');
  assert.equal((await list()).length, 1);
  await FLOW_API['POST flow/delete']({ id });
  assert.deepEqual(await list(), []);
  assert.equal((await get(url)).status, 404);
});

test('Telegram final approval survives manual posting; rejection removes access', async (t) => {
  const { id, get, list, url } = await setup(t);
  const bot = buildHandlers({ answerCallback: async () => {}, sendMessage: async () => {} }, {});
  await bot.onCallback({ jobId: id, action: 'fapprove' });
  assert.equal((await list()).length, 1);
  updateJob(id, { status: 'posted' });
  assert.equal((await get(url, { method: 'HEAD' })).status, 200);
  await bot.onRateReel(`${id} 20 reject private`);
  assert.deepEqual(await list(), []);
  assert.equal((await get(url)).status, 404);
});

test('legacy cloud approvals and completed Hybrid boards; deny ambiguous states', async (t) => {
  const { id, get, list, url } = await setup(t);
  for (const status of [
    'awaiting_approval',
    'paused',
    'qc_hold',
    'rejected',
    'posted',
    'preview_only',
    'final_review',
    'failed',
    'approved',
  ]) {
    updateJob(id, { status, videoQc: { passed: true, score: 100 } });
    assert.equal((await get(url)).status, 404);
  }
  updateJob(id, { status: 'final_approved', pausedProvider: 'storyboard' });
  assert.deepEqual(await list(), []);
  updateJob(id, { take: 1, technicalQc: { passed: true } });
  assert.equal((await list()).length, 1);
  updateJob(id, { humanRating: { source: 'human', decision: 'reject' } });
  assert.deepEqual(await list(), []);
  updateJob(id, { status: 'posted', autoPublished: true, humanRating: null });
  assert.deepEqual(await list(), []);
  updateJob(id, { humanRating: { source: 'human', decision: 'approve' } });
  assert.deepEqual(await list(), []);
  const cloud = 'cloud-20261111-120000-123456';
  const reelPath = path.join(jobOutDir(cloud), 'reel.mp4');
  fs.writeFileSync(reelPath, video);
  fs.writeFileSync(
    jobPath(cloud),
    JSON.stringify({ id: cloud, title: 'Rose', status: 'final_approved', reelPath }),
  );
  assert.deepEqual(
    (await list()).map((r) => r.id),
    [cloud],
  );
});

test('only final, valid, regular media inside each job; no Studio or file serving', async (t) => {
  const { id, file, get, list, url } = await setup(t);
  for (const route of ['/', '/gallery.js', '/gallery.css', '/display.woff2', '/sans.woff2'])
    assert.equal((await get(route)).status, 200);
  for (const route of [
    '/api/flow/state',
    `/api/flow/reel-video?id=${id}`,
    '/api/state',
    '/.env',
    '/flow.html',
    '/server.mjs',
    '/media/%2fprivate.mp4',
  ])
    assert.equal((await get(route)).status, 404);
  assert.equal((await get('/api/flow/rate', { method: 'POST' })).status, 405);
  const raw = path.join(jobOutDir(id), 'raw.mp4');
  fs.renameSync(file, raw);
  updateJob(id, { status: 'final_approved' });
  assert.deepEqual(await list(), []);
  updateJob(id, { reelPath: raw });
  assert.equal((await get(url)).status, 404);
  updateJob(id, { reelPath: file });
  fs.writeFileSync(file, video.subarray(0, 50));
  assert.deepEqual(await list(), []);
  if (process.platform !== 'win32') {
    fs.unlinkSync(file);
    fs.symlinkSync(raw, file);
    assert.equal((await get(url)).status, 404);
  }
  fs.writeFileSync(jobPath(id), '{');
  assert.deepEqual(await list(), []);
});
