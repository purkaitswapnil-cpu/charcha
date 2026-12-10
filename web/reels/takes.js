// Fast edits from one phone photo: the photo is a 3D set (scene3d.js), the products are put on it, and a virtual
// camera shoots many takes (wide, push in, macro, orbit, crane, focus pull, vertigo, whip, snap zoom…) that are cut
// together on the beat. A motion style decides the rhythm, which takes, how hard they move, the changes between them
// and what hits on the beat. Styles × rhythms × take orders × seeds: thousands of different edits of one photo.

/* ------------------------------ takes ------------------------------ */

/**
 * A take: a camera move { from, to, ease } (see engine.cam3d), what it focuses on and how much the background blurs.
 * o: { p: the product it's about ('p0'), d: its detail ('p0d'), other: another spot or product, k: how hard (1 normal) }.
 */
export const TAKES = {
  wide: (o) => ({ cam: { from: { pos: [0, 0, -0.08 * o.k], look: o.mid, zoom: 1 }, to: { pos: [0, 0, 0.05 * o.k], look: o.mid, zoom: 1.05 }, ease: 'out' }, focus: 'subject', aperture: 0.25 }),
  push: (o) => ({ cam: { from: { pos: [0, 0, 0], look: o.p, zoom: 1.3 }, to: { pos: [0, 0, 0.14 * o.k], look: o.p, zoom: 1.3 + 0.6 * o.k }, ease: 'out' }, focus: o.p, aperture: 0.8 }),
  pull: (o) => ({ cam: { from: { pos: [0, 0, 0.16 * o.k], look: o.p, zoom: 1.4 + 0.6 * o.k }, to: { pos: [0, 0, 0], look: o.p, zoom: 1.25 }, ease: 'out' }, focus: o.p, aperture: 0.7 }),
  macro: (o) => ({ cam: { from: { pos: [0.02, -0.01, 0.2], look: o.d, zoom: 2.5 }, to: { pos: [0.03 * o.k, -0.01, 0.24], look: o.d, zoom: 2.5 + 0.35 * o.k }, ease: 'sine' }, focus: o.p, aperture: 1.25 }),
  orbitL: (o) => ({ cam: { from: { pos: [0.07 * o.k, 0, 0.08], look: o.p, zoom: 1.9 }, to: { pos: [-0.05 * o.k, 0, 0.1], look: o.p, zoom: 2.0 }, ease: 'inOut' }, focus: o.p, aperture: 0.9 }),
  orbitR: (o) => ({ cam: { from: { pos: [-0.07 * o.k, 0, 0.08], look: o.p, zoom: 1.9 }, to: { pos: [0.05 * o.k, 0, 0.1], look: o.p, zoom: 2.0 }, ease: 'inOut' }, focus: o.p, aperture: 0.9 }),
  craneUp: (o) => ({ cam: { from: { pos: [0, 0.06 * o.k, 0.08], look: o.p, zoom: 1.8 }, to: { pos: [0, -0.04 * o.k, 0.1], look: o.p, zoom: 1.9 }, ease: 'inOut' }, focus: o.p, aperture: 0.85 }),
  craneDown: (o) => ({ cam: { from: { pos: [0, -0.06 * o.k, 0.08], look: o.p, zoom: 1.8 }, to: { pos: [0, 0.04 * o.k, 0.1], look: o.p, zoom: 1.9 }, ease: 'inOut' }, focus: o.p, aperture: 0.85 }),
  rack: (o) => ({ cam: { from: { pos: [0.03, 0, 0.1], look: o.p, zoom: 1.7 }, to: { pos: [0.04, 0, 0.12], look: o.p, zoom: 1.78 } }, focus: { from: 'far', to: o.p }, aperture: 1.15 }),
  rackOut: (o) => ({ cam: { from: { pos: [-0.02, 0, 0.1], look: o.p, zoom: 1.6 }, to: { pos: [-0.03, 0, 0.12], look: o.p, zoom: 1.68 } }, focus: { from: o.p, to: 'subject' }, aperture: 1.1 }),
  vertigo: (o) => ({ cam: { from: { pos: [0, 0, 0.3 * o.k], look: o.p, zoom: 2.4 }, to: { pos: [0, 0, -0.08 * o.k], look: o.p, zoom: 1.2 }, ease: 'inOut' }, focus: o.p, aperture: 0.7 }),
  dutch: (o) => ({ cam: { from: { pos: [0, 0, 0.05], look: o.p, zoom: 1.6, roll: -9 * o.k }, to: { pos: [0, 0, 0.12], look: o.p, zoom: 1.75, roll: -4 * o.k } }, focus: o.p, aperture: 0.8 }),
  whip: (o) => ({ cam: { from: { pos: [0, 0, 0.06], look: o.other, zoom: 1.7 }, to: { pos: [0, 0, 0.08], look: o.p, zoom: 1.8 }, ease: 'outExpo' }, focus: o.p, aperture: 0.8 }),
  snap: (o) => ({ cam: { from: { pos: [0, 0, 0], look: o.p, zoom: 1.15 }, to: { pos: [0, 0, 0.06], look: o.p, zoom: 1.15 + 1.2 * o.k }, ease: 'outExpo' }, focus: o.p, aperture: 0.9 }),
  float: (o) => ({ cam: { from: { pos: [-0.02, 0.01, 0.1], look: o.p, zoom: 1.5 }, to: { pos: [0.02, -0.01, 0.12], look: o.p, zoom: 1.55 }, shake: 0.18 * o.k }, focus: o.p, aperture: 0.75 }),
  reveal: (o) => ({ cam: { from: { pos: [0, 0, 0.04], look: 'subject', zoom: 1.3 }, to: { pos: [0, 0, 0.1], look: o.p, zoom: 1.85 }, ease: 'inOut' }, focus: { from: 'subject', to: o.p }, aperture: 0.95 }),
  slide: (o) => ({ cam: { from: { pos: [-0.09 * o.k, 0, 0.06], look: o.mid, zoom: 1.35 }, to: { pos: [0.09 * o.k, 0, 0.06], look: o.mid, zoom: 1.35 }, ease: 'sine' }, focus: o.p, aperture: 0.6 }),
};

