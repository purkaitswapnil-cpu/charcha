import '../lib/paths.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { configured, inferModal, modalTransport, requestFor, qwen, omni } from '../lib/flow/modal.mjs';

const [mode, ...files] = process.argv.slice(2);
const media = (mime_type, data) => ({ inline_data: { mime_type, data } });
const read = (file, mime) => {
  if (fs.statSync(file).size > 12e6) throw Error('size');
  return media(mime, fs.readFileSync(file).toString('base64'));
};
if (!mode) {
  // No requests, not even a provider health check.
  const env = {
    FLOW_MODAL_ENABLED: '1',
    FLOW_MODAL_LIMIT_CONFIRMED: 'yes',
    FLOW_MODAL_URL: 'https://fixture.modal.run',
    FLOW_MODAL_KEY: 'fixture',
    FLOW_MODAL_SECRET: 'fixture',
  };
  const parts = [{ text: 'नमस्ते' }, media('image/jpeg', 'QQ=='), media('image/jpeg', 'Qg==')];
  const test = requestFor(parts, 0, false, env);
  assert.equal(test.model, qwen);
  assert.deepEqual(
    test.blocks.slice(1).map((b) => b.image_url.url.split(',')[1]),
    ['QQ==', 'Qg=='],
  );
  assert.throws(() => requestFor([...parts, media('video/mp4', 'QQ==')], 0, false, env));
  assert.equal(requestFor([media('video/mp4', 'QQ==')], 0, true, env).model, omni);
  console.log(
    `Offline routing passed. Worker configuration: ${configured() ? 'present (not authenticated)' : 'disabled or incomplete'}. No network, billing or GPU checks.`,
  );
  if (process.env.FLOW_MODAL_ENABLED === '1' && !configured()) process.exitCode = 1;
} else if (mode === 'weights' && !files.length) {
  try {
    if (!configured()) throw Error();
    const state = await modalTransport(AbortSignal.timeout(65000))({op:'board-ready'});
    if(state.protocol !== 1) throw Error();
    console.log(state.ready ? 'Pinned Qwen weights ready.' : 'Weights not ready. Stage on CPU before use.');
    if(!state.ready) process.exitCode=1;
  } catch {
    console.error('Readiness unavailable. Check deployment, policy and proxy. No GPU requested.');
    process.exitCode=1;
  }
} else {
  try {
    if (files.pop() !== '--authorize-one-start' || !configured()) throw Error();
    let parts;
    if (mode === 'photos' && files.length === 2) {
      parts = [
        {
          text: 'Describe the first and second photo separately, in order, including colours, shape, count and details. Compose one natural Hindi sentence in Devanagari. Return JSON {"photos":["first","second"],"hindi":"..."}.',
        },
        ...files.map((file) => read(file, 'image/jpeg')),
      ];
    } else if (mode === 'av' && files.length === 1) {
      parts = [
        {
          text: 'Transcribe the spoken Hindi verbatim in Devanagari and describe the first and last visible actions in order with times. Return JSON {"speech":"...","first":"...","last":"..."}.',
        },
        read(files[0], 'video/mp4'),
      ];
    } else throw Error();
    const result = await inferModal(parts, 0, { probe: true });
    const strings = mode === 'photos' ? result.photos : [result.first, result.last];
    assert.ok(
      Array.isArray(strings) &&
        strings.length === 2 &&
        strings.every((v) => typeof v === 'string' && v.trim()),
    );
    assert.match(mode === 'photos' ? result.hindi : result.speech, /[ऀ-ॿ]/u);
    console.log(JSON.stringify(result));
    console.log('Compare with the original yourself. This does not enable or certify review.');
  } catch {
    console.error('Live check blocked or incomplete. See docs/modal.md. Check usage before retrying.');
    process.exitCode = 1;
  }
}
