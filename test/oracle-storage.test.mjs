import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildHandlers, runDailyAutomation } from '../lib/flow/daemon.mjs';
import { handleUpdate } from '../lib/flow/telegram.mjs';
import { readState, writeState, createJob, getJob, updateJob, listJobs } from '../lib/flow/store.mjs';
import { FLOW_API } from '../lib/flow/studio-api.mjs';
import { saveTrackToLibrary } from '../lib/flow/music-driver.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-storage-'));
  const out = path.join(root, 'volume', 'flow');
  const env = { CHARCHA_ORACLE: '1', FLOW_OUT_DIR: out, FLOW_DATA_DIR: path.join(root, 'data') };
  for (const [key, value] of Object.entries(env)) {
    const old = process.env[key];
    process.env[key] = value;
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  }
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const disk = { gib: 4, path: null };
  t.mock.method(fs, 'statfsSync', dir => {
    disk.path = dir;
    if (disk.gib === null) throw Error('unavailable');
    return { bavail: disk.gib * 1024 ** 2, bfree: 100 * 1024 ** 2, bsize: 1024 };
  });
  const messages = [];
  const tg = { configured: true, chatId: '42', sendMessage: async text => messages.push(text) };
  const cfg = { dailyMode: 'faceless', timezone: 'UTC', dailyTime: '09:00' };
  const facelessRunner = t.mock.fn(async () => ({ id: 'fixture' }));
  const tick = () => runDailyAutomation({ tg, cfg, now: new Date('2026-12-20T10:00Z'), facelessRunner });
  return { tick, disk, out, messages, tg, facelessRunner, handlers: buildHandlers(tg, cfg) };
}

test('/storage reports only the largest real job directories without touching media', async t => {
  const { out, handlers, messages } = fixture(t);
  const job = n => path.join(out, `flow-20261220-${String(n).padStart(6, '0')}`);
  for (let i = 1; i <= 11; i++) {
    fs.mkdirSync(job(i), { recursive: true });
    fs.writeFileSync(path.join(job(i), 'clip.mp4'), Buffer.alloc(i));
  }
  const nested = path.join(job(1), 'takes');
  fs.mkdirSync(nested);
  const media = path.join(nested, 'private.mp4');
  fs.writeFileSync(media, Buffer.alloc(1023, 7));
  fs.symlinkSync(media, path.join(job(2), 'linked'));
  fs.symlinkSync(job(1), path.join(nested, 'loop'));
  fs.symlinkSync(job(1), job(12));
  fs.mkdirSync(path.join(out, 'cache'));
  fs.writeFileSync(path.join(out, 'cache', 'other'), Buffer.alloc(4000));
  const message = { chat: { id: 42, type: 'private' }, from: { id: 42 }, text: '/storage@FlowBot' };
  await handleUpdate({ message }, handlers, '42');
  assert.equal(messages.length, 1);
  const lines = messages[0].split('\n');
  assert.equal(lines[0], 'Reel storage: 1.06 KiB · largest 10 of 11:');
  assert.equal(lines[1], 'flow-20261220-000001 — 1.00 KiB');
  assert.deepEqual(lines.slice(2), Array.from({ length: 9 }, (_, i) => `${path.basename(job(11-i))} — ${11-i} B`));
  assert.deepEqual(fs.readFileSync(media), Buffer.alloc(1023, 7));
  assert.ok(fs.lstatSync(job(12)).isSymbolicLink());
});

test('/storage fails closed outside the configured owner DM', async t => {
  const { handlers, tg, messages } = fixture(t);
  const scan = t.mock.method(handlers, 'onStorage');
  for (const [allowed, id, type, sender] of [
    ['', 42, 'private', 42], ['42', 43, 'private', 43], ['42', 42, 'private', 43],
    ['42', 42, 'private', undefined], ['42', 42, 'group', 42], ['-42', -42, 'supergroup', 42],
  ]) {
    const message = { chat: { id, type }, from: { id: sender }, text: '/storage' };
    assert.deepEqual(await handleUpdate({ message }, handlers, allowed), { ignored: true });
  }
  assert.equal(scan.mock.callCount(), 0);
  tg.chatId = '-42';
  await handlers.onStorage();
  assert.deepEqual(messages, []);
  await handlers.onHelp();
  assert.equal(messages[0].includes('/storage'), false);
});

test('/storage neither creates a missing output root nor follows a linked one', async t => {
  const { out, handlers, messages } = fixture(t);
  await handlers.onStorage();
  assert.equal(fs.existsSync(out), false);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.symlinkSync(path.dirname(out), out);
  await handlers.onStorage();
  fs.unlinkSync(out);
  fs.mkdirSync(out);
  await handlers.onStorage();
  assert.deepEqual(messages, [
    'Reel storage breakdown unavailable.', 'Reel storage breakdown unavailable.', 'No reel folders found.',
  ]);
});

