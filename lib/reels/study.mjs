// Studies reels from your own phone's screen recordings: scroll through reels with screen recording on, put the
// recordings in data/reels/study/inbox/, and every reel in them is found (each swipe to the next one is spotted),
// measured (every cut, how long each shot is, how much the picture moves, how bright and colourful it is) and laid out
// on frame sheets to look at. Nothing is fetched from anywhere: only your recordings are read, on this laptop.
//
//   data/reels/study/inbox/*.mp4|mov   your screen recordings
//   data/reels/study/reels.json        one line of numbers per reel
//   data/reels/study/sheets/*.jpg      24 reels a sheet, 4 frames each
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { DATA, borrow, ffmpeg } from '../paths.mjs';

export const STUDY = path.join(DATA, 'reels', 'study');
export const INBOX = path.join(STUDY, 'inbox');
const W = 72, FPS = 10;

/** Duration and size of a video, from ffmpeg's own report. */
function probe(file) {
  return new Promise((ok) => execFile(ffmpeg(), ['-hide_banner', '-i', file], { windowsHide: true }, (_e, _o, err) => {
    const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(err), s = /Stream #.*Video:.*?(\d{2,5})x(\d{2,5})/.exec(err);
    ok({ seconds: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0, w: s ? +s[1] : 1080, h: s ? +s[2] : 1920 });
  }));
}

