// Which part of a photo is the product: asks the cut-out model (lib/mask-child.mjs), all on this laptop.
import fs from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DATA, ROOT } from './paths.mjs';

export const MODELS = path.join(DATA, 'models');
const SLIM = path.join(MODELS, 'cutout.onnx'), FULL = path.join(MODELS, 'birefnet_lite_fp16.onnx');
const here = path.dirname(fileURLToPath(import.meta.url));
/** Is there a model and something to run it with? */
export const ready = () => (fs.existsSync(SLIM) || fs.existsSync(FULL)) && fs.existsSync(path.join(ROOT, 'node_modules/onnxruntime-node/package.json'));

let child = null, rest = null, n = 0;
const waiting = new Map();
function stop() {
  clearTimeout(rest);
  const c = child;
  child = null;
  c?.kill();
}
function start() {
  if (child) return child;
  child = fork(path.join(here, 'mask-child.mjs'), [], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  const me = child;
  child.on('message', (m) => {
    const w = waiting.get(m.id);
    waiting.delete(m.id);
    if (m.error) w?.no(new Error(m.error)); else w?.ok(Buffer.from(m.mask));
  });
  child.on('exit', () => {
    if (child === me) child = null;
    for (const [id, w] of waiting) if (w.child === me) { waiting.delete(id); w.no(new Error('The cut-out engine stopped')); }
  });
  return child;
}
/** A mask (1024 × 1024, 0–255) for 1024 × 1024 RGB. Null without the model. */
export async function mask(px) {
  if (!ready()) return null;
  if (!fs.existsSync(SLIM)) (await import('./slim.mjs')).slim(FULL, SLIM);
  clearTimeout(rest);
  const c = start(), id = ++n;
  try {
    return await new Promise((ok, no) => {
      const late = setTimeout(() => { waiting.delete(id); stop(); no(new Error('The cut-out engine took too long')); }, 240000);
      const done = (f) => (v) => { clearTimeout(late); f(v); };
      waiting.set(id, { ok: done(ok), no: done(no), child: c });
      c.send({ id, model: SLIM, px });
    });
  } finally {
    // Its memory goes back soon after the last photo.
    if (!waiting.size) { clearTimeout(rest); rest = setTimeout(stop, 40000); rest.unref?.(); }
  }
}
export const close = stop;
