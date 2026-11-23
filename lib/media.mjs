// The owner's own pictures, clips and fonts, for use anywhere in a post.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DATA, borrow, ffmpeg } from './paths.mjs';

export const MEDIA = path.join(DATA, 'media');
export const FONTS = path.join(DATA, 'fonts');
export const CLOTH = path.join(DATA, 'cloth');
const CLIP = /\.(mp4|mov|m4v|webm|3gp|mkv|avi)$/i;
const FONT = /\.(ttf|otf|woff2?)$/i;

const files = (dir, re) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => re.test(f)) : []);
/** [{ src, clip, poster, at }], newest first. */
export const list = () => files(MEDIA, /\.(jpg|png|mp4)$/).filter((f) => !/\.poster\.jpg$/.test(f)).sort().reverse().map((f) => ({ src: `/media/${f}`, clip: /\.mp4$/.test(f), poster: /\.mp4$/.test(f) ? `/media/${f.replace(/\.mp4$/, '.poster.jpg')}` : undefined }));

const run = (args) => new Promise((ok, no) => {
  const p = spawn(ffmpeg(), ['-y', '-loglevel', 'error', ...args], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', (x) => (err += x));
  p.on('error', no);
  p.on('close', (c) => (c === 0 ? ok() : no(new Error(err.trim().split('\n').pop()))));
});
/** Keeps an uploaded picture (a see-through one stays so) or clip. Returns how to use it. */
export async function add(file, name) {
  fs.mkdirSync(MEDIA, { recursive: true });
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const at = (f) => path.join(MEDIA, f);
  try {
    if (CLIP.test(name)) {
      if (!ffmpeg()) throw new Error('ffmpeg wasn’t found');
      await run(['-i', file, '-t', '40', '-vf', "scale='min(1080,iw)':-2,fps=30", '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-g', '10', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', at(`${id}.mp4`)]);
      await run(['-i', at(`${id}.mp4`), '-frames:v', '1', '-q:v', '2', at(`${id}.poster.jpg`)]);
      return { src: `/media/${id}.mp4`, clip: true, poster: `/media/${id}.poster.jpg` };
    }
    const sharp = borrow('sharp');
    if (!sharp) throw new Error('sharp wasn’t found in the site’s node_modules');
    const img = sharp(file).rotate().resize({ width: 2160, height: 2880, fit: 'inside', withoutEnlargement: true });
    const { hasAlpha } = await sharp(file).metadata();
    const f = hasAlpha ? `${id}.png` : `${id}.jpg`;
    await (hasAlpha ? img.png() : img.jpeg({ quality: 92 })).toFile(at(f));
    return { src: `/media/${f}`, clip: false };
  } catch (e) {
    for (const x of [`${id}.mp4`, `${id}.poster.jpg`, `${id}.png`, `${id}.jpg`]) fs.rmSync(at(x), { force: true });
    throw new Error(/heif|heic|unsupported image|bad seek/i.test(`${e.message}${name}`) ? 'That photo type can’t be read. Save it as JPG first' : `Couldn’t read ${name}`);
  }
}
export function remove(src) {
  const f = path.basename(String(src));
  fs.rmSync(path.join(MEDIA, f), { force: true });
  if (/\.mp4$/.test(f)) fs.rmSync(path.join(MEDIA, f.replace(/\.mp4$/, '.poster.jpg')), { force: true });
}

/** Fonts the owner added: [{ family, src }]. */
export const fonts = () => files(FONTS, FONT).sort().map((f) => ({ family: f.replace(FONT, ''), src: `/fonts-own/${encodeURIComponent(f)}` }));
const MAGIC = ['00010000', '4f54544f', '774f4646', '774f4632', '74727565'];
export function addFont(file, name) {
  const ext = name.match(FONT)?.[0].toLowerCase();
  const head = fs.readFileSync(file).subarray(0, 4).toString('hex');
  if (!ext || !MAGIC.includes(head)) throw new Error('Not a font file');
  const family = path.basename(name).replace(FONT, '').replace(/[^\p{L}\p{N} _-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 50) || 'My font';
  fs.mkdirSync(FONTS, { recursive: true });
  fs.copyFileSync(file, path.join(FONTS, `${family}${ext}`));
  return family;
}
export function removeFont(family) {
  for (const f of files(FONTS, FONT)) if (f.replace(FONT, '') === family) fs.rmSync(path.join(FONTS, f), { force: true });
}
