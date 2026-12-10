// Judges a made clip the way a person would before cutting, so the reel can be made without anyone watching:
//  - flaws: Veo sometimes turns Flow's faint corner mark into a bright four-pointed sparkle (and moves it about);
//    the piece's colour can drift away from the product's. A flawed clip is remade (within the credit cap) or left out.
//  - moments: where in the 8 seconds the shot is worth showing (a wave arriving, a hand lifting the piece, the
//    sharpest pass of a macro), how fast to play it, and how strong its best moment is, so the reel can open on
//    the strongest one.
// Marks are never removed or hidden: a clip with a bright mark is not used, that's all.
import { frames, probe, signature, pieceIn } from './clips.mjs';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const lum = (rgb, i) => 0.299 * rgb[i] + 0.587 * rgb[i + 1] + 0.114 * rgb[i + 2];

/* ------------------------------ the bright sparkle ------------------------------ */

/**
 * Bright sparkles in one frame: [{ x, y (0–1), arm (0–1 of the width) }]. Flow's own mark is a small, faint grey
 * four-pointed diamond and is never found here; what Veo sometimes makes of it is a large pure-white sparkle with
 * long thin arms. Foam, the sun and glints on sand are white too, but thick or short, so the arms must be long,
 * thin, and the gaps between them empty.
 */
export function stars(rgb, w, h) {
  const white = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    const i = p * 3, r = rgb[i], g = rgb[i + 1], b = rgb[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    white[p] = lum(rgb, i) > 222 && (mx ? (mx - mn) / mx : 0) < 0.13 ? 1 : 0;
  }
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && white[Math.round(y) * w + Math.round(x)] === 1;
  const run = (x, y, dx, dy) => { let n = 0; while (on(x + dx * (n + 1), y + dy * (n + 1)) && n < w) n++; return n; };
  const minArm = Math.round(w * 0.04), out = [];
  for (let y = 2; y < h - 2; y += 2) for (let x = 2; x < w - 2; x += 2) {
    if (!white[y * w + x]) continue;
    const L = run(x, y, -1, 0), R = run(x, y, 1, 0), U = run(x, y, 0, -1), D = run(x, y, 0, 1);
    const arm = Math.min(L, R, U, D);
    if (arm < minArm) continue;
    // Thin arms: across each arm, 60% of the way out, the white is narrow.
    const thin = (ax, ay, len) => {
      const px = x + ax * len * 0.6, py = y + ay * len * 0.6;
      return run(px, py, ay, ax) + run(px, py, -ay, -ax) + 1 <= Math.max(3, len * 0.3);
    };
    if (!thin(-1, 0, L) || !thin(1, 0, R) || !thin(0, -1, U) || !thin(0, 1, D)) continue;
    // Empty between the arms.
    const d = arm * 0.55;
    if (on(x + d, y + d) || on(x - d, y - d) || on(x + d, y - d) || on(x - d, y + d)) continue;
    out.push({ x: x / w, y: y / h, arm: +(arm / w).toFixed(3) });
  }
  const kept = [];
  for (const s of out.sort((a, b) => b.arm - a.arm)) if (!kept.some((k) => Math.hypot(k.x - s.x, (k.y - s.y) * (h / w)) < 0.06)) kept.push(s);
  return kept;
}

/**
 * The other way Veo brightens the mark: the same four-pointed diamond, in its corner, but solid white instead of
 * faint grey. → [{ x, y, size }] for white diamonds in the bottom-right corner of the frame.
 */
