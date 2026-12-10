// How things move in a product reel: easing, a layer's look at any moment, the camera, and the seeded randomness every
// choice comes from. Pure functions: the same recipe gives the same frame, in the browser and in Node.

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

/** Easing curves, 0 → 1. */
export const EASE = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) ** 3,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  sine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  expo: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (-20 * t + 10)) / 2),
  outExpo: (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  back: (t) => { const c = 1.70158; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
  elastic: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1),
  bounce: (t) => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
  spring: (t) => (t >= 1 ? 1 : 1 - Math.exp(-5.5 * t) * Math.cos(11 * t)),
};
export const ease = (name, t) => (EASE[name] ?? EASE.inOut)(clamp(t));

/* ------------------------------ seeded randomness ------------------------------ */

/** A number from a string, for seeds. */
export function hashOf(s) {
  let h = 2166136261;
  for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** A seeded random source: r() in [0, 1), plus helpers. */
export function rng(seed) {
  let a = (typeof seed === 'number' ? seed : hashOf(seed)) >>> 0 || 1;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (lo, hi) => lo + (hi - lo) * r();
  r.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * r());
  r.pick = (list) => list[Math.floor(r() * list.length)];
  r.chance = (p) => r() < p;
  r.shuffle = (list) => { const a2 = [...list]; for (let i = a2.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a2[i], a2[j]] = [a2[j], a2[i]]; } return a2; };
  /** Picks by weight: [[item, weight], …]. */
  r.weighted = (pairs) => { const total = pairs.reduce((s, [, w]) => s + w, 0); let x = r() * total; for (const [it, w] of pairs) { x -= w; if (x <= 0) return it; } return pairs[pairs.length - 1][0]; };
  return r;
}
/** Smooth noise in one dimension, -1 … 1: for handheld shake and drifting. */
export function wobble(t, seed = 0) {
  const s = (x) => { const h = Math.sin(x * 127.1 + seed * 311.7) * 43758.5453; return (h - Math.floor(h)) * 2 - 1; };
  const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f);
  return lerp(s(i), s(i + 1), u);
}

/* ------------------------------ a layer at a moment ------------------------------ */

/**
 * How a layer looks at local time t (seconds), with beat length b (seconds). Returns
 * { x, y, w, r, sx, sy, o, tx, ty, reveal, blur, dx, dy, lift } in world units (the frame is 1 wide), r in radians.
 * Layer timings are in beats: in: { kind, at, dur }, out: { kind, at, dur }, idle: { kind, amt, period, phase },
 * pulse: { amt } (a kick on every beat), path: [{ at, x, y, w, r, o, ease }], stop: steps a second (stop-motion).
 */
export function pose(L, t, b, opt = {}) {
  const p = { x: L.x ?? 0.5, y: L.y ?? 0.5, w: L.w ?? 0.5, r: ((L.r ?? 0) * Math.PI) / 180, sx: 1, sy: 1, o: L.o ?? 1, tx: 0, ty: 0, reveal: 1, blur: 0, dx: 0, dy: 0, lift: 0 };
  if (opt.stop) t = Math.floor(t * opt.stop) / opt.stop;
  if (L.path?.length) along(p, L.path, t / b);
  if (L.in) enter(p, L.in, t, b);
  if (L.out) leave(p, L.out, t, b, opt.dur ?? Infinity);
  if (L.idle) idle(p, L.idle, t, b);
  if (L.pulse) {
    const since = ((t / b) % 1 + 1) % 1;
    const k = 1 + (L.pulse.amt ?? 0.06) * Math.exp(-since * (L.pulse.decay ?? 7));
    p.sx *= k; p.sy *= k;
  }
  if (opt.stop && L.jitter !== 0) {
    // Stop-motion: each step is placed by hand, a little off.
    const step = Math.floor(t * opt.stop), j = L.jitter ?? 1;
    p.dx += wobble(step * 3.1, 7 + (L.seed ?? 0)) * 0.004 * j;
    p.dy += wobble(step * 2.7, 13 + (L.seed ?? 0)) * 0.004 * j;
    p.r += wobble(step * 1.9, 29 + (L.seed ?? 0)) * 0.03 * j;
  }
  return p;
}

function along(p, path, beat) {
  let i = 0;
  while (i < path.length - 1 && path[i + 1].at <= beat) i++;
  const a = path[i], c = path[Math.min(path.length - 1, i + 1)];
  const u = c === a || c.at === a.at ? (beat >= a.at ? 1 : 0) : ease(c.ease ?? 'inOut', (beat - a.at) / (c.at - a.at));
  const from = beat < a.at ? a : a;
  for (const k of ['x', 'y', 'w', 'r', 'o']) {
    const v0 = from[k], v1 = c[k];
    if (v0 === undefined && v1 === undefined) continue;
    const s = v0 ?? (k === 'r' ? (p.r * 180) / Math.PI : p[k]), e = v1 ?? s;
    const v = beat < a.at ? s : lerp(s, e, u);
    p[k] = k === 'r' ? (v * Math.PI) / 180 : v;
  }
}

