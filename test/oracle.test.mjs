import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createJob, updateJob, getJob, readState, writeState } from '../lib/flow/store.mjs';
import { collection } from '../gallery/library.mjs';
import { migrate, snapshot } from '../ops/oracle/library.mjs';
import { settings, verify } from '../ops/oracle/windows.mjs';
import { ready } from '../ops/oracle/ready.mjs';
import { detectAuthOrGate } from '../lib/flow/browser.mjs';

function roots(dir) {
  process.env.FLOW_DATA_DIR = path.join(dir, 'data');
  process.env.FLOW_OUT_DIR = path.join(dir, 'out');
}
test('transfer preserves only final approved files and private decisions; collisions and corruption stop import', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  roots(path.join(root, 'source'));
  const media = execFileSync('ffmpeg', [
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
  const script = { title: 'Aster', jewellery: { name: 'Earrings' }, caption: 'Flowers' };
  const { id, outDir } = createJob({ kind: 'faceless', script });
  const reelPath = path.join(outDir, 'reel.mp4');
  fs.writeFileSync(reelPath, media);
  updateJob(id, {
    status: 'final_approved',
    humanRating: { decision: 'approve', score: 93, source: 'human' },
    reelPath,
    raw: 'not-for-transfer',
  });
  createJob({ script });
  writeState({ telegramOffset: 123, dailyPaused: false });
  fs.writeFileSync(path.join(process.env.FLOW_DATA_DIR, 'private'), 'not-for-transfer');
  const backup = path.join(root, 'backup');
  assert.equal(snapshot(backup), 1);
  assert.equal(fs.existsSync(path.join(backup, 'private')), false);
  assert.doesNotMatch(fs.readFileSync(path.join(backup, 'manifest.json'), 'utf8'), /not-for-transfer/);
  roots(path.join(root, 'dest'));
  assert.equal(migrate(backup), 1);
  assert.equal(readState().dailyPaused, true);
  assert.equal(readState().telegramOffset, 123);
  assert.equal(collection()[0].id, id);
  assert.equal(getJob(id).humanRating.score, 93);
  assert.equal(getJob(id).reelPath, path.join(process.env.FLOW_OUT_DIR, id, 'reel.mp4'));
  updateJob(id, { status: 'rejected' });
  assert.throws(() => migrate(backup), /contains work/);
  assert.deepEqual(collection(), []);
  roots(path.join(root, 'other'));
  fs.appendFileSync(path.join(backup, id + '.mp4'), 'x');
  assert.throws(() => migrate(backup), /checksum/);
});
test('allowlist preserves explicit caps, not auto-post, webhook takeover, browser or Instagram settings', () => {
  const result = settings({
    FLOW_TAKE_OVER_TELEGRAM: '1',
    FLOW_AUTO_POST: '1',
    IG_ACCESS_TOKEN: 'omitted',
    FLOW_DAY_CAP: '2',
    FLOW_PROFILE_DIR: 'omitted',
  });
  assert.match(result, /FLOW_DAY_CAP='2'/);
  assert.doesNotMatch(result, /omitted|AUTO_POST|TAKE_OVER|ALLOW_PAID/);
  assert.throws(() => settings({ FLOW_TTS_MODEL: 'bad\nvalue' }));
});
test('activation refuses an existing webhook and expired login gives owner instructions', async (t) => {
  await assert.rejects(
    ready(
      'activate',
      { geminiApiKey: 'example', flowCreditGate: 'strict' },
      { configured: true, call: async () => ({ url: 'active' }) },
    ),
    /webhook/,
  );
  process.env.CHARCHA_ORACLE = '1';
  t.after(() => delete process.env.CHARCHA_ORACLE);
  await assert.rejects(detectAuthOrGate({ url: () => 'https://accounts.google.com/' }), /Oracle.cmd login/);
});
test('public check catches a misrouted Studio endpoint', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) =>
    url.endsWith('json')
      ? Response.json([], { headers: { 'cache-control': 'no-store' } })
      : new Response('The reel collection'),
  );
  await assert.rejects(verify('fixture.invalid'), /isolation/);
});

test('Oracle transfers only opted-in proxy credentials, not SDK, reference or publishing permissions', () => {
  const env={FLOW_MODAL_ENABLED:'1',FLOW_MODAL_LIMIT_CONFIRMED:'yes',FLOW_MODAL_KEY:'fixture-key',FLOW_MODAL_SECRET:'fixture-secret',FLOW_MODAL_URL:'https://fixture.modal.run', MODAL_LLM_URL:'legacy'};
  assert.doesNotMatch(settings({ ...env, FLOW_MODAL_ENABLED: '0' }), /MODAL/);
  assert.throws(() => settings({ ...env, FLOW_MODAL_LIMIT_CONFIRMED: '' }));
  const payload = settings({
    ...env,
    MODAL_TOKEN_SECRET: 'sdk',
    FLOW_AUTO_POST: '1',
    FLOW_SHARE_REFERENCES: '1',
  });
  assert.match(payload, /FLOW_MODAL_SECRET=/);
  assert.doesNotMatch(payload, /TOKEN_SECRET|AUTO_POST|LLM_URL|SHARE_REFERENCES/);
});