export function whiteMark(rgb, w, h) {
  const x0 = Math.floor(w * 0.68), x1 = Math.ceil(w * 0.97), y0 = Math.floor(h * 0.8), y1 = Math.ceil(h * 0.985);
  const W = x1 - x0, H = y1 - y0, on = new Uint8Array(W * H), seen = new Uint8Array(W * H), out = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = ((y + y0) * w + x + x0) * 3, r = rgb[i], g = rgb[i + 1], b = rgb[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    on[y * W + x] = lum(rgb, i) > 222 && (mx ? (mx - mn) / mx : 0) < 0.13 ? 1 : 0;
  }
  for (let p = 0; p < W * H; p++) {
    if (!on[p] || seen[p]) continue;
    const st = [p]; seen[p] = 1;
    let n = 0, ax = W, ay = H, bx = 0, by = 0, sx = 0, sy = 0;
    while (st.length) {
      const q = st.pop(), x = q % W, y = (q - x) / W;
      n++; sx += x; sy += y; if (x < ax) ax = x; if (x > bx) bx = x; if (y < ay) ay = y; if (y > by) by = y;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, k = Y * W + X; if (X >= 0 && Y >= 0 && X < W && Y < H && on[k] && !seen[k]) { seen[k] = 1; st.push(k); } }
    }
    const bw = bx - ax + 1, bh = by - ay + 1, fill = n / (bw * bh), cx = sx / n - (ax + bx) / 2, cy = sy / n - (ay + by) / 2;
    // A diamond: about as wide as tall, 3–16% of the frame's width, half-filled (a filled blob or a thin line isn't),
    // and centred on itself.
    if (bw < w * 0.03 || bh < w * 0.03 || bw > w * 0.16 || bh > w * 0.2) continue;
    if (bw / bh < 0.55 || bw / bh > 1.6 || fill < 0.22 || fill > 0.68) continue;
    if (Math.abs(cx) > bw * 0.12 || Math.abs(cy) > bh * 0.12) continue;
    // Bright against what's around it: on a light ground even the faint mark is near-white, but it doesn't stand out.
    let inside = 0, ni = 0, around = 0, na = 0;
    const m = Math.round(Math.max(bw, bh) * 0.35);
    for (let y = ay - m; y <= by + m; y++) for (let x = ax - m; x <= bx + m; x++) {
      const X = x + x0, Y = y + y0;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const v = lum(rgb, (Y * w + X) * 3), inBox = x >= ax && x <= bx && y >= ay && y <= by;
      if (inBox && x >= 0 && y >= 0 && x < W && y < H && on[y * W + x]) { inside += v; ni++; } else if (!inBox) { around += v; na++; }
    }
    if (!ni || !na || inside / ni - around / na < 40) continue;
    out.push({ x: (x0 + (ax + bx) / 2) / w, y: (y0 + (ay + by) / 2) / h, size: +(bw / w).toFixed(3), lift: Math.round(inside / ni - around / na) });
  }
  return out;
}

/* ------------------------------ moments ------------------------------ */

function lapVar(rgb, w, h, box) {
  const [x0, y0, x1, y1] = box ? [Math.floor(box[0] * w), Math.floor(box[1] * h), Math.ceil(box[2] * w), Math.ceil(box[3] * h)] : [0, 0, w, h];
  let s = 0, s2 = 0, n = 0;
  for (let y = Math.max(1, y0); y < Math.min(h - 1, y1); y++) for (let x = Math.max(1, x0); x < Math.min(w - 1, x1); x++) {
    const i = (y * w + x) * 3, v = 4 * lum(rgb, i) - lum(rgb, i - 3) - lum(rgb, i + 3) - lum(rgb, i - w * 3) - lum(rgb, i + w * 3);
    s += v; s2 += v * v; n++;
  }
  return n ? s2 / n - (s / n) ** 2 : 0;
}

function motion(a, b, w, h) {
  let s = 0;
  for (let p = 0; p < w * h; p += 2) { const i = p * 3; s += Math.abs(lum(a, i) - lum(b, i)); }
  return s / (w * h / 2);
}

/**
 * Judges one clip. `product` is the product photo (for the piece's colour). → {
 *   seconds, flaws: [{ kind, why, at }], ok,
 *   curve: [{ t, motion, sharp, piece }],  (8 a second, each 0–1 within this clip)
 *   peak: how strong its best moment is (0–1, comparable across clips)
 * }
 */
