// Makes the files: pictures and reels, drawn by a hidden browser and encoded with ffmpeg. One job at a time.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { OUT, PORT, ROOT, WINNIEE, borrow, browserOptions, ffmpeg, python, soundfont } from './paths.mjs';
import { build } from '../web/shared/formats.js';
import { hash } from '../web/shared/data.js';

/* ------------------------------ browser ------------------------------ */

let browser = null;
let page = null;
let closing = null;
export const status = { browser: null, gpu: false };

async function stage() {
  clearTimeout(closing);
  if (page && !page.isClosed()) return page;
  const playwright = borrow('playwright');
  if (!playwright) throw new Error('Playwright isn’t installed (it comes from the Winniee site’s node_modules)');
  let last;
  for (const opt of browserOptions()) {
    try {
      browser = await playwright.chromium.launch({ headless: true, ...opt });
      status.browser = opt.channel ?? 'chromium';
      status.gpu = opt.args.includes('--enable-gpu');
      break;
    } catch (e) {
      last = e;
    }
  }
  if (!browser) throw new Error(`No browser to draw with: ${String(last?.message).split('\n')[0]}`);
  page = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
  page.on('pageerror', (e) => console.error('[stage]', e.message));
  await page.goto(`http://127.0.0.1:${PORT}/stage.html`);
  await page.waitForFunction(() => window.ready === true, null, { timeout: 60000 });
  return page;
}

export async function closeBrowser() {
  clearTimeout(closing);
  const b = browser;
  browser = page = null;
  await b?.close().catch(() => {});
}
const rest = () => {
  clearTimeout(closing);
  closing = setTimeout(closeBrowser, 120000);
  closing.unref?.();
};

/* ------------------------------ queue ------------------------------ */

let chain = Promise.resolve();
function queue(fn) {
  const run = chain.then(fn, fn);
  chain = run.then(rest, rest);
  return run;
}

/* ------------------------------ music ------------------------------ */

/** The reel's music: what was chosen, or the best-suited style that differs from reel to reel. */
export function musicFor(item, d) {
  if (item.music === 'none') return null;
  if (item.music?.style && d.music[item.music.style]) return item.music;
  const want = { find: ['gift', 'romantic'], show: ['botanical', 'translucent', 'statement'], play: ['playful', 'bright'], help: ['tender', 'everyday'] };
  const spec = build(item, d, { orders: 'closed' });
  const tags = new Set([...(want[item.format] ?? []), ...spec.slugs.flatMap((s) => d.piece(s).styles), ...(want.find)]);
  const ranked = Object.entries(d.music).map(([style, m]) => ({ style, s: m.tags.filter((t) => tags.has(t)).length + (hash(item.id + style) % 100) / 25 })).sort((a, b) => b.s - a.s);
  return { style: ranked[0].style, seed: hash(item.id) % 100000 };
}

function run(cmd, args, opt = {}) {
  return new Promise((ok, no) => {
    const c = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, ...opt });
    let err = '';
    c.stderr.on('data', (x) => (err += x));
    c.on('error', no);
    c.on('close', (code) => (code === 0 ? ok() : no(new Error(err.trim().split('\n').slice(-2).join(' ') || `${cmd} ${code}`))));
  });
}

