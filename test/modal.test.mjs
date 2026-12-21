import test from 'node:test';
import assert from 'node:assert/strict';
import { callGeminiJson } from '../lib/flow/scriptwriter.mjs';
import { qwen, omni, configured, requestFor } from '../lib/flow/modal.mjs';
import { generateModalBackdrop } from '../lib/flow/visuals.mjs';
const env = {
  FLOW_MODAL_ENABLED: '1',
  FLOW_MODAL_LIMIT_CONFIRMED: 'yes',
  FLOW_MODAL_URL: 'https://fixture.modal.run',
  FLOW_MODAL_KEY: 'fixture-key',
  FLOW_MODAL_SECRET: 'fixture-secret',
  MODAL_LLM_URL: 'https://legacy.invalid',
  FLOW_LOCAL_QWEN: 'qwen3.5:9b',
};
const parts = [
  { text: 'नमस्ते' },
  { inline_data: { mime_type: 'image/jpeg', data: 'QQ==' } },
  { text: 'Second' },
  { inlineData: { mimeType: 'image/png', data: 'Qg==' } },
];
const video = { inline_data: { mime_type: 'video/mp4', data: 'Qw==' } };
const reel = [{ text: 'Review the attached full reel including audio' }, ...parts.slice(1), video];
const success = (model = qwen, content = '{"ok":true}') => ({
  model,
  choices: [{ finish_reason: 'stop', message: { content } }],
});
function mock(t, { result = success(), status = 503, deny, restore = false } = {}) {
  const seen = [],
    logs = [],
    waits = [];
  const original = process.env;
  process.env = { ...original, ...env, FLOW_MODAL_AV_VERIFIED: 'no', FLOW_MODAL_OMNI: '0' };
  t.after(() => {
    process.env = original;
  });
  let n = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    seen.push({ url, options, body: JSON.parse(options.body) });
    if (url.startsWith('https://gemini.invalid')) {
      if (restore && n++ > 0)
        return Response.json({ candidates: [{ content: { parts: [{ text: '{"restored":true}' }] } }] });
      if (status === 0) throw TypeError('network');
      return Response.json({ error: { message: 'busy' } }, { status });
    }
    if (deny) return Response.json({ error: 'fixture-secret' }, { status: deny });
    return Response.json(seen.at(-1).body.ticket ? result : { ticket: 'a'.repeat(48) });
  });
  return {
    seen,
    logs,
    waits,
    opts: {
      cfg: { geminiBaseUrl: 'https://gemini.invalid', geminiApiKey: 'gemini-secret' },
      boardProgress: (x) => logs.push(x),
      boardBudget: { remainingMs: 60000 },
      wait: async (n) => waits.push(n),
    },
  };
}
for (const status of [0, 429, 500, 502, 503, 504])
  test(`transient ${status}: private Qwen before backoff`, async (t) => {
    const { seen, opts, logs, waits } = mock(t, { status });
    assert.deepEqual(await callGeminiJson(parts, opts), { ok: true });
    assert.deepEqual(waits, []);
    assert.equal(seen.length, 3);
    const { body, options, url } = seen[1];
    assert.equal(url, env.FLOW_MODAL_URL);
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers['Modal-Secret'], env.FLOW_MODAL_SECRET);
    assert.equal(body.model, qwen);
    assert.deepEqual(
      body.blocks.map((b) => b.text || b.image_url.url),
      ['नमस्ते', 'data:image/jpeg;base64,QQ==', 'Second', 'data:image/png;base64,Qg=='],
    );
    assert.doesNotMatch(JSON.stringify(body) + logs.join(), /secret/);
    assert.ok(logs.some((m) => m.includes(qwen) && m.includes('validated')));
  });
for (const scenario of [
  { deny: 401 },
  { deny: 403 },
  { result: { error: 'budget' } },
  { result: success(qwen, 'invalid') },
  { result: success(omni) },
  { result: success(qwen, '{}') },
  { result: success(qwen, '{"usable":true}') },
])
  test(`fail closed ${JSON.stringify(scenario)}`, async (t) => {
    const { seen, opts, logs, waits } = mock(t, { ...scenario, restore: true });
    assert.deepEqual(await callGeminiJson([{ text: 'Inspect actual photos FIRST' }, parts[1]], opts), {
      restored: true,
    });
    assert.deepEqual(waits, [60000]);
    assert.doesNotMatch(logs.join(), /secret/);
    assert.equal(seen.filter((x) => x.body.blocks).length, 1);
    assert.ok(seen.every((x) => x.url.startsWith('https://gemini.invalid') || x.url === env.FLOW_MODAL_URL));
  });
test('unsupported or unverified AV, missing credentials, and legacy image cannot bypass guards', async (t) => {
  const { seen, opts } = mock(t);
  opts.boardBudget.remainingMs = 0;
  for (const input of [reel, [{ fileData: {} }], [{ inline_data: { mime_type: 'audio/wav', data: 'QQ==' } }]])
    await assert.rejects(callGeminiJson(input, opts), { code: 'GEMINI_BUSY' });
  delete process.env.FLOW_MODAL_KEY;
  await assert.rejects(callGeminiJson('text', opts), { code: 'GEMINI_BUSY' });
  await assert.rejects(generateModalBackdrop('text'), { code: 'PROVIDER_PAUSED' });
  assert.equal(seen.length, 4);
});
test('only verified final reviews use Omni with complete ordered media', async (t) => {
  const { opts, seen } = mock(t, {
    result: success(
      omni,
      JSON.stringify({
        passed: false,
        points: [10, 10, 10, 10, 10, 5, 5, 5],
        issues: ['speech'],
        summary: 'Hold',
      }),
    ),
  });
  process.env.FLOW_MODAL_OMNI = '1';
  assert.throws(() => requestFor(reel, 0));
  process.env.FLOW_MODAL_AV_VERIFIED = 'yes';
  assert.throws(() => requestFor([...parts, video], 0));
  assert.equal((await callGeminiJson(reel, opts)).passed, false);
  assert.equal(seen[1].body.model, omni);
  assert.equal(seen[1].body.blocks.at(-1).video_url.url, 'data:video/mp4;base64,Qw==');
});
test('no fallback on Gemini auth, no legacy text-only URL even outside storyboard', async (t) => {
  const { seen, opts } = mock(t, { status: 403 });
  delete opts.boardProgress;
  await assert.rejects(callGeminiJson('test', opts), /403/);
  assert.equal(seen.length, 1);
});
test('accepts regional Modal endpoints without allowing redirects to other hosts',()=>{
  const url = 'https://fixture--charcha-inference-inference.us-east.modal.run';
  for (const value of [url, url + '/', env.FLOW_MODAL_URL]) {
    assert.equal(configured({...env, FLOW_MODAL_URL:value}), true);
  }
  for (const value of [url+'.example.org', url+'@example.org', url+'/path', url+'?x', url.replace('https:', 'http:')]) {
    assert.equal(configured({...env, FLOW_MODAL_URL:value}), false);
  }
});
test('missing confirmation and invalid URL disable routing',()=>{
  assert.equal(configured({ ...env, FLOW_MODAL_LIMIT_CONFIRMED: 'no' }), false);
  assert.equal(configured({ ...env, FLOW_MODAL_URL: 'https://other.example' }), false);
});
