// Real photos and clips of the pieces. A piece with one stops using its 3D stand-in, everywhere.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DATA, borrow, ffmpeg } from './paths.mjs';
import * as nobg from './nobg.mjs';
import { files, usesModel } from '../web/shared/doc.js';

export const REAL = path.join(DATA, 'real');
const CLIP = /\.(mp4|mov|m4v|webm|3gp|mkv|avi)$/i;

const NONE = { live: [], piece: () => null };
/** What a photo's cut-out came to: { cut } when it's plainly one piece on a ground, { why } when it's used whole. */
function cutOf(src) {
  const c = nobg.look(src, NONE);
  return !c ? {} : c.why ? { why: c.why } : c.sure ? { cut: c } : { why: 'scene' };
}
/** { slug: [{ src, clip, poster, cut, why }] }, photos first, in the order they were added. cut: the piece without its background. */
export function list() {
  if (!fs.existsSync(REAL)) return {};
  const out = {};
  for (const slug of fs.readdirSync(REAL)) {
    const dir = path.join(REAL, slug);
    if (!fs.statSync(dir).isDirectory()) continue;
    const files = fs.readdirSync(dir).sort();
    const at = (f) => `/real/${slug}/${f}`;
    const media = [
      ...files.filter((f) => /\.jpg$/.test(f) && !/\.poster\.jpg$/.test(f)).map((f) => ({ src: at(f), clip: false, ...cutOf(at(f)) })),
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

/** Keeps an uploaded file as a piece's own, turned upright and sized for posts. Returns its address. */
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
    }
  } catch (e) {
    for (const p of made) fs.rmSync(p, { force: true });
    if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
    throw new Error(/heif|heic|unsupported image|bad seek/i.test(`${e.message}${name}`) ? 'That photo type can’t be read. Save it as JPG first' : `Couldn’t read ${name}`);
  }
  return `/real/${slug}/${path.basename(made[0])}`;
}

export function remove(slug, src) {
  const f = path.basename(src);
  const dir = path.join(REAL, path.basename(slug));
  fs.rmSync(path.join(dir, f), { force: true });
  nobg.remove(`/real/${path.basename(slug)}/${f}`);
  if (/\.mp4$/.test(f)) fs.rmSync(path.join(dir, f.replace(/\.mp4$/, '.poster.jpg')), { force: true });
  if (fs.existsSync(dir) && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
}

/**
 * What may not go out at all: a piece without real photos, unless it's one of the owner's designs, whose AI pictures go out
 * with the AI label (the owner's choice, 28 Dec 2026). So: 3D stand-ins, and screenshots of someone else's piece.
 */
export function held(spec, d) {
  const mine = (s) => d.piece(s)?.design && d.piece(s).pictures !== 'reference', real = (s) => d.real?.[s]?.length;
  if (spec.slugs.some((s) => !real(s) && !mine(s))) return true;
  // The model's own photos were made with stand-ins too.
  if (usesModel(spec.doc) && spec.slugs.some((s) => !mine(s))) return true;
  return files(spec.doc).some((f) => {
    if (f.startsWith('/w/images/products/')) return true;
    if (f.startsWith('/designs/')) return !mine(f.split('/')[2]);
    if (!f.startsWith('/shots/') || /-real\.jpg$/.test(f)) return false;
    // A studio photo is named after its piece.
    const of = d.products.filter((p) => f.startsWith(`/shots/${p.slug}-`)).sort((a, b) => b.slug.length - a.slug.length)[0];
    return !of || !mine(of.slug);
  });
}
