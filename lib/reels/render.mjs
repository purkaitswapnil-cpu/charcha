// Makes product reels: a hidden Chrome draws and encodes each recipe on the graphics chip (web/reels/engine.js), and
// ffmpeg puts the music under it. Nothing is served on a port: the page's files are handed over by Playwright.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { DATA, OUT, ROOT, borrow, ffmpeg } from '../paths.mjs';
import { CUT, catalog, cutOf } from './products.mjs';
import { prepare } from './music.mjs';
import { SCENES, info as sceneInfo } from './scene3d.mjs';

export const REELS = path.join(OUT, 'reels');
const ORIGIN = 'http://localhost:48590';
const ROOTS = { '/web/': path.join(ROOT, 'web'), '/cut/': CUT, '/new/': path.join(DATA, 'new'), '/scenes/': SCENES };
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json', '.bin': 'application/octet-stream' };

let browser = null, page = null, how = null;
const sinks = new Map();

async function handle(route) {
  const req = route.request(), url = new URL(req.url());
  if (req.method() === 'POST' && url.pathname.startsWith('/__out/')) {
    const [, , job, name] = url.pathname.split('/');
    sinks.get(job)?.set(name, req.postDataBuffer());
    return route.fulfill({ status: 204 });
  }
  const p = decodeURIComponent(url.pathname), root = Object.keys(ROOTS).find((r) => p.startsWith(r));
  const file = root && path.join(ROOTS[root], p.slice(root.length));
  if (!file || !file.startsWith(ROOTS[root]) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'not found' });
  return route.fulfill({ status: 200, contentType: TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', body: fs.readFileSync(file) });
}

/** Opens the drawing page: Chrome with the graphics chip, else Edge, else Playwright's own (much slower). */
export async function open() {
  if (page && !page.isClosed()) return page;
  const pw = borrow('playwright');
  if (!pw) throw new Error('Playwright isn’t installed (it comes from the Winniee site’s node_modules)');
  const gpu = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'];
  let last;
  for (const opt of [{ channel: 'chrome', args: gpu }, { channel: 'msedge', args: gpu }, { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }]) {
    try { browser = await pw.chromium.launch({ headless: true, ...opt }); how = opt.channel ?? 'chromium'; break; } catch (e) { last = e; }
  }
  if (!browser) throw new Error(`No browser to draw with: ${String(last?.message).split('\n')[0]}`);
  page = await browser.newPage({ viewport: { width: 540, height: 960 } });
  page.on('pageerror', (e) => console.error('[reels page]', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('[reels page]', m.text().slice(0, 300)); });
  await page.route(`${ORIGIN}/**`, handle);
  await page.goto(`${ORIGIN}/web/reels/page.html`);
  await page.waitForFunction(() => window.ready === true, null, { timeout: 60000 });
  return page;
}
export const browserName = () => how;
export async function close() { const b = browser; browser = page = null; await b?.close().catch(() => {}); }

/** What the page needs to find a recipe's products. */
export function assetsFor(recipe) {
  const all = new Map(catalog().map((p) => [p.id, p])), products = {};
  for (const id of recipe.products) {
    const p = all.get(id);
    if (!p) throw new Error(`No product ${id}`);
    const c = cutOf(p);
    if (!c || c.why) throw new Error(`${id} isn’t cut out yet (node lib/reels/cli.mjs cut ${id})`);
    const { png, shade, ...meta } = c;
    void shade;
    products[id] = { id, png: `/cut/${path.basename(png)}?${meta.from}`, photo: `/new/${path.relative(path.join(DATA, 'new'), p.photo).split(path.sep).join('/')}`, meta };
  }
  // The phone photos made into 3D sets.
  const scenes = {};
  for (const s of recipe.shots) for (const L of s.layers ?? []) {
    if (L.type !== 'scene3d' || scenes[L.scene]) continue;
    const i = sceneInfo(L.scene);
    if (!i) throw new Error(`The photo ${L.scene} isn’t ready yet (node lib/reels/cli.mjs photos)`);
    const at = (f) => `/scenes/${L.scene}/${f}?${i.ms}`;
    scenes[L.scene] = { image: at('image.jpg'), fg: at('fg.png'), bg: at('bg.jpg'), depth: at('depth.bin'), bgdepth: at('bgdepth.bin'), info: i };
  }
  return { products, scenes, base: '' };
}

const exec = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { windowsHide: true, maxBuffer: 16 << 20 }, (e, out, err) => (e ? no(new Error(String(err || e.message).trim().split('\n').slice(-2).join(' '))) : ok(out))));

/** Where a recipe's files go: out/reels/<first product>/<recipe id>.mp4 (and .jpg, .json). */
export const fileOf = (recipe) => path.join(REELS, recipe.products[0], `${recipe.id.replace(/[^\w.-]+/g, '_')}.mp4`);

/**
 * Makes one reel. Returns { file, cover, seconds, ms: { draw, music, mux }, frames, hardware }.
 * The recipe is kept beside it, so it can be changed and made again.
 */
export async function render(recipe, { file = fileOf(recipe), onProgress } = {}) {
  const p = await open(), job = crypto.randomBytes(6).toString('hex'), got = new Map();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-'));
  sinks.set(job, got);
  const t0 = Date.now();
  try {
    const seconds = recipe.shots.reduce((s, x) => s + (x.beats ?? 4), 0) * (60 / (recipe.bpm || 110));
    const music = prepare(recipe.music, seconds, tmp).catch((e) => { console.error('[music]', e.message); return null; });
    onProgress?.(0);
    const info = await p.evaluate(([r, a, j]) => window.render(r, a, j), [recipe, assetsFor(recipe), job]);
    const t1 = Date.now(), wav = await music, t2 = Date.now();
    const video = got.get('video.h264'), cover = got.get('cover.jpg');
    if (!video?.length) throw new Error('The page sent no video');
    const h264 = path.join(tmp, 'video.h264');
    fs.writeFileSync(h264, video);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const fps = recipe.fps ?? 30, fade = Math.max(0, info.seconds - 1.0).toFixed(2);
    await exec(ffmpeg(), [
      '-y', '-v', 'error', '-framerate', String(fps), '-f', 'h264', '-i', h264, ...(wav ? ['-i', wav.wav] : []),
      '-map', '0:v', ...(wav ? ['-map', '1:a', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-af', `afade=t=in:d=0.08,afade=t=out:st=${fade}:d=1.0`] : []),
      '-c:v', 'copy', '-t', info.seconds.toFixed(3), '-movflags', '+faststart', file,
    ]);
    if (cover) fs.writeFileSync(file.replace(/\.mp4$/, '.jpg'), cover);
    fs.writeFileSync(file.replace(/\.mp4$/, '.json'), JSON.stringify(recipe, null, 1));
    return { file, cover: file.replace(/\.mp4$/, '.jpg'), seconds: +info.seconds.toFixed(2), frames: info.frames, hardware: info.hardware, music: Boolean(wav), ms: { draw: t1 - t0, music: Math.max(0, t2 - t1), mux: Date.now() - t2 } };
  } finally {
    sinks.delete(job);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Pictures at moments of a recipe (JPEG buffers), without making the video. */
export async function stills(recipe, times) {
  const p = await open(), job = crypto.randomBytes(6).toString('hex'), got = new Map();
  sinks.set(job, got);
  try {
    await p.evaluate(([r, a, j, t]) => window.stills(r, a, j, t), [recipe, assetsFor(recipe), job, times]);
    return times.map((_, i) => got.get(`still-${i}.jpg`));
  } finally { sinks.delete(job); }
}