/* ------------------------------ motion styles ------------------------------ */

/**
 * A style: rhythm (beats per shot, a pattern that repeats), takes (weighted), k (how hard the camera moves),
 * cuts (changes between shots, weighted; 'cut' is a straight cut), beatfx, looks, the music it wants.
 */
export const STYLES = {
  'fast-cut': {
    name: 'Fast cuts on every beat', rhythms: [[1], [1, 1, 2], [1, 1, 1, 1, 2]], k: [1, 1.2],
    takes: { push: 3, macro: 3, orbitL: 2, orbitR: 2, craneUp: 1, craneDown: 1, snap: 2, rack: 1, dutch: 1, float: 1 },
    cuts: { cut: 10, whip: 1, flash: 1, zoom: 1 }, beatfx: [{ kind: 'punch', cuts: true, amt: 0.05, decay: 10 }, { kind: 'flash', every: 8, amt: 0.35, decay: 8 }],
    looks: ['warm', 'clean', 'film'], music: ['sunny-pop', 'indie-strum', 'sitar-funk', 'pizzicato-play', 'garden-party'],
  },
  hype: {
    name: 'Hype: whips, shakes, snap zooms', rhythms: [[0.5, 0.5, 1], [1, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5, 2]], k: [1.2, 1.5],
    takes: { snap: 4, whip: 3, macro: 2, push: 2, dutch: 2, orbitL: 1, orbitR: 1, vertigo: 1 },
    cuts: { cut: 6, whip: 3, rgbwhip: 2, zoom: 2, flash: 2, glitch: 1, spin: 1 }, beatfx: [{ kind: 'punch', every: 1, amt: 0.06, decay: 11 }, { kind: 'shake', cuts: true, amt: 0.9, decay: 7 }, { kind: 'rgb', every: 4, amt: 0.8, decay: 9 }, { kind: 'flash', every: 8, amt: 0.5, decay: 9 }],
    looks: ['pop', 'clean'], music: ['sitar-funk', 'festive-dhol', 'pizzicato-play', 'indie-strum'],
  },
  cinematic: {
    name: 'Cinematic: slow moves, focus pulls', rhythms: [[2], [2, 2, 4], [4, 2, 2]], k: [0.8, 1],
    takes: { orbitL: 3, orbitR: 3, rack: 3, rackOut: 2, vertigo: 2, craneUp: 2, craneDown: 2, reveal: 2, macro: 2, slide: 2 },
    cuts: { cut: 4, fade: 2, dip: 2, blur: 1 }, beatfx: [],
    looks: ['film', 'moody', 'luxe'], music: ['santoor-sunrise', 'koto-breeze', 'acoustic-love', 'bollywood-sparkle'],
  },
  dreamy: {
    name: 'Dreamy: floating, soft, glowing', rhythms: [[2], [4, 2], [2, 2, 4]], k: [0.7, 0.9],
    takes: { float: 4, reveal: 2, rack: 2, orbitL: 2, orbitR: 2, pull: 2, macro: 2, slide: 1 },
    cuts: { blur: 3, fade: 3, leak: 2, dissolve: 1 }, beatfx: [{ kind: 'glow', every: 4, amt: 0.4, decay: 3 }],
    looks: ['dreamy', 'warm'], music: ['koto-breeze', 'lofi-sunshine', 'santoor-sunrise', 'tropical-kalimba'],
  },
  snappy: {
    name: 'Snap zooms on the beat', rhythms: [[1], [1, 1, 0.5, 0.5, 1]], k: [1, 1.3],
    takes: { snap: 5, macro: 2, push: 2, whip: 1, dutch: 1 },
    cuts: { cut: 6, zoom: 3, pull: 2, flash: 2 }, beatfx: [{ kind: 'zoomblur', cuts: true, amt: 0.7, decay: 9 }, { kind: 'punch', cuts: true, amt: 0.04, decay: 12 }],
    looks: ['pop', 'clean', 'warm'], music: ['sunny-pop', 'garden-party', 'pizzicato-play', 'indie-strum'],
  },
  handheld: {
    name: 'Handheld, like a phone video', rhythms: [[2], [1, 2, 1], [2, 1, 1]], k: [0.9, 1.1],
    takes: { float: 4, push: 2, macro: 2, reveal: 1, orbitL: 1, orbitR: 1, rack: 1 },
    cuts: { cut: 8, whip: 1 }, beatfx: [{ kind: 'shake', every: 1, amt: 0.25, decay: 4 }],
    looks: ['film', 'warm', 'clean'], music: ['lofi-sunshine', 'indie-strum', 'acoustic-love', 'sunny-pop'],
  },
  luxury: {
    name: 'Luxury: slow push, sparkle, light', rhythms: [[2], [4, 2, 2], [2, 2, 4]], k: [0.7, 0.9],
    takes: { push: 3, rack: 3, macro: 3, orbitL: 2, orbitR: 2, reveal: 2, vertigo: 1 },
    cuts: { cut: 3, dip: 2, fade: 2, burn: 1, leak: 1 }, beatfx: [{ kind: 'glow', every: 2, amt: 0.3, decay: 4 }],
    looks: ['luxe', 'sparkle', 'moody'], music: ['bollywood-sparkle', 'santoor-sunrise', 'koto-breeze'],
  },
  glitch: {
    name: 'Glitch: RGB, strobes, VHS', rhythms: [[0.5, 0.5, 1], [1], [0.5, 0.5, 0.5, 0.5, 1, 1]], k: [1.1, 1.4],
    takes: { snap: 3, whip: 3, dutch: 2, macro: 2, vertigo: 1, push: 1 },
    cuts: { glitch: 4, rgbwhip: 3, pixel: 2, cut: 3, flash: 1 }, beatfx: [{ kind: 'rgb', every: 1, amt: 0.6, decay: 10 }, { kind: 'strobe', from: 8, to: 10, amt: 0.7 }, { kind: 'punch', every: 2, amt: 0.05, decay: 10 }],
    looks: ['vhs', 'pop'], music: ['sitar-funk', 'festive-dhol', 'pizzicato-play'],
  },
};
export const STYLE_IDS = Object.keys(STYLES);