/** The way in. Before it starts the layer is not there (unless it only moves). */
function enter(p, e, t, b) {
  const at = (e.at ?? 0) * b, dur = Math.max(1e-3, (e.dur ?? 1) * b), u = clamp((t - at) / dur), k = e.kind ?? 'fade', d = e.dist ?? 1;
  const dir = { l: [-1, 0], r: [1, 0], u: [0, -1], d: [0, 1] }[e.from ?? 'd'] ?? [0, 1];
  if (t < at && !['move'].includes(k)) { p.o = 0; return; }
  switch (k) {
    case 'fade': p.o *= ease('sine', u); break;
    case 'pop': { const s = ease('back', u); p.sx *= s; p.sy *= s; p.o *= clamp(u * 5); break; }
    case 'elastic': { const s = ease('elastic', u); p.sx *= s; p.sy *= s; p.o *= clamp(u * 6); break; }
    case 'drop': { p.y -= (1 - ease('bounce', u)) * d; break; }
    case 'hang': {
      // Comes down from above, then swings to rest on its hook.
      const down = clamp(u * 1.6), sw = Math.max(0, t - at - dur * 0.55);
      p.y -= (1 - ease('out', down)) * d;
      p.r += (e.amt ?? 0.35) * Math.exp(-sw * 1.6) * Math.sin(sw * 5.5) * (u > 0.3 ? 1 : 0);
      break;
    }
    case 'rise': p.y += (1 - ease('out', u)) * d * 0.4; p.o *= ease('sine', clamp(u * 1.5)); break;
    case 'slide': { const s = 1 - ease('back', u); p.x += dir[0] * s * d; p.y += dir[1] * s * d; break; }
    case 'whoosh': { const s = 1 - ease('outExpo', u); p.x += dir[0] * s * d; p.y += dir[1] * s * d; p.blur = s * 3; break; }
    case 'spin': { p.r += (1 - ease('out', u)) * TAU * (e.turns ?? 1); const s = ease('out', u); p.sx *= s; p.sy *= s; break; }
    case 'zoom': { const s = 1 + (1 - ease('out', u)) * (e.amt ?? 2.2); p.sx *= s; p.sy *= s; p.o *= ease('sine', u); break; }
    case 'flip': { p.sx *= Math.max(0.001, ease('back', u)); break; }
    case 'turn': { p.ty += (1 - ease('out', u)) * Math.PI * 0.5 * (e.from === 'l' ? -1 : 1); p.o *= clamp(u * 3); break; }
    case 'stamp': { const s = 1 + (1 - ease('outExpo', u)) * 0.7; p.sx *= s; p.sy *= s; p.r += (1 - ease('out', u)) * 0.2; break; }
    case 'wipe': p.reveal = ease('inOut', u); break;
    case 'blur': p.o *= ease('sine', u); p.blur = (1 - ease('out', u)) * 5; break;
    case 'grow': { const s = ease('out', u); p.sx *= s; p.sy *= s; break; }
    case 'lift': { p.lift = (1 - ease('out', u)) * 0; p.y += (1 - ease('back', u)) * 0.25; p.o *= clamp(u * 4); break; }
    case 'move': break;
    case 'none': default: break;
  }
}

/** The way out. at: beats from the shot's start; a negative at counts back from its end. */
function leave(p, e, t, b, dur) {
  const at = (e.at ?? -(e.dur ?? 0.5)) * b, start = at < 0 ? dur + at : at, len = Math.max(1e-3, (e.dur ?? 0.5) * b);
  if (t < start) return;
  const u = clamp((t - start) / len), k = e.kind ?? 'fade', d = e.dist ?? 1;
  const dir = { l: [-1, 0], r: [1, 0], u: [0, -1], d: [0, 1] }[e.to ?? 'u'] ?? [0, -1];
  switch (k) {
    case 'fade': p.o *= 1 - ease('sine', u); break;
    case 'pop': { const s = 1 - ease('in', u); p.sx *= s; p.sy *= s; break; }
    case 'fly': { const s = ease('in', u); p.x += dir[0] * s * d; p.y += dir[1] * s * d; break; }
    case 'whoosh': { const s = ease('expo', u); p.x += dir[0] * s * d; p.y += dir[1] * s * d; p.blur = s * 3; break; }
    case 'zoom': { const s = 1 + ease('in', u) * 2.5; p.sx *= s; p.sy *= s; p.o *= 1 - u; break; }
    case 'spin': { p.r += ease('in', u) * TAU; const s = 1 - ease('in', u); p.sx *= s; p.sy *= s; break; }
    case 'drop': p.y += ease('in', u) * d * 1.4; break;
    case 'wipe': p.reveal = 1 - ease('inOut', u); break;
    default: break;
  }
}