/** Small grey frames, 10 a second, one at a time. */
function frames(file, h, onFrame) {
  return new Promise((ok, no) => {
    const size = W * h, c = spawn(ffmpeg(), ['-v', 'error', '-i', file, '-vf', `fps=${FPS},scale=${W}:${h}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { windowsHide: true });
    let buf = Buffer.alloc(0), n = 0;
    c.stdout.on('data', (d) => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      while (buf.length >= size) { onFrame(buf.subarray(0, size), n++); buf = buf.subarray(size); }
    });
    c.on('error', no);
    c.on('close', (code) => (code === 0 ? ok(n) : no(new Error(`ffmpeg ${code}`))));
  });
}

/**
 * How far the picture moved up or down since the last frame (in rows), and how different it is where the reel
 * itself is (leaving out the app's buttons, name and caption). A swipe to the next reel is a big, steady move.
 */
export function compare(a, b, h) {
  const rows = (f) => { const r = new Float32Array(h); for (let y = 0; y < h; y++) { let s = 0; for (let x = 8; x < W - 14; x++) s += f[y * W + x]; r[y] = s / (W - 22); } return r; };
  const ra = rows(a), rb = rows(b), lo = Math.round(h * 0.1), hi = Math.round(h * 0.75);
  // The whole picture slid up or down: shifted by that much, the two frames match far better than they do in place.
  const errAt = (s) => { let e = 0, n = 0; for (let y = lo; y < hi; y++) { const y2 = y + s; if (y2 < 0 || y2 >= h) continue; e += Math.abs(ra[y] - rb[y2]); n++; } return n > h * 0.3 ? e / n : Infinity; };
  let best = 0, bestErr = Infinity;
  for (let s = -Math.round(h * 0.45); s <= Math.round(h * 0.45); s++) { const e = errAt(s); if (e < bestErr) { bestErr = e; best = s; } }
  let d = 0, n = 0;
  for (let y = Math.round(h * 0.08); y < Math.round(h * 0.75); y++) for (let x = 4; x < W - 12; x++) { d += Math.abs(a[y * W + x] - b[y * W + x]); n++; }
  let light = 0;
  for (let i = 0; i < b.length; i += 3) light += b[i];
  return { shift: best, err: bestErr, err0: errAt(0), diff: d / n, light: light / Math.ceil(b.length / 3) };
}

/** Where the reels start and end in a recording: between swipes (two or more frames sliding the same way), 1.5 s or longer. */
export function segments(samples) {
  const slide = samples.map((s) => Math.abs(s.shift) >= 3 && s.err0 > 3 && s.err < s.err0 * 0.45 ? Math.sign(s.shift) : 0);
  const swipe = slide.map((v, i) => v !== 0 && (slide[i - 1] === v || slide[i + 1] === v));
  const out = [];
  let start = null;
  for (let i = 0; i < samples.length; i++) {
    if (!swipe[i] && start === null) start = i;
    if ((swipe[i] || i === samples.length - 1) && start !== null) {
      const end = swipe[i] ? i : i + 1;
      if ((end - start) / FPS >= 1.5) out.push([start, end]);
      start = null;
    }
  }
  return out;
}

/** The cuts in one reel: frames that change far more than those around them. */
export function cutsIn(diffs) {
  const sorted = [...diffs].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)] || 1;
  const cuts = [];
  for (let i = 1; i < diffs.length - 1; i++) if (diffs[i] > Math.max(22, med * 3) && diffs[i] >= diffs[i - 1] && diffs[i] >= diffs[i + 1]) cuts.push(i);
  return { cuts, motion: med };
}

/** Studies every recording in the inbox not studied yet. Returns the reels found. */
export async function study({ onReel = () => {}, again = false } = {}) {
  fs.mkdirSync(INBOX, { recursive: true });
  fs.mkdirSync(path.join(STUDY, 'sheets'), { recursive: true });
  const store = path.join(STUDY, 'reels.json');
  // again: every recording is studied afresh (the numbers and sheets are written over).
  const all = !again && fs.existsSync(store) ? JSON.parse(fs.readFileSync(store, 'utf8')) : [];
  const done = new Set(all.map((r) => r.recording));
  const sharp = borrow('sharp');
  for (const f of fs.readdirSync(INBOX).filter((x) => /\.(mp4|mov|m4v|mkv|webm)$/i.test(x))) {
    const file = path.join(INBOX, f), key = `${f}:${fs.statSync(file).size}`;
    if (done.has(key)) continue;
    const info = await probe(file), h = Math.max(16, Math.round((W * info.h) / info.w / 2) * 2);
    const samples = [];
    let prev = null;
    await frames(file, h, (fr, i) => { const cur = Buffer.from(fr); if (prev) samples.push({ i, ...compare(prev, cur, h) }); else samples.push({ i, shift: 0, diff: 0, light: 0 }); prev = cur; });
    const found = segments(samples).map(([a, b], k) => {
      const diffs = samples.slice(a, b).map((s) => s.diff), { cuts, motion } = cutsIn(diffs);
      const edges = [0, ...cuts, b - a], shots = edges.slice(1).map((e, j) => +((e - edges[j]) / FPS).toFixed(1));
      const light = samples.slice(a, b).reduce((s, x) => s + x.light, 0) / (b - a);
      return { recording: key, n: k + 1, start: +(a / FPS).toFixed(1), end: +(b / FPS).toFixed(1), seconds: +((b - a) / FPS).toFixed(1), cuts: cuts.length, shots, perSecond: +(cuts.length / ((b - a) / FPS)).toFixed(2), motion: +motion.toFixed(1), light: Math.round(light) };
    });
    // Four frames of every reel, for looking at.
    for (const r of found) {
      const at = [0.15, 0.4, 0.65, 0.9].map((x) => r.start + r.seconds * x);
      r.frames = await Promise.all(at.map((t) => new Promise((ok) => {
        const c = spawn(ffmpeg(), ['-v', 'error', '-ss', t.toFixed(2), '-i', file, '-frames:v', '1', '-vf', 'scale=120:-2', '-f', 'image2pipe', '-c:v', 'mjpeg', '-'], { windowsHide: true });
        const parts = []; c.stdout.on('data', (d) => parts.push(d)); c.on('close', () => ok(Buffer.concat(parts)));
      })));
      onReel(r);
    }
    // Sheets: 24 reels each.
    for (let s = 0; s < found.length; s += 24) {
      const group = found.slice(s, s + 24), cw = 120, ch = Math.round((120 * info.h) / info.w), tiles = [];
      group.forEach((r, gi) => r.frames.forEach((jpg, fi) => { if (jpg.length) tiles.push({ input: jpg, left: ((gi % 6) * 4 + fi) * cw, top: Math.floor(gi / 6) * (ch + 18) + 18 }); }));
      const labels = group.map((r, gi) => `<text x="${(gi % 6) * 4 * cw + 4}" y="${Math.floor(gi / 6) * (ch + 18) + 14}" font-size="13" fill="#ff0" font-family="sans-serif">${r.n} · ${r.seconds}s · ${r.cuts} cuts</text>`).join('');
      const width = 24 * cw, height = Math.ceil(group.length / 6) * (ch + 18);
      if (sharp && tiles.length) {
        const bg = await sharp({ create: { width, height, channels: 3, background: '#000' } }).composite([...tiles, { input: Buffer.from(`<svg width="${width}" height="${height}">${labels}</svg>`), left: 0, top: 0 }]).jpeg({ quality: 80 }).toBuffer();
        fs.writeFileSync(path.join(STUDY, 'sheets', `${f.replace(/\.[^.]+$/, '')}-${String(s / 24 + 1).padStart(2, '0')}.jpg`), bg);
      }
    }
    for (const r of found) delete r.frames;
    all.push(...found);
    fs.writeFileSync(store, JSON.stringify(all, null, 0).replace(/},{/g, '},\n{'));
  }
  return all;
}

/** Numbers across all reels studied: how long they are, how often they cut, how long shots hold. */
export function summary(all) {
  const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
  const shots = all.flatMap((r) => r.shots), per = all.map((r) => r.perSecond), len = all.map((r) => r.seconds);
  return {
    reels: all.length,
    seconds: { median: q(len, 0.5), p25: q(len, 0.25), p75: q(len, 0.75) },
    cutsPerSecond: { median: q(per, 0.5), p25: q(per, 0.25), p75: q(per, 0.75) },
    shotSeconds: { median: q(shots, 0.5), p10: q(shots, 0.1), p90: q(shots, 0.9) },
    noCuts: all.filter((r) => r.cuts === 0).length,
    fast: all.filter((r) => r.perSecond >= 1).length,
  };
}
