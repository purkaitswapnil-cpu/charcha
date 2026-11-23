// Real photos and clips of the pieces. A piece with one stops using its 3D stand-in, everywhere.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DATA, borrow, ffmpeg } from './paths.mjs';
import { liftPhoto } from './lift.mjs';
import { files } from '../web/shared/doc.js';

export const REAL = path.join(DATA, 'real');
const CLIP = /\.(mp4|mov|m4v|webm|3gp|mkv|avi)$/i;

const about = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
/** { slug: [{ src, clip, poster, lift, why }] }, photos first, in the order they were added. lift: the piece on its own, off its sheet. */
export function list() {
  if (!fs.existsSync(REAL)) return {};
  const out = {};
  for (const slug of fs.readdirSync(REAL)) {
    const dir = path.join(REAL, slug);
    if (!fs.statSync(dir).isDirectory()) continue;
    const files = fs.readdirSync(dir).sort();
    const at = (f) => `/real/${slug}/${f}`;
    const media = [
      ...files.filter((f) => /\.jpg$/.test(f) && !/\.(poster|lift)\.jpg$/.test(f)).map((f) => {
        const { box, why } = about(path.join(dir, f.replace(/\.jpg$/, '.json')));
        const l = f.replace(/\.jpg$/, '.lift.jpg');
        return { src: at(f), clip: false, ...(box && files.includes(l) ? { lift: { src: at(l), box } } : why ? { why } : {}) };
      }),
      ...files.filter((f) => /\.mp4$/.test(f)).map((f) => ({ src: at(f), clip: true, poster: at(f.replace(/\.mp4$/, '.poster.jpg')) })),
    ];
    if (media.length) out[slug] = media;
  }
  return out;
}

const run = (args) => new Promise((ok, no) => {
  const p = spawn(ffmpeg(), ['-y', '-loglevel', 'error', ...args], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', (x) => (err += x));
  p.on('error', no);
  p.on('close', (c) => (c === 0 ? ok() : no(new Error(err.trim().split('\n').pop()))));
});

/** Keeps an uploaded file as a piece's own, turned upright and sized for posts. */
export async function add(slug, file, name) {
  const dir = path.join(REAL, slug);
  fs.mkdirSync(dir, { recursive: true });
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const made = [];
  const to = (f) => { const p = path.join(dir, f); made.push(p); return p; };
  try {
    if (CLIP.test(name)) {
      if (!ffmpeg()) throw new Error('ffmpeg wasn’t found');
      const out = to(`${id}.mp4`);
      await run(['-i', file, '-t', '40', '-vf', "scale='min(1080,iw)':-2,fps=30", '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-g', '10', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
      await run(['-ss', '0.4', '-i', out, '-frames:v', '1', '-q:v', '2', to(`${id}.poster.jpg`)]).catch(() => run(['-i', out, '-frames:v', '1', '-q:v', '2', path.join(dir, `${id}.poster.jpg`)]));
    } else {
      const sharp = borrow('sharp');
      if (!sharp) throw new Error('sharp wasn’t found in the site’s node_modules');
      await sharp(file).rotate().resize({ width: 2160, height: 2880, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 92 }).toFile(to(`${id}.jpg`));
      const l = await liftPhoto(sharp, path.join(dir, `${id}.jpg`)).catch(() => ({ why: 'busy' }));
      if (l.jpg) fs.writeFileSync(to(`${id}.lift.jpg`), l.jpg);
      fs.writeFileSync(to(`${id}.json`), JSON.stringify(l.jpg ? { box: l.box } : { why: l.why }));
    }
  } catch (e) {
    for (const p of made) fs.rmSync(p, { force: true });
    if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
    throw new Error(/heif|heic|unsupported image|bad seek/i.test(`${e.message}${name}`) ? 'That photo type can’t be read. Save it as JPG first' : `Couldn’t read ${name}`);
  }
  return list()[slug];
}

export function remove(slug, src) {
  const f = path.basename(src);
  const dir = path.join(REAL, path.basename(slug));
  fs.rmSync(path.join(dir, f), { force: true });
  if (/\.jpg$/.test(f)) for (const x of ['.lift.jpg', '.json']) fs.rmSync(path.join(dir, f.replace(/\.jpg$/, x)), { force: true });
  if (/\.mp4$/.test(f)) fs.rmSync(path.join(dir, f.replace(/\.mp4$/, '.poster.jpg')), { force: true });
  if (fs.existsSync(dir) && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
}

/** Is anything in it still a stand-in? The model's photos were made with stand-ins too, and so are studio shots of one. */
export const dummy = (spec, real) => spec.ai || spec.slugs.some((x) => !real[x]?.length) || files(spec.doc).some((f) => f.startsWith('/w/') || (f.startsWith('/shots/') && !/-real\.jpg$/.test(f)));