/** Movement that goes on while it is there. period in beats. */
function idle(p, i, t, b) {
  const per = Math.max(0.1, (i.period ?? 4) * b), ph = (i.phase ?? 0) * TAU, w = (TAU * t) / per + ph, a = i.amt ?? 1;
  switch (i.kind) {
    case 'float': p.y += Math.sin(w) * 0.012 * a; p.lift += (Math.sin(w) * 0.5 + 0.5) * a; break;
    case 'sway': p.r += Math.sin(w) * 0.05 * a; break;
    case 'swing': p.r += Math.sin(w) * 0.09 * a; break;
    case 'spin': p.r += (t / per) * TAU * (i.dir ?? 1); break;
    case 'turntable': p.ty += Math.sin(w) * 0.45 * a; break;
    case 'tilt': p.tx += Math.sin(w) * 0.25 * a; p.ty += Math.cos(w) * 0.3 * a; break;
    case 'breathe': { const s = 1 + Math.sin(w) * 0.02 * a; p.sx *= s; p.sy *= s; break; }
    case 'orbit': p.x += Math.cos(w) * 0.05 * a; p.y += Math.sin(w) * 0.03 * a; break;
    case 'hop': p.y -= Math.abs(Math.sin(w * 0.5)) * 0.03 * a; break;
    case 'wobble': { const s = Math.sin(w * 2) * 0.05 * a; p.sx *= 1 + s; p.sy *= 1 - s; break; }
    case 'drift': p.x += (t / b) * 0.01 * a * (i.dir ?? 1); break;
    case 'zoom': { const s = 1 + (t / b) * 0.012 * a; p.sx *= s; p.sy *= s; break; }
    default: break;
  }
}

/* ------------------------------ the camera ------------------------------ */

/**
 * Where the camera is: { x, y, z (zoom), r (radians) } at local time t of a shot lasting dur seconds.
 * cam: { from, to, ease, shake (handheld, 0–1), punch (zoom kick on every beat), whip }. Centre of the frame by default.
 */
export function camAt(cam, t, dur, b, A, beatAt = t) {
  const home = { x: 0.5, y: A / 2, z: 1, r: 0 };
  const f = { ...home, ...(cam?.from ?? {}) }, e = { ...f, ...(cam?.to ?? {}) };
  const u = ease(cam?.ease ?? 'inOut', dur > 0 ? t / dur : 0);
  const c = { x: lerp(f.x, e.x, u), y: lerp(f.y, e.y, u), z: lerp(f.z, e.z, u), r: (lerp(f.r ?? 0, e.r ?? 0, u) * Math.PI) / 180 };
  if (cam?.shake) {
    const s = cam.shake;
    c.x += wobble(t * 1.3, 3) * 0.006 * s; c.y += wobble(t * 1.1, 5) * 0.006 * s; c.r += wobble(t * 0.9, 11) * 0.006 * s;
  }
  if (cam?.punch) {
    const since = ((beatAt / b) % 1 + 1) % 1;
    c.z *= 1 + cam.punch * Math.exp(-since * 9);
  }
  return c;
}
/** The camera as a layer at depth par sees it: 0 never moves (sky), 1 moves fully, above 1 moves more (in front). */
export function parallax(c, par, A) {
  if (par === 1) return c;
  return { x: 0.5 + (c.x - 0.5) * par, y: A / 2 + (c.y - A / 2) * par, z: 1 + (c.z - 1) * par, r: c.r * Math.min(1, par) };
}

/* ------------------------------ timing ------------------------------ */

/** Shots laid out in time: [{ start, dur, end, trans }], plus total. Beats come from the music's tempo. */
export function timeline(recipe) {
  const b = 60 / (recipe.bpm || 110);
  let at = 0;
  const shots = recipe.shots.map((s, i) => {
    const dur = (s.beats ?? 4) * b, out = i < recipe.shots.length - 1 ? s.out : null;
    const trans = out && out.kind && out.kind !== 'cut' ? { kind: out.kind, len: Math.min(dur * 0.9, (out.beats ?? 0.5) * b), dir: out.dir ?? 'l' } : null;
    const r = { start: at, dur, end: at + dur, trans };
    at += dur;
    return r;
  });
  return { shots, total: at, beat: b };
}
/** What to draw at time t: one shot, or two and how far the change between them has gone. */
export function at(tl, t) {
  const s = tl.shots;
  let k = s.findIndex((x) => t < x.end);
  if (k < 0) k = s.length - 1;
  const prev = k > 0 ? s[k - 1] : null;
  if (prev?.trans && t < s[k].start + prev.trans.len / 2) return { a: k - 1, b: k, p: (t - (prev.end - prev.trans.len / 2)) / prev.trans.len, trans: prev.trans };
  const cur = s[k];
  if (cur.trans && t > cur.end - cur.trans.len / 2 && k < s.length - 1) return { a: k, b: k + 1, p: (t - (cur.end - cur.trans.len / 2)) / cur.trans.len, trans: cur.trans };
  return { a: k };
}
