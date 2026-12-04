// Where things are. Reads .env once; anything already set in the environment wins.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Reads KEY=value lines; comments and blanks are skipped, quotes are stripped. */
export function parseEnv(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2]) out[m[1]] = m[2].replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
  }
  return out;
}
try {
  for (const [k, v] of Object.entries(parseEnv(fs.readFileSync(path.join(ROOT, '.env'), 'utf8')))) process.env[k] ??= v;
} catch {}

const env = (k) => process.env[k]?.trim() || undefined;
const exists = (p) => Boolean(p) && fs.existsSync(p);

export const PORT = Number(env('PORT') ?? 4848);
export const DATA = env('CHARCHA_DATA') ?? path.join(ROOT, 'data');
export const OUT = env('CHARCHA_OUT') ?? path.join(ROOT, 'out');
export const WEB = path.join(ROOT, 'web');

/** The Winniee site's folder: catalogue, hooks, photos, 3D models. Only ever read. */
export const WINNIEE = path.resolve(env('WINNIEE_DIR') ?? path.join(ROOT, '..', 'Website'));
export const hasWinniee = () => exists(path.join(WINNIEE, 'src/data/products.ts'));

/** A package from the Winniee site's node_modules (playwright, qrcode), or null. */
export function borrow(name) {
  for (const base of [path.join(ROOT, 'package.json'), path.join(WINNIEE, 'package.json')]) {
    try {
      return createRequire(base)(name);
    } catch {}
  }
  return null;
}

export const python = () => env('PYTHON') ?? (process.platform === 'win32' ? 'python' : 'python3');

let ffmpegPath;
/** ffmpeg: from .env, the path, or the copy that comes with Python's imageio-ffmpeg. */
export function ffmpeg() {
  if (ffmpegPath !== undefined) return ffmpegPath;
  const tries = [
    () => env('FFMPEG'),
    () => {
      execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
      return 'ffmpeg';
    },
    () => execFileSync(python(), ['-c', 'import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(),
  ];
  for (const t of tries) {
    try {
      const p = t();
      if (p) return (ffmpegPath = p);
    } catch {}
  }
  return (ffmpegPath = null);
}

export function soundfont() {
  const at = [env('SOUNDFONT'), env('TAARINI_SOUNDFONT'), path.join(os.homedir(), 'personal/Tools/GeneralUser-GS/GeneralUser-GS.sf2')];
  return at.find(exists) ?? null;
}

/** Ways to start a headless browser, best first: the laptop's own (with its graphics chip), then Playwright's. */
export function browserOptions() {
  const gpu = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];
  const soft = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const out = [];
  if (env('CHROMIUM')) out.push({ executablePath: env('CHROMIUM'), args: soft });
  if (process.platform === 'win32') out.push({ channel: 'chrome', args: gpu }, { channel: 'msedge', args: gpu });
  else out.push({ channel: 'chrome', args: gpu });
  const pw = path.join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  try {
    for (const d of fs.readdirSync(pw).filter((f) => f.startsWith('chromium_headless_shell-')).sort().reverse()) {
      const exe = path.join(pw, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
      if (exists(exe)) out.push({ executablePath: exe, args: soft });
    }
  } catch {}
  out.push({ args: soft });
  return out;
}