test('Studio rejects render starts privately before forking or changing jobs and retries after recovery', async t => {
  const { disk, out } = fixture(t);
  const board = createJob({ kind: 'faceless', script: { hybrid: true } });
  updateJob(board.id, { status: 'paused', pausedProvider: 'storyboard' });
  const parent = createJob({ kind: 'faceless', script: {} });
  updateJob(parent.id, { status: 'needs_revision', renderOptions: {}, reelPath: 'fixture.mp4' });
  const jobs = listJobs();
  const state = readState();
  const filePath = path.join(out, 'fixture.mp3');
  fs.writeFileSync(filePath, 'fixture');
  const track = saveTrackToLibrary({ filePath, durationSec: 30 });
  const music = { reuseLibrary: true };
  for (const [route, body] of [
    ['faceless', { sendToTelegram: true }],
    ['faceless', { pipeline: 'hybrid' }],
    ['render-board', { id: board.id, confirm: true }],
    ['retake', { jobId: parent.id, part: 'music', confirmCredits: true }],
    ['product', {}],
    ['music', music],
  ]) {
    disk.path = null;
    await assert.rejects(FLOW_API[`POST flow/${route}`](body), {
      status: 503, message: /4\.00 GiB free.*5 GiB required.*PAUSED/,
    });
    assert.equal(disk.path, out);
  }
  assert.deepEqual(listJobs(), jobs);
  assert.deepEqual(readState(), state);
  const retry = () => FLOW_API['POST flow/music'](music);
  disk.gib = null;
  await assert.rejects(retry(), { status: 503, message: /unavailable.*PAUSED/ });
  disk.gib = 5;
  const result = await retry();
  assert.equal(result.cached, true);
  assert.equal(result.track.id, track.id);
  disk.gib = 1;
  await assert.rejects(retry(), { status: 503 });
  delete process.env.CHARCHA_ORACLE;
  disk.path = null;
  assert.equal((await retry()).cached, true);
  assert.equal(disk.path, null);
});

test('low output space warns once, preserves the daily slot and re-arms after recovery', async t => {
  const { tick, disk, out, messages, facelessRunner, handlers } = fixture(t);
  await Promise.all([tick(), tick()]);
  assert.equal((await tick()).reason, 'storage');
  assert.equal(disk.path, out);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /4.00 GiB free.*PAUSED/);
  assert.equal(readState().lastDailyDate, null);
  assert.equal(readState().dailyCount, 0);
  assert.equal(facelessRunner.mock.callCount(), 0);
  await handlers.onStatus();
  assert.match(messages[1], /Reel storage: 4.00 GiB free.*PAUSED/);
  disk.gib = 5;
  assert.equal((await tick()).ran, true);
  assert.equal((await tick()).reason, 'not_due');
  assert.equal(facelessRunner.mock.callCount(), 1);
  await handlers.onStatus();
  assert.match(messages[2], /5.00 GiB free.*OK/);
  disk.gib = 1;
  await tick();
  await tick();
  assert.equal(messages.length, 4);
  assert.match(messages[3], /1.00 GiB free/);
});

test('unreadable volume blocks manual starts and resumes without changing paused jobs or schedule', async t => {
  const { tick, disk, handlers, messages, tg } = fixture(t);
  writeState({ dailyPaused: true });
  const job = createJob({ script: { title: 'fixture' } });
  disk.gib = null;
  await tick();
  await handlers.onTriggerDaily();
  await handlers.onFacelessReel();
  tg.answerCallback = async (_, text) => messages.push(text);
  await handlers.onCallback({ action: 'approve', jobId: job.id });
  assert.equal(getJob(job.id).status, 'awaiting_approval');
  const paused = updateJob(job.id, { kind: 'faceless', status: 'paused', take: 1 });
  await handlers.onCallback({ action: 'fresume', jobId: job.id });
  assert.deepEqual(getJob(job.id), paused);
  assert.equal(messages.length, 5);
  for (const message of messages) assert.match(message, /unavailable.*PAUSED/);
  disk.gib = 10;
  assert.equal((await tick()).reason, 'paused');
  assert.equal(readState().dailyPaused, true);
});

test('no group disclosure and a failed private warning retries without starting a render', async t => {
  const { tick, tg, messages, handlers, facelessRunner } = fixture(t);
  tg.chatId = '-42';
  await tick();
  assert.equal(messages.length, 0);
  await handlers.onStatus();
  assert.doesNotMatch(messages[0], /Reel storage/);
  tg.chatId = '42';
  const send = tg.sendMessage;
  tg.sendMessage = async () => { throw Error('offline'); };
  await tick();
  tg.sendMessage = send;
  await tick();
  await tick();
  assert.equal(messages.length, 2);
  assert.match(messages[1], /PAUSED/);
  assert.equal(facelessRunner.mock.callCount(), 0);
});