/* ------------------------------ the edit ------------------------------ */

/** Product sizes on a photo, as a share of the photo's width at that distance. */
const SIZE = { earrings: 0.11, necklaces: 0.17, bracelets: 0.13, rings: 0.07, anklets: 0.15 };
/** Which spots suit which kind of product, best first. */
// 'middle' is the subject's centre, often a face: only when nothing else is left.
const SPOTS = {
  necklaces: ['front', 'top', 'top-left', 'top-right', 'beside-left', 'middle'], earrings: ['top-left', 'top-right', 'beside-right', 'beside-left', 'top', 'front'],
  rings: ['beside-right', 'beside-left', 'ground', 'front', 'top'], bracelets: ['beside-left', 'beside-right', 'front', 'ground', 'top'], anklets: ['front', 'beside-left', 'ground', 'top'],
};

/**
 * The shots of a 3D photo edit. scene: the photo's info (spots, subject), P: products ({ category, … }), beats: about
 * how long, r: seeded random, style: a STYLES id, frame: [w, h] of the reel. Returns { shots, items, look, style }.
 */
export function photoEdit({ scene, P, r, style: sid, beats = 20, frame = [1080, 1920], hook, end }) {
  const style = STYLES[sid] ?? STYLES['fast-cut'];
  const k = r.range(...style.k);
  // Where the photo shows in a plain vertical frame: products go there, so the wide shots see them.
  const aspect = frame[0] / frame[1], tx = scene.w >= scene.h ? 0.7 : (0.7 * scene.w) / scene.h, ty = scene.h >= scene.w ? 0.7 : (0.7 * scene.h) / scene.w;
  const half = (Math.min(ty, tx / aspect) * 0.9 * aspect) / tx / 2;
  const visible = scene.spots.filter((s) => Math.abs(s.x - 0.5) < half * 0.85);
  const pool = visible.length ? visible : scene.spots, used = new Set();
  const items = P.map((p, i) => {
    const want = SPOTS[p.category] ?? ['top', 'middle'];
    const sp = want.map((n) => pool.find((s) => s.name === n && !used.has(n))).find(Boolean) ?? pool.find((s) => !used.has(s.name)) ?? pool[i % pool.length];
    used.add(sp.name);
    return { p: i, spot: sp.name, size: (SIZE[p.category] ?? 0.12) * r.range(0.9, 1.15), rot: r.range(-22, 22), sparkle: r.int(3, 5), seed: i, sweep: r.chance(0.6) ? { at: r.range(1, 3), every: r.pick([4, 6]) } : undefined };
  });
  // The middle of the action: between the subject and the products.
  const mid = 'subject';
  const rhythm = r.pick(style.rhythms), weights = Object.entries(style.takes), cutW = Object.entries(style.cuts);
  const shots = [];
  let used2 = 0, last = '';
  // Opening: wide, products land one after another.
  const open = Math.max(2, Math.min(4, 1.5 + P.length));
  shots.push({ take: 'wide', beats: open, about: 0, drop: true });
  used2 += open;
  let i = 0;
  while (used2 < beats - 2) {
    const len = rhythm[i % rhythm.length];
    let take;
    do take = r.weighted(weights); while (take === last && weights.length > 1);
    last = take;
    shots.push({ take, beats: len, about: (Math.floor(i / 2)) % P.length });
    used2 += len;
    i++;
  }
  // Closing: back out wide, for the words at the end.
  shots.push({ take: r.pick(['pull', 'wide', 'slide']), beats: Math.max(2, beats - used2 + 1), about: 0, last: true });
  const out = shots.map((s, n) => {
    const p = `p${s.about}`, other = P.length > 1 ? `p${(s.about + 1) % P.length}` : 'subject';
    const t = TAKES[s.take]({ p, d: `${p}d`, other, mid, k });
    const layer = {
      type: 'scene3d', scene: scene.name, cam: t.cam, focus: t.focus, aperture: t.aperture * r.range(0.9, 1.1),
      items: items.map((it, j) => (s.drop ? { ...it, in: { kind: r.pick(['drop', 'drop', 'pop']), at: 0.6 + j * 0.8, dur: 0.9 } } : it)),
    };
    const cut = n < shots.length - 1 ? r.weighted(cutW) : 'cut';
    return {
      beats: s.beats, take: s.take, layers: [layer],
      ...(cut !== 'cut' ? { out: { kind: s.take === 'whip' || shots[n + 1]?.take === 'whip' ? 'whip' : cut, beats: Math.min(0.5, s.beats * 0.4), dir: r.pick(['l', 'r', 'u', 'd']) } } : {}),
    };
  });
  if (hook) out[0].layers.push(hook);
  if (end) out[out.length - 1].layers.push(...end);
  return { shots: out, items, look: r.pick(style.looks), beatfx: style.beatfx, music: style.music, style: sid, k: +k.toFixed(2) };
}