/** Composes a track with the site's own music engine. Returns a WAV path, or null if it can't. */
async function compose({ style, seed }, seconds, dir) {
  const sf = soundfont();
  if (!sf) return null;
  const out = path.join(dir, 'music.wav');
  await run(python(), ['scripts/social/music/composer.py', 'render', '--style', style, '--seed', String(seed), '--seconds', seconds.toFixed(2), '--out', out, '--soundfont', sf], { cwd: WINNIEE, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  return out;
}

/* ------------------------------ frames ------------------------------ */

const jobs = new Map();
/** A frame from the stage page, passed on to ffmpeg in order. */
export function takeFrame(id, req, res) {
  const job = jobs.get(id);
  if (!job) return void res.writeHead(404).end();
  const parts = [];
  req.on('data', (x) => parts.push(x));
  req.on('end', () => {
    job.n++;
    job.onFrame?.(job.n);
    const ok = job.stdin.write(Buffer.concat(parts));
    const done = () => res.writeHead(204).end();
    if (ok) done(); else job.stdin.once('drain', done);
  });
}

/* ------------------------------ making ------------------------------ */

const DRAW = crypto.createHash('sha1').update(['web/engine/layers.js', 'web/engine/draw.js', 'web/engine/frame.js', 'web/engine/stage3d.js', 'web/engine/studio3d.js', 'web/engine/art.js', 'web/engine/gl.js', 'web/engine/type.js', 'web/shared/styles.js', 'web/shared/poses.js', 'lib/cutout.mjs'].map((f) => fs.readFileSync(path.join(ROOT, f))).join('')).digest('hex').slice(0, 8);
/** Changes when anything that affects the files changes. */
export const stamp = (item, d, settings) => {
  const s = build(item, d, settings);
  const real = Object.fromEntries(s.slugs.filter((x) => d.real?.[x]).map((x) => [x, d.real[x]]));
  // A design's pictures, redrawn, make it again.
  for (const x of s.slugs) if (d.piece(x)?.design) real[`design:${x}`] = d.piece(x).pics?.stamp ?? '';
  return crypto.createHash('sha1').update(JSON.stringify([s.doc, s.words, s.kind, item.kind === 'reel' ? musicFor(item, d) : 0, DRAW, real, d.look ?? {}, (d.fonts ?? []).map((f) => f.family)])).digest('hex').slice(0, 12);
};
export const dirOf = (item) => path.join(OUT, item.id.replace(/[^a-z0-9-]/gi, '_'));
export const isMade = (item, d, settings) => Boolean(item.made && item.made.stamp === stamp(item, d, settings) && item.made.files.every((f) => fs.existsSync(path.join(dirOf(item), f))));

/** Makes an item's files. Returns { stamp, files, cover, seconds }. */
export function make(item, d, settings, onProgress = () => {}) {
  return queue(async () => {
    const spec = build(item, d, settings);
    const st = stamp(item, d, settings);
    const dir = dirOf(item);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const p = await stage();
    const write = (name, b64) => fs.writeFileSync(path.join(dir, name), Buffer.from(b64, 'base64'));
    fs.writeFileSync(path.join(dir, 'caption.txt'), `${spec.caption}\n`);
    if (item.kind !== 'reel') {
      const imgs = await p.evaluate((x) => window.stills(x), spec.doc);
      const files = imgs.map((b, i) => `${i + 1}.jpg`);
      imgs.forEach((b, i) => write(files[i], b));
      onProgress(1);
      return { stamp: st, files, cover: files[0] };
    }
    const bin = ffmpeg();
    if (!bin) throw new Error('ffmpeg wasn’t found');
    const music = musicFor(item, d);
    const bpm = music ? d.music[music.style].bpm : 104;
    const beats = spec.doc.scenes.reduce((n, s) => n + (s.beats ?? 4), 0);
    const seconds = (beats * 60) / bpm;
    onProgress(0.02);
    const wav = music ? await compose(music, seconds + 0.6, dir).catch((e) => { console.error('[music]', e.message); return null; }) : null;
    onProgress(0.12);
    write('cover.jpg', await p.evaluate((x) => window.cover(x), spec.doc));
    const id = crypto.randomBytes(8).toString('hex');
    const out = path.join(dir, 'reel.mp4');
    const fade = Math.max(0, seconds - 1.1).toFixed(2);
    const enc = spawn(bin, [
      '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', 'pipe:0', ...(wav ? ['-i', wav] : []),
      '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-profile:v', 'high', '-r', '30', '-g', '60',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      ...(wav ? ['-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-af', `afade=t=in:d=0.2,afade=t=out:st=${fade}:d=1.1`] : []),
      '-t', seconds.toFixed(3), '-movflags', '+faststart', out,
    ], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    let err = '';
    enc.stderr.on('data', (x) => (err += x));
    enc.stdin.on('error', () => {});
    const ended = new Promise((ok, no) => { enc.on('close', (c) => (c === 0 ? ok() : no(new Error(err.trim().split('\n').pop() || `ffmpeg ${c}`)))); enc.on('error', no); });
    const total = Math.round(seconds * 30);
    jobs.set(id, { stdin: enc.stdin, n: 0, onFrame: (n) => onProgress(0.14 + 0.82 * (n / total)) });
    try {
      await p.evaluate(([x, b, j]) => window.reel(x, b, j), [spec.doc, bpm, id]);
    } catch (e) {
      enc.kill();
      throw e;
    } finally {
      jobs.delete(id);
      enc.stdin.end();
    }
    await ended;
    if (wav) fs.rmSync(wav, { force: true });
    onProgress(1);
    return { stamp: st, files: ['reel.mp4', 'cover.jpg'], cover: 'cover.jpg', seconds: +seconds.toFixed(1), music: wav ? music.style : null };
  });
}

/** Pictures from a list of specs (ads), without an item. Returns JPEG buffers per spec. */
export function pictures(specs) {
  return queue(async () => {
    const p = await stage();
    const out = [];
    for (const s of specs) out.push(Buffer.from((await p.evaluate((x) => window.stills(x, 0), s.doc))[0], 'base64'));
    return out;
  });
}

/** Cloths and papers that can go behind things. */
export const CLOTHS = ['ivory', 'stone', 'blush', 'roseSilk', 'maroonSilk', 'handloomPlain', 'handloomIvory', 'linenStone'];
export const cloth = (name) => queue(async () => Buffer.from(await (await stage()).evaluate((x) => window.cloth(x), name), 'base64'));

/** A photo with nothing behind it: { b, t, s (PNG), w, h, box, top }. */
export function photoMatte(o) {
  return queue(async () => {
    const m = await (await stage()).evaluate((x) => window.photoMatte(x), o);
    if (!m) throw new Error('Nothing in the picture');
    const png = (u) => Buffer.from(u.split(',')[1], 'base64');
    return { ...m, b: png(m.b), t: png(m.t), s: png(m.s) };
  });
}
/** A photo from a 3D model. */
export function photoShoot(o) {
  return queue(async () => Buffer.from(await (await stage()).evaluate((x) => window.photoShoot(x), o), 'base64'));
}