export async function judge(file, { product } = {}) {
  const info = await probe(file);
  const sig = product ? await signature(product).catch(() => null) : null;

  // Moments, small and often.
  const low = await frames(file, { fps: 8, width: 160, info });
  const curve = [];
  for (let i = 0; i < low.frames.length; i++) {
    const f = low.frames[i], prev = low.frames[Math.max(0, i - 1)];
    const piece = sig ? pieceIn(f.rgb, low.w, low.h, sig) : null;
    curve.push({ t: f.t, motion: i ? motion(f.rgb, prev.rgb, low.w, low.h) : 0, sharp: lapVar(f.rgb, low.w, low.h, piece?.box ?? [0.15, 0.2, 0.85, 0.8]), piece: piece?.area ?? 0 });
  }
  if (curve.length > 1) curve[0].motion = curve[1].motion;
  const raw = curve.map((c) => ({ ...c }));
  for (const k of ['motion', 'sharp', 'piece']) {
    const hi = Math.max(...curve.map((c) => c[k])) || 1;
    for (const c of curve) c[k] = +(c[k] / hi).toFixed(3);
  }

  // Flaws, bigger and less often.
  const mid = await frames(file, { fps: 3, width: 540, info });
  const seen = mid.frames.map((f) => ({ t: f.t, s: [...stars(f.rgb, mid.w, mid.h), ...whiteMark(f.rgb, mid.w, mid.h)] }));
  const bright = seen.filter((f) => f.s.length);
  const flaws = [];
  if (bright.length >= 2) {
    const places = bright.map((f) => [f.s[0].x, f.s[0].y]);
    const spread = Math.max(...places.map(([x, y]) => Math.hypot(x - places[0][0], y - places[0][1])));
    flaws.push({ kind: 'sparkle', at: bright[0].t, why: `the mark turned bright white in ${bright.length} of ${seen.length} looks${spread > 0.08 ? ', moving about' : ''}` });
  }
  if (sig) {
    // The piece's colour: present at the start (the approved photo), gone or changed later = drift.
    const startHue = raw.slice(0, 4).map((c) => c.piece).reduce((a, b) => a + b, 0) / 4;
    const late = raw.slice(-8).map((c) => c.piece).reduce((a, b) => a + b, 0) / 8;
    if (startHue > 0.002 && late < startHue * 0.15) flaws.push({ kind: 'drift', at: raw.at(-8)?.t ?? 0, why: "the piece's colour has almost gone by the end" });
  }

  // How strong the best moment is, comparably across clips: a burst of movement while the piece is there, or a
  // sharp, close look at it.
  const rawMotion = raw.map((c) => c.motion), m = mean(rawMotion);
  const burst = Math.max(...rawMotion) / (m || 1);
  const peak = clamp(0.5 * clamp(m / 12, 0, 1) + 0.3 * clamp((burst - 1) / 2, 0, 1) + 0.2 * clamp(Math.max(...raw.map((c) => c.piece)) * 40, 0, 1), 0, 1);

  return { seconds: +info.seconds.toFixed(2), flaws, ok: !flaws.length, curve, motionLevel: +m.toFixed(2), peak: +peak.toFixed(3) };
}

/**
 * The best stretch of a judged clip for a shot of `seconds` on screen: { from, speed, score }. Slow clips are played a
 * little faster, lively ones as they are; the stretch is where the movement, the sharpness and the piece are best.
 * kind: the shot kind (an ambient shot wants the movement most, a macro the sharpness, a held shot the piece).
 */
export function moment(j, seconds, { kind } = {}) {
  const w = { ambient: [0.7, 0.1, 0.2], wide: [0.6, 0.2, 0.2], macro: [0.2, 0.6, 0.2], held: [0.4, 0.3, 0.3], pickup: [0.6, 0.2, 0.2], worn: [0.4, 0.3, 0.3], lying: [0.4, 0.4, 0.2], gift: [0.6, 0.2, 0.2] }[kind] ?? [0.5, 0.3, 0.2];
  // Calm clips get livelier, lively ones play as made (motion per frame at 160 px: ~2 calm, ~10 busy).
  const speed = +clamp(1.35 - j.motionLevel * 0.06, 1, 1.35).toFixed(2);
  const need = seconds * speed, fps = 8, n = Math.max(1, Math.round(need * fps)), c = j.curve;
  let best = { from: 0.3, score: -1 };
  for (let i = 2; i + n <= c.length - 1; i++) {
    const win = c.slice(i, i + n);
    const score = w[0] * mean(win.map((x) => x.motion)) + w[1] * mean(win.map((x) => x.sharp)) + w[2] * mean(win.map((x) => x.piece));
    if (score > best.score) best = { from: +c[i].t.toFixed(2), score: +score.toFixed(3) };
  }
  if (best.score < 0) best = { from: 0.2, score: 0 };
  return { ...best, speed };
}
