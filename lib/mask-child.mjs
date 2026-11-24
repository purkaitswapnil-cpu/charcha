// Runs the cut-out model in a process of its own, so its memory goes back to the laptop when the work is done.
// In: { id, model, px } (1024 × 1024 RGB). Out: { id, mask } (1024 × 1024, 0–255) or { id, error }.
import { createRequire } from 'node:module';
import path from 'node:path';
import { ROOT } from './paths.mjs';

const ort = createRequire(path.join(ROOT, 'package.json'))('onnxruntime-node');
const N = 1024, MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
let session = null, on = '';
/** The graphics chip if it can, the processor if not (slower). */
async function open(model) {
  if (session) return session;
  let last;
  for (const ep of process.env.CHARCHA_CPU ? ['cpu'] : ['webgpu', 'cpu']) {
    try {
      const s = await ort.InferenceSession.create(model, { executionProviders: ep === 'cpu' ? ['cpu'] : [ep, 'cpu'], enableCpuMemArena: false, enableMemPattern: false, logSeverityLevel: 3 });
      on = ep;
      return (session = s);
    } catch (e) { last = e; }
  }
  throw last;
}
async function mask(model, px) {
  const x = new Float32Array(3 * N * N);
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) x[c * N * N + i] = (px[i * 3 + c] / 255 - MEAN[c]) / STD[c];
  const run = async () => {
    const s = await open(model);
    const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) });
    return r[s.outputNames[0]].data;
  };
  let y;
  try { y = await run(); } catch (e) {
    if (on !== 'webgpu') throw e;
    // The graphics chip gave up: the processor takes over.
    process.env.CHARCHA_CPU = '1';
    session = null;
    y = await run();
  }
  const out = Buffer.alloc(N * N);
  for (let i = 0; i < N * N; i++) out[i] = Math.round(255 / (1 + Math.exp(-y[i])));
  return out;
}

let line = Promise.resolve();
process.on('message', ({ id, model, px }) => {
  line = line.then(() => mask(model, px)).then((m) => process.send({ id, mask: m, on }), (e) => process.send({ id, error: String(e.message).slice(0, 300) }));
});
process.on('disconnect', () => process.exit(0));
