// Bits every scene uses: the ground, the name at the top, titles, and how far along a move is.
import { clamp, ease, fit, line, say, serif } from './draw.js';

/** Room to leave clear of Instagram's own buttons, at 1080 wide. */
export const SAFE = {
  post: { t: 92, b: 92, x: 84 }, story: { t: 250, b: 290, x: 90 }, reel: { t: 270, b: 430, x: 90 },
  'ad-square': { t: 78, b: 78, x: 76 }, 'ad-feed': { t: 92, b: 92, x: 84 }, 'ad-tall': { t: 280, b: 420, x: 90 },
};

export const bg = (g, e, th) => {
  g.fillStyle = th.bg;
  g.fillRect(0, 0, e.w, e.h);
};
export const mark = (g, e, color, alpha = 1) => line(g, 'WINNIEE', serif(600), 34 * e.u, e.s.x, e.s.t + 24 * e.u, { color, spacing: 11 * e.u, alpha });
export const arrow = (g, e, color) => {
  const x = e.w - e.s.x, y = e.h - e.s.b - 4 * e.u, l = 74 * e.u;
  g.save();
  g.strokeStyle = color;
  g.lineWidth = 3 * e.u;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - l, y);
  g.lineTo(x, y);
  g.moveTo(x - 16 * e.u, y - 13 * e.u);
  g.lineTo(x, y);
  g.lineTo(x - 16 * e.u, y + 13 * e.u);
  g.stroke();
  g.restore();
};
/** Progress of something that starts at `at` seconds and lasts `len`; finished in a still. */
export const prog = (e, at, len = 0.55) => (e.still ? 1 : ease((e.t - at) / len));
/** Slow drift through a shot, 0 → 1; the middle in a still. */
export const drift = (e) => (e.still ? 0.5 : clamp(e.t / e.dur));

export const title = (g, e, text, { size, maxLines = 3, maxH, color, y, w, x, weight = 600 }) => {
  const font = serif(weight);
  const f = fit(g, text, { font, size: size * e.u, min: 48 * e.u, maxW: w ?? e.w - e.s.x * 2, maxH, maxLines, lead: 0.98 });
  const first = e.first || e.still;
  return { f, font, draw: (yy = y) => say(g, f, font, x ?? e.s.x, yy, { color, spacing: -f.size * 0.012, reveal: first ? 1 : clamp(prog(e, 0.05, 0.7)) * 1.0001 }) };
};
