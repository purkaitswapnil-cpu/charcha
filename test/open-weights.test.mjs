import test from 'node:test';
import assert from 'node:assert/strict';
import { callGeminiJson } from '../lib/flow/scriptwriter.mjs';
import { localModels } from '../lib/flow/open-weights.mjs';
const image = { inline_data: { mime_type: 'image/jpeg', data: 'QQ==' } };
const parts = [
  { text: 'Product' },
  image,
  { text: 'Second' },
  { inlineData: { mimeType: 'image/png', data: 'Qg==' } },
];
const video = { inline_data: { mime_type: 'video/mp4', data: 'Qw==' } };
function mock(t, status, reply) {
  const seen = [],
    waits = [],
    logs = [];
  const env = {
    FLOW_LOCAL_QWEN: 'qwen3.5:9b',
    FLOW_LOCAL_NEMOTRON: '1',
    FLOW_OMNI_VIDEO_AUDIO: '0',
    MODAL_LLM_URL: 'https://legacy.invalid',
  };
  for (const [key, val] of Object.entries(env)) {
    const old = process.env[key];
    process.env[key] = val;
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
  }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    seen.push({ url, options });
    if (url.startsWith('https://test.invalid'))
      return Response.json({ error: { message: 'busy' } }, { status });
    return reply(url, JSON.parse(options.body));
  });
  return {
    seen,
    waits,
    logs,
    opts: {
      cfg: { geminiApiKey: 'fixture-secret', geminiBaseUrl: 'https://test.invalid' },
      boardProgress: (m) => logs.push(m),
      wait: async (n) => waits.push(n),
    },
  };
}
for (const status of [503, 429])
  test(`HTTP ${status}: Qwen gets both photos before backoff`, async (t) => {
    const { seen, opts, waits } = mock(t, status, () =>
      Response.json({ done: true, message: { content: '{"ok":true}' } }),
    );
    assert.deepEqual(await callGeminiJson(parts, opts), { ok: true });
    assert.equal(seen.length, 2);
    assert.deepEqual(waits, []);
    const local = seen[1];
    assert.equal(local.url, 'http://127.0.0.1:11434/api/chat');
    assert.doesNotMatch(JSON.stringify(local), /fixture-secret/);
    assert.deepEqual(JSON.parse(local.options.body).messages[1].images, ['QQ==', 'Qg==']);
  });
const omni = () =>
  Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"ok":true}' } }] });
test('malformed local JSON routes to Omni, preserving order', async (t) => {
  const { seen, opts } = mock(t, 503, (url) =>
    url.endsWith('/chat') ? Response.json({ done: true, message: { content: 'invalid' } }) : omni(),
  );
  assert.deepEqual(await callGeminiJson(parts, opts), { ok: true });
  assert.deepEqual(
    JSON.parse(seen[2].options.body).messages[1].content.map((x) => x.type),
    ['text', 'image_url', 'text', 'image_url'],
  );
});
test('no media dropped to text-only fallback; Omni needs explicit audio permission', async (t) => {
  const { seen, opts } = mock(t, 503, omni);
  delete opts.boardProgress;
  await assert.rejects(callGeminiJson([...parts, video], opts), /503/);
  assert.equal(seen.length, 2);
  process.env.FLOW_OMNI_VIDEO_AUDIO = '1';
  assert.deepEqual(await callGeminiJson([...parts, video], opts), { ok: true });
  const body = JSON.parse(seen.at(-1).options.body);
  assert.equal(body.mm_processor_kwargs.use_audio_in_video, true);
  assert.equal(body.messages[1].content.at(-1).video_url.url, 'data:video/mp4;base64,Qw==');
});
test('local failure preserves recovery budget and does not repeat local calls', async (t) => {
  const { seen, opts, waits } = mock(t, 503, () => Response.json({}, { status: 503 }));
  await assert.rejects(callGeminiJson(parts, opts), { code: 'GEMINI_BUSY' });
  assert.equal(seen.length, 9);
  assert.equal(
    waits.reduce((a, b) => a + b),
    3600000,
  );
});
test('no fallback on credentials or unsupported media', async (t) => {
  const { seen, opts } = mock(t, 403, omni);
  await assert.rejects(callGeminiJson(parts, opts), /403/);
  assert.equal(seen.length, 1);
  assert.deepEqual(localModels(parts, {}), []);
  assert.deepEqual(localModels([{ inlineData: { mimeType: 'audio/wav', data: 'AA==' } }]), []);
});
test('unusable storyboard schema cannot enter a saved checkpoint', async (t) => {
  const { opts } = mock(t, 503, () =>
    Response.json({ done: true, message: { content: '{"usable":true}' } }),
  );
  opts.boardBudget = { remainingMs: 0 };
  await assert.rejects(callGeminiJson([{ text: 'Inspect actual photos FIRST' }, image], opts), {
    code: 'GEMINI_BUSY',
  });
});
test('parseAnswer extracts JSON wrapped in think tags or prose', async () => {
  const { parseAnswer } = await import('../lib/flow/open-weights.mjs');
  const wrapped = '<think>planning beats</think>\nHere is the JSON:\n```json\n{"ok":true,"title":"Blue"}\n```\nHope this helps!';
  assert.deepEqual(await parseAnswer(wrapped, [], false), { ok: true, title: 'Blue' });
  await assert.rejects(parseAnswer('no json here', [], false), /Invalid local JSON/);
});
