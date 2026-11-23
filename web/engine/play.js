// Turns an item into pictures, or into a reel's timeline.
import { draw, prepare } from './scenes.js';
import { clamp, inOut } from './draw.js';

export const FPS = 30;
const OVERLAP = 0.28;

/** Shot lengths in seconds, on the music's beat. */
export function timeline(spec, bpm = 104) {
  const beat = 60 / bpm;
  let at = 0;
  const shots = spec.scenes.map((s) => {
    const dur = (s.beats ?? 4) * beat;
    const shot = { s, at, dur: dur + OVERLAP };
    at += dur;
    return shot;
  });
  if (shots.length) shots[shots.length - 1].dur -= OVERLAP;
  return { shots, total: at, beat };
}

export async function prepareAll(spec, d) {
  return Promise.all(spec.scenes.map((s) => prepare(s, d)));
}

/** One finished picture. */
export function still(g, spec, i, { w, h, d, assets }) {
  draw(g, spec.scenes[i], { w, h, kind: spec.kind, still: true, first: i === 0, t: 0, dur: 1, d, a: assets[i] });
}

/** Moves the real clips in view to where they are at `t`. */
export async function seek(tl, t, assets) {
  for (const [k, shot] of tl.shots.entries()) {
    const at = t - shot.at;
    if (at < 0 || at > shot.dur) continue;
    for (const list of Object.values(assets[k].real ?? {})) for (const m of list) {
      if (!m.clip) continue;
      const to = at % Math.max(0.1, m.el.duration - 0.05);
      if (Math.abs(m.el.currentTime - to) < 0.005) continue;
      await new Promise((ok) => { m.el.onseeked = ok; m.el.currentTime = to; });
    }
  }
}

let layer;
/** A reel's frame at `t` seconds. three: the live 3D stage, when there is one. */
export function frame(g, spec, tl, t, { w, h, d, assets, three = null }) {
  const i = Math.max(0, tl.shots.findLastIndex((x) => t >= x.at));
  const one = (n, ctx) => {
    const shot = tl.shots[n];
    draw(ctx, shot.s, { w, h, kind: spec.kind, t: t - shot.at, dur: shot.dur, first: n === 0, d, a: assets[n], three });
  };
  const since = t - tl.shots[i].at;
  if (i === 0 || since >= OVERLAP) return one(i, g);
  // The new shot slides up over the last one.
  one(i - 1, g);
  layer ??= document.createElement('canvas');
  if (layer.width !== w || layer.height !== h) { layer.width = w; layer.height = h; }
  const lg = layer.getContext('2d');
  lg.clearRect(0, 0, w, h);
  one(i, lg);
  const p = inOut(clamp(since / OVERLAP));
  g.save();
  g.shadowColor = 'rgba(30,26,20,.25)';
  g.shadowBlur = 60 * (w / 1080);
  g.drawImage(layer, 0, Math.round((1 - p) * h));
  g.restore();
}
