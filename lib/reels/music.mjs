// Music for product reels, from three places:
//   composer: the Winniee site's own composer (its 12 styles × any seed, real sampled instruments, ours to use)
//   library:  your own tracks in data/reels/music/ (licensed by you: Meta Sound Collection, Pixabay, a paid library,
//             or made with an open model). Their beat is found once and kept beside them.
//   none:     silent, for adding a sound inside Instagram (business accounts get the Sound Collection there).
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { DATA, ROOT, WINNIEE, ffmpeg, python, soundfont } from '../paths.mjs';

export const LIB = path.join(DATA, 'reels', 'music');
const AUDIO = /\.(mp3|wav|m4a|aac|ogg|flac)$/i;

const run = (cmd, args, opt = {}) => new Promise((ok, no) => {
  execFile(cmd, args, { maxBuffer: 64 << 20, windowsHide: true, ...opt }, (e, out, err) => (e ? no(new Error(String(err || e.message).trim().split('\n').slice(-2).join(' '))) : ok(out)));
});

/** The composer's styles: { name: { bpm, mood, energy, tags } }, as the composer says (12 today). */
export const STYLES = {
  'sunny-pop': { bpm: 112, mood: 'happy', energy: 3, tags: ['everyday', 'launch', 'colourful', 'bright', 'earrings'] },
  'festive-dhol': { bpm: 120, mood: 'festive', energy: 3, tags: ['festive', 'diwali', 'indian-motif', 'statement'] },
  'tropical-kalimba': { bpm: 104, mood: 'playful', energy: 2, tags: ['summer', 'beaded', 'anklets', 'playful', 'multicolour'] },
  'indie-strum': { bpm: 116, mood: 'cheerful', energy: 3, tags: ['everyday', 'minimal', 'geometric', 'bright', 'modern'] },
  'santoor-sunrise': { bpm: 100, mood: 'uplifting', energy: 2, tags: ['botanical', 'necklaces', 'story', 'translucent'] },
  'sitar-funk': { bpm: 118, mood: 'groovy', energy: 3, tags: ['statement', 'indian-motif', 'marbled', 'sculptural'] },
  'bollywood-sparkle': { bpm: 108, mood: 'romantic', energy: 2, tags: ['gift', 'valentine', 'romantic', 'festive'] },
  'lofi-sunshine': { bpm: 90, mood: 'chill-happy', energy: 2, tags: ['everyday', 'marbled', 'chill', 'modern'] },
  'pizzicato-play': { bpm: 124, mood: 'playful', energy: 3, tags: ['beaded', 'anklets', 'colourful', 'playful', 'multicolour'] },
  'acoustic-love': { bpm: 96, mood: 'tender-happy', energy: 1, tags: ['gift', 'romantic', 'botanical', 'tender'] },
  'garden-party': { bpm: 110, mood: 'joyful', energy: 3, tags: ['launch', 'botanical', 'earrings', 'bright'] },
  'koto-breeze': { bpm: 102, mood: 'light', energy: 2, tags: ['translucent', 'minimal', 'dreamy', 'story'] },
};
const COMPOSER = () => path.join(WINNIEE, 'scripts/social/music/composer.py');
export const canCompose = () => Boolean(soundfont()) && fs.existsSync(COMPOSER());

/** Your own tracks, with their beat when it has been found: [{ file, name, bpm, beats, downbeats, starts, seconds }]. */
export function library() {
  if (!fs.existsSync(LIB)) return [];
  return fs.readdirSync(LIB).filter((f) => AUDIO.test(f)).map((f) => {
    const file = path.join(LIB, f);
    let beat = null;
    try { beat = JSON.parse(fs.readFileSync(`${file}.beats.json`, 'utf8')); } catch { /* not yet */ }
    return { file, name: f.replace(AUDIO, ''), ...(beat ?? {}) };
  });
}

/** Finds and keeps the beat of every track that doesn't have it yet. */
export async function analyse(onEach = () => {}) {
  const bin = ffmpeg();
  if (!bin) throw new Error('ffmpeg wasn’t found');
  const out = [];
  for (const t of library()) {
    if (t.bpm) { out.push(t); continue; }
    const json = await run(python(), ['-I', path.join(ROOT, 'lib/reels/beats.py'), bin, t.file]);
    fs.writeFileSync(`${t.file}.beats.json`, json);
    const r = { ...t, ...JSON.parse(json) };
    onEach(r);
    out.push(r);
  }
  return out;
}

/**
 * The music for one reel as a WAV in dir, long enough for `seconds`: { wav, offset } or null (silent).
 * music: { source: 'composer', style, seed } | { source: 'library', file, start } | { source: 'none' }.
 */
export async function prepare(music, seconds, dir) {
  if (!music || music.source === 'none') return null;
  if (music.source === 'library') {
    const bin = ffmpeg(), wav = path.join(dir, 'music.wav');
    await run(bin, ['-y', '-v', 'error', '-ss', String(music.start ?? 0), '-t', (seconds + 0.5).toFixed(2), '-i', music.file, '-ac', '2', '-ar', '48000', wav]);
    return { wav };
  }
  if (!canCompose()) return null;
  const wav = path.join(dir, 'music.wav');
  await run(python(), [COMPOSER(), 'render', '--style', music.style, '--seed', String(music.seed ?? 1), '--seconds', (seconds + 0.6).toFixed(2), '--out', wav, '--soundfont', soundfont()], { cwd: WINNIEE, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  return { wav };
}
