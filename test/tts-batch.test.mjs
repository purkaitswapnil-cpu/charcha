import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ffmpeg } from '../lib/paths.mjs';
import { splitBatchedVoiceover, synthesizeHindiLines } from '../lib/flow/tts.mjs';

function makeBatchedWav(outPath, segments) {
  const bin = ffmpeg();
  const filters = [];
  const inputs = [];
  segments.forEach((seg, i) => {
    if (seg.type === 'tone') {
      inputs.push('-f', 'lavfi', '-i', `sine=frequency=${seg.freq || 330}:duration=${seg.dur}`);
      filters.push(`[${i}:a]volume=0.35,aresample=24000[a${i}]`);
    } else {
      inputs.push('-f', 'lavfi', '-i', `anullsrc=r=24000:cl=mono:d=${seg.dur}`);
      filters.push(`[${i}:a]aresample=24000[a${i}]`);
    }
  });
  const labels = segments.map((_, i) => `[a${i}]`).join('');
  filters.push(`${labels}concat=n=${segments.length}:v=0:a=1[out]`);
  execFileSync(bin, ['-v', 'error', '-y', ...inputs, '-filter_complex', filters.join(';'), '-map', '[out]', '-ar', '24000', '-ac', '1', outPath]);
  return outPath;
}

test('splitBatchedVoiceover splits 4 beats on the 3 longest pauses even with an internal breath pause', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-tts-batch-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const batchPath = makeBatchedWav(path.join(root, 'batch.wav'), [
    { type: 'silence', dur: 0.2 },
    { type: 'tone', dur: 2.0, freq: 300 },
    { type: 'silence', dur: 1.1 },
    { type: 'tone', dur: 1.2, freq: 340 },
    { type: 'silence', dur: 0.28 }, // short breath inside beat 2 — should NOT split here
    { type: 'tone', dur: 1.0, freq: 360 },
    { type: 'silence', dur: 1.15 },
    { type: 'tone', dur: 2.4, freq: 400 },
    { type: 'silence', dur: 1.05 },
    { type: 'tone', dur: 1.8, freq: 440 },
    { type: 'silence', dur: 0.2 },
  ]);

  const outPaths = [0, 1, 2, 3].map((i) => path.join(root, `vo-${i}.wav`));
  const res = await splitBatchedVoiceover(batchPath, 4, outPaths);
  assert.equal(res.ok, true, res.reason);
  for (const p of outPaths) {
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 4000);
  }
});

test('splitBatchedVoiceover reports failure cleanly when audio has no pauses', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-tts-nopause-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const batchPath = makeBatchedWav(path.join(root, 'continuous.wav'), [{ type: 'tone', dur: 6.0, freq: 330 }]);
  const outPaths = [0, 1, 2, 3].map((i) => path.join(root, `vo-${i}.wav`));
  const res = await splitBatchedVoiceover(batchPath, 4, outPaths);
  assert.equal(res.ok, false);
});

test('synthesizeHindiLines batches 4 Gemini beats into 1 API call and cleans up batch temp file', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-tts-onecall-'));
  const prevAllow = process.env.FLOW_ALLOW_PAID_API;
  process.env.FLOW_ALLOW_PAID_API = '1';
  t.after(() => {
    if (prevAllow === undefined) delete process.env.FLOW_ALLOW_PAID_API;
    else process.env.FLOW_ALLOW_PAID_API = prevAllow;
    fs.rmSync(root, { recursive: true, force: true });
  });

  const batchWav = makeBatchedWav(path.join(root, 'fixture.wav'), [
    { type: 'tone', dur: 1.8, freq: 300 },
    { type: 'silence', dur: 1.1 },
    { type: 'tone', dur: 2.0, freq: 340 },
    { type: 'silence', dur: 1.1 },
    { type: 'tone', dur: 2.2, freq: 380 },
    { type: 'silence', dur: 1.1 },
    { type: 'tone', dur: 1.9, freq: 420 },
  ]);
  const wavB64 = fs.readFileSync(batchWav).toString('base64');

  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return Response.json({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: wavB64 } }] } }],
    });
  });

  const outDir = path.join(root, 'audio');
  const beats = [
    { lineHindi: 'एक छोटा सा तोहफ़ा।' },
    { lineHindi: 'बोली, फूल चाहिए।' },
    { lineHindi: 'खोलते ही चुप हो गई।' },
    { lineHindi: 'अब रोज़ पहनती है।' },
  ];
  const files = await synthesizeHindiLines(beats, outDir, {
    providerOverride: 'gemini',
    cfg: { geminiApiKey: 'test-key-123456', geminiBaseUrl: 'https://example.invalid' },
  });

  assert.equal(calls, 1, 'All 4 beats should be synthesized in 1 Gemini TTS API call');
  assert.equal(files.length, 4);
  for (const f of files) assert.ok(fs.existsSync(f));
  assert.equal(fs.existsSync(path.join(outDir, 'vo-batch.wav')), false);
  assert.ok(fs.existsSync(path.join(outDir, 'voice.json')));
});
