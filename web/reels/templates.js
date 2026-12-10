// Studio templates: product reels without a photo, the cut-out on grounds (colour, silk, marble, window light…).
// Reels on your own phone photos are made by takes.js. Each template is a short plan (shots, what moves, what is
// said) with its choices left to the director's seed: ground, palette, font, moves, changes between shots, music.
// To add one: T({ id, family, name, make(c) { return { shots } } }).
// c (director.js): r (seeded random), P (products), A (frame height/width), pal, ink, font, ground(), product(),
// text(), words(), cam(), trans(), end().
import { PALETTES, full } from './library.js';

export const TEMPLATES = {};
const T = (t) => { TEMPLATES[t.id] = { min: 1, ...t }; };
const fx = (c, kind, o = {}) => ({ type: 'fx', kind, n: 18, colours: ['#ffffff', c.pal.accent, c.pal.light], size: 0.03, o: 0.75, seed: c.r.int(0, 99), ...o });
const palettes = (c, n, moods) => c.r.shuffle(PALETTES.filter((p) => !moods || p.moods.some((m) => moods.includes(m)))).slice(0, n).map(full);
/** Where a product layer's k-th brightest point is in the world (for close-ups). */
const spot = (c, L, k = 0) => {
  const p = c.P[L.p ?? 0], b = p.cut?.bright?.[k] ?? [0.5, 0.5], asp = p.cut ? p.cut.h / p.cut.w : 1;
  return { x: L.x + (b[0] - 0.5) * L.w, y: L.y + (b[1] - 0.5) * L.w * asp };
};
const close = (c, L, k = 0, z = 1.7) => { const s = spot(c, L, k); return { from: { x: s.x, y: s.y, z }, to: { x: s.x, y: s.y, z: z * 1.12 }, ease: 'sine' }; };

/* ------------------------------ classic ------------------------------ */

T({
  id: 'hero', family: 'classic', name: 'Hero reveal', moods: ['classic', 'soft', 'minimal', 'luxe'], looks: ['clean', 'warm', 'sparkle', 'luxe'], fonts: ['classic', 'luxe'],
  make(c) {
    const { r, A } = c, g = c.ground(['sweep', 'solid', 'gobo', 'linen', 'silk', 'marble', 'grain', 'mesh']);
    const p = c.product(0, { y: A * 0.56, scale: 1.15, in: { kind: r.pick(['pop', 'zoom', 'blur', 'rise', 'spin']), at: 0.5, dur: 1.2 }, idle: { kind: r.pick(['float', 'breathe', 'sway']), period: 4 }, sparkle: 6, sweep: { at: 2, every: 4, angle: r.range(20, 60) } });
    return {
      shots: [
        { beats: 8, bg: g, cam: c.cam(r.pick(['push', 'pull'])), layers: [p, c.text(c.words(r.pick(['classic', 'gift'])), { y: A * 0.18 }), ...(r.chance(0.5) ? [fx(c, r.pick(['petals', 'glints', 'bokeh', 'dust']))] : [])], out: c.trans('soft') },
        { beats: 4, bg: g, cam: close(c, p, 0, 1.6), layers: [{ ...p, in: undefined, idle: { kind: 'breathe', period: 4, amt: 0.5 }, sparkle: 8 }], out: c.trans('soft') },
        c.end(),
      ],
    };
  },
});

T({
  id: 'tilt', family: 'classic', name: 'Slow tilt down the piece', moods: ['luxe', 'classic', 'romantic'], looks: ['film', 'luxe', 'warm'], fonts: ['classic', 'luxe', 'romantic'],
  make(c) {
    const { r, A } = c, g = c.ground(['silk', 'velvet', 'marble', 'linen', 'gobo']);
    const big = c.product(0, { y: A * 0.5, scale: 1.6, sparkle: 6, idle: { kind: 'sway', period: 8, amt: 0.4 } });
    const down = r.chance(0.5);
    return {
      shots: [
        { beats: 8, bg: g, cam: { from: { y: A * 0.5 + (down ? -0.3 : 0.3), z: 1.3 }, to: { y: A * 0.5 + (down ? 0.28 : -0.28), z: 1.3 }, ease: 'sine' }, layers: [big], out: c.trans('soft', 1) },
        { beats: 6, bg: g, cam: c.cam('pull'), layers: [c.product(0, { y: A * 0.56, scale: 1.05, in: { kind: 'fade', at: 0, dur: 1 } }), c.text(c.words('classic'), { y: A * 0.18 })], out: c.trans('soft') },
        c.end(),
      ],
    };
  },
});


T({
  id: 'colours', family: 'classic', name: 'Colour switch on the beat', moods: ['bold', 'playful', 'soft'], looks: ['pop', 'clean'], fonts: ['bold', 'playful'], music: 'bold',
  make(c) {
    const { r, A } = c, n = r.pick([6, 8]), tilt = r.range(-8, 8);
    const words = c.text(c.words('vibe'), { y: A * 0.16, style: 'pill', box: '#ffffff', color: '#1d1a18', size: 0.06, in: undefined });
    const shots = palettes(c, n, ['soft', 'bold', 'playful', 'summer']).map((pp, i) => ({
      beats: 1, bg: c.ground(['solid', 'grain'], pp), cam: { from: { z: 1.07 }, to: { z: 1.0 }, ease: 'out' },
      layers: [c.product(0, { y: A * 0.54, scale: 1.12, r: i % 2 ? tilt : -tilt, sparkle: 3, sweep: undefined, shadow: { o: 0.35 } }), { ...words, in: i === 0 ? { kind: 'pop', at: 0, dur: 0.4 } : undefined }],
    }));
    return { shots: [...shots, c.end({ beats: 4 })], grade: 'pop' };
  },
});

T({
  id: 'float', family: 'classic', name: 'Dreamy float', moods: ['dreamy', 'soft', 'romantic'], looks: ['dreamy', 'warm'], fonts: ['romantic', 'classic'], music: 'dreamy',
  make(c) {
    const { r, A } = c, g = c.ground(['sky', 'mesh', 'bokeh', 'holo', 'grain']);
    const p = c.product(0, { y: A * 0.54, scale: 1.1, in: { kind: 'rise', at: 0.3, dur: 2 }, idle: { kind: 'float', period: 4, amt: 1.6 }, shadow: { o: 0.18, lift: 0.6 } });
    return {
      shots: [
        { beats: 8, bg: g, cam: c.cam(r.pick(['drift', 'push'])), layers: [fx(c, r.pick(['bubbles', 'petals', 'bokeh', 'glints']), { n: 22 }), p, c.text(c.words(r.pick(['classic', 'gift'])), { y: A * 0.18, size: 0.08 })], out: c.trans('soft', 1) },
        { beats: 6, bg: c.ground(['sky', 'mesh', 'bokeh', 'holo']), cam: c.cam('drift'), layers: [{ ...p, in: { kind: 'fade', at: 0, dur: 1 }, x: 0.5, scale: 1.4, w: p.w * 1.3 }, fx(c, 'glints', { n: 10, size: 0.06 })], out: c.trans('soft') },
        c.end(),
      ],
    };
  },
});

T({
  id: 'drop', family: 'classic', name: 'Drop in', moods: ['playful', 'bold', 'minimal'], looks: ['pop', 'clean'], fonts: ['bold', 'playful'], music: 'quirky',
  make(c) {
    const { r, A, P } = c, g = c.ground(['solid', 'duo', 'terrazzo', 'dots', 'stripes', 'grid', 'check']);
    const shot = (i, at) => ({
      beats: 6, bg: i ? c.ground(['solid', 'duo', 'terrazzo', 'dots', 'grain']) : g, cam: { from: { z: 1.0 }, to: { z: 1.06 }, punch: 0.03 },
      layers: [c.product(i, { y: A * 0.56, scale: 1.05, r: r.range(-10, 10), in: { kind: 'drop', at, dur: 1.2, dist: 1.4 }, idle: { kind: 'hop', period: 4, amt: 0.4 } }), c.text(c.words(i ? 'gift' : 'classic'), { y: A * 0.18, style: r.pick(['plain', 'box', 'pill']), box: '#ffffff', color: '#1d1a18', in: { kind: 'stamp', at: at + 1.2, dur: 0.5 } })],
      out: c.trans('snappy'),
    });
    return { shots: [shot(0, 1), ...(P.length > 1 ? [shot(1, 0.5)] : []), c.end()] };
  },
});

T({
  id: 'macro', family: 'classic', name: 'Close look at the photo', moods: ['classic', 'soft'], looks: ['film', 'warm', 'clean'], fonts: ['classic', 'minimal'], photo: true,
  make(c) {
    const { r, A } = c, src = `product:${c.P[0].id}`;
    const spots = r.shuffle([[0.5, 0.42], [0.42, 0.55], [0.58, 0.5], [0.5, 0.62], [0.45, 0.38]]);
    const photo = (crop) => ({ type: 'photo', src, x: 0.5, y: A / 2, w: 1, h: A, crop });
    return {
      shots: [
        { beats: 6, bg: { kind: 'none' }, layers: [photo({ from: [0.5, 0.5, 1.0], to: [0.5, 0.5, 1.12] }), c.text(c.words('classic'), { y: A * 0.15, style: 'pill', box: 'rgba(255,255,255,0.82)', color: '#2a211d' })], out: c.trans('soft') },
        { beats: 4, bg: { kind: 'none' }, layers: [photo({ from: [...spots[0], 1.6], to: [...spots[1], 1.75] })], out: c.trans('soft') },
        { beats: 4, bg: { kind: 'none' }, layers: [photo({ from: [...spots[2], 1.9], to: [...spots[2], 1.6] })], out: c.trans('soft') },
        c.end(),
      ],
    };
  },
});

T({
  id: 'this-or-that', family: 'classic', name: 'This or that', min: 2, max: 2, moods: ['bold', 'playful', 'soft'], looks: ['pop', 'clean'], fonts: ['bold', 'playful'], music: 'quirky', gift: true,
  make(c) {
    const { r, A, pal } = c;
    const g = c.ground(['duo'], pal, { p0: [0, 0, 0.002, 0] });
    const side = (i, x, at) => [
      c.product(i, { x, y: A * 0.55, scale: 0.62, in: { kind: 'pop', at, dur: 0.8 }, idle: { kind: 'float', period: 4, phase: i * 0.5 } }),
      { type: 'shape', shape: 'circle', w: 0.13, fill: '#ffffff', shadow: true, x, y: A * 0.33, in: { kind: 'pop', at: at + 0.3, dur: 0.6 } },
      { type: 'text', text: String(i + 1), font: 'bagel', size: 0.08, color: '#1d1a18', x, y: A * 0.33, in: { kind: 'pop', at: at + 0.4, dur: 0.6 } },
    ];
    return {
      shots: [
        { beats: 10, bg: g, cam: { from: { z: 1 }, to: { z: 1.04 }, punch: 0.02 }, layers: [...side(0, 0.27, 1), ...side(1, 0.73, 2.5), c.text(c.words('this'), { y: A * 0.15, style: 'pill', box: '#ffffff', color: '#1d1a18', size: 0.07 })], out: c.trans('snappy') },
        c.end({ product: false, ground: c.ground(['solid', 'grain']) }),
      ],
    };
  },
});

T({
  id: 'grid', family: 'classic', name: 'Pick one from the grid', min: 4, max: 9, moods: ['soft', 'playful', 'minimal'], looks: ['clean', 'pop'], fonts: ['bold', 'minimal', 'playful'], music: 'quirky',
  make(c) {
    const { r, A, P, pal } = c, n = P.length >= 9 ? 9 : 4, cols = n === 9 ? 3 : 2, cell = 0.86 / cols, top = A * 0.3;
    const tiles = [], items = [];
    for (let i = 0; i < n; i++) {
      const x = 0.5 + ((i % cols) - (cols - 1) / 2) * cell, y = top + Math.floor(i / cols) * cell + cell / 2;
      tiles.push({ type: 'shape', shape: 'rect', radius: 0.03, w: cell * 0.92, h: cell * 0.92, fill: [pal.light, pal.bg2, '#ffffff'][i % 3], shadow: true, x, y, in: { kind: 'pop', at: 0.5 + i * 0.5, dur: 0.5 } });
      items.push(c.product(i, { x, y, w: cell * 0.7, sparkle: 2, sweep: undefined, shadow: { o: 0.25, blur: 2 }, in: { kind: 'pop', at: 0.7 + i * 0.5, dur: 0.6 } }));
    }
    const pick = r.int(0, n - 1), f = items[pick];
    return {
      shots: [
        { beats: 4 + n * 0.5 + 2, bg: c.ground(['solid', 'grain', 'paper', 'linen']), cam: { from: { z: 1 }, to: { z: 1.02 } }, layers: [...tiles, ...items, c.text(c.words('grid'), { y: A * 0.13, size: 0.07 })], out: { kind: 'zoom', beats: 1 } },
        { beats: 6, bg: c.ground(['sweep', 'solid', 'mesh']), cam: c.cam('push'), layers: [c.product(f.p, { y: A * 0.55, scale: 1.1, in: { kind: 'pop', at: 0.2, dur: 0.8 }, idle: { kind: 'float', period: 4 } }), c.text(c.P[f.p].name ?? '', { y: A * 0.2, size: 0.07 })], out: c.trans('soft') },
        c.end({ product: false }),
      ],
    };
  },
});

T({
  id: 'parade', family: 'classic', name: 'Parade', min: 3, max: 6, moods: ['soft', 'playful', 'bold'], looks: ['clean', 'pop', 'warm'], fonts: ['minimal', 'bold'], music: 'quirky',
  make(c) {
    const { r, A, P } = c, each = 2, g = c.ground(['solid', 'stripes', 'grain', 'sweep', 'terrazzo']);
    const layers = [];
    P.forEach((p, i) => {
      const at = 0.5 + i * each, last = i === P.length - 1;
      layers.push(c.product(i, { y: A * 0.54, scale: 0.95, in: { kind: 'whoosh', at, dur: 0.5, from: 'r', dist: 1.1 }, out: last ? undefined : { kind: 'whoosh', at: at + each - 0.1, dur: 0.45, to: 'l', dist: 1.1 }, idle: { kind: 'sway', period: 2 } }));
      layers.push({ type: 'text', text: p.name ?? `No. ${i + 1}`, font: c.font, size: 0.052, style: 'pill', box: '#ffffff', color: '#1d1a18', x: 0.5, y: A * 0.78, in: { kind: 'pop', at: at + 0.3, dur: 0.4 }, out: last ? undefined : { kind: 'fade', at: at + each - 0.15, dur: 0.2 } });
    });
    layers.push(c.text(c.words('grid'), { y: A * 0.16 }));
    return { shots: [{ beats: 1 + P.length * each + 1, bg: g, cam: { from: { x: 0.45, z: 1.05 }, to: { x: 0.55, z: 1.05 }, ease: 'linear' }, layers, out: c.trans('soft') }, c.end({ product: false })] };
  },
});


T({
  id: 'spotlight', family: 'classic', name: 'Spotlight', moods: ['luxe', 'dark'], looks: ['luxe', 'moody', 'sparkle'], fonts: ['luxe', 'classic'], dark: true, music: 'luxe',
  make(c) {
    const { r, A } = c, g = c.ground(['spot', 'velvet', 'bokeh', 'glitter']);
    const p = c.product(0, { y: A * 0.56, scale: 1.1, in: { kind: 'blur', at: 0.5, dur: 2 }, idle: { kind: 'turntable', period: 8, amt: 0.4 }, sparkle: 8, sparkleSize: 0.2, sweep: { at: 2.5, every: 4, amt: 0.8 }, shadow: { o: 0.5 } });
    return {
      shots: [
        { beats: 8, bg: g, cam: c.cam('push'), layers: [p, c.text(c.words('classic'), { y: A * 0.17, color: c.pal.accent2 ?? '#f3e7d0', in: { kind: 'words', at: 2, stagger: 0.3, each: 'fade' } })], out: c.trans('soft', 1) },
        { beats: 4, bg: g, cam: close(c, p, 0, 1.6), layers: [{ ...p, in: undefined }], out: c.trans('soft') },
        c.end(),
      ],
      grade: 'luxe',
    };
  },
});

T({
  id: 'sunlit', family: 'classic', name: 'Window light', moods: ['classic', 'soft'], looks: ['warm', 'film'], fonts: ['classic', 'romantic', 'minimal'],
  make(c) {
    const { r, A } = c, g = c.ground(['gobo'], c.pal, { speed: 1.5 });
    const hang = c.product(0, { y: A * 0.08, scale: 1.2, pivot: 'hang', in: { kind: 'hang', at: 0.5, dur: 1.5, dist: 0.6 }, idle: { kind: 'swing', period: 6, amt: 0.4 }, sparkle: 5, shadow: { o: 0.25, dx: 0.04, dy: 0.05, blur: 4 } });
    return {
      shots: [
        { beats: 10, bg: g, cam: c.cam(r.pick(['drift', 'still', 'push'])), layers: [hang, c.text(c.words('classic'), { y: A * 0.82, in: { kind: 'words', at: 2, stagger: 0.3, each: 'rise' } })], out: c.trans('soft', 1) },
        c.end({ ground: g }),
      ],
      grade: r.pick(['warm', 'film']),
    };
  },
});

T({
  id: 'water', family: 'classic', name: 'Pool light', moods: ['summer', 'dreamy'], looks: ['clean', 'dreamy'], fonts: ['playful', 'minimal'], music: 'quirky',
  make(c) {
    const { r, A } = c, pal = full(r.pick(PALETTES.filter((p) => ['aqua', 'ocean', 'mint', 'sky'].includes(p.id))));
    const g = c.ground(['caustics'], pal);
    const p = c.product(0, { y: A * 0.55, scale: 1.05, in: { kind: 'rise', at: 0.5, dur: 1.5 }, idle: { kind: 'float', period: 4, amt: 1.4 }, shadow: { o: 0.3, lift: 0.8, col: '#0b3a4a' } });
    return { shots: [{ beats: 10, bg: g, cam: c.cam('drift'), layers: [fx(c, 'bubbles', { n: 16, colours: ['#ffffff'], up: true }), p, c.text(c.words('classic'), { y: A * 0.17, color: '#06323a' })], out: c.trans('soft') }, c.end({ ground: c.ground(['caustics'], pal) })] };
  },
});

T({
  id: 'collection', family: 'classic', name: 'The collection', min: 3, max: 6, moods: ['soft', 'minimal', 'classic'], looks: ['clean', 'warm'], fonts: ['classic', 'minimal'],
  make(c) {
    const { r, A, P } = c, g = c.ground(['linen', 'paper', 'marble', 'solid', 'terrazzo', 'wood']);
    const spots = r.shuffle([[0.3, 0.42], [0.7, 0.45], [0.5, 0.6], [0.28, 0.75], [0.72, 0.78], [0.5, 0.92]]);
    const layers = P.map((p, i) => c.product(i, { x: spots[i][0], y: A * spots[i][1], scale: 0.55, r: r.range(-25, 25), sparkle: 2, sweep: undefined, in: { kind: r.pick(['drop', 'pop', 'stamp']), at: 0.5 + i, dur: 0.8 } }));
    return { shots: [{ beats: 2 + P.length + 3, bg: g, cam: { from: { z: 1.1 }, to: { z: 1 }, ease: 'out' }, layers: [...layers, c.text(c.words('collection'), { y: A * 0.15 })], out: c.trans('soft') }, c.end({ product: false })] };
  },
});

T({
  id: 'editorial', family: 'classic', name: 'Magazine page', moods: ['classic', 'minimal', 'bold'], looks: ['film', 'clean'], fonts: ['classic', 'luxe'],
  make(c) {
    const { r, A, P } = c, g = c.ground(['solid', 'paper', 'grain', 'duo']), big = (P[0].name ?? 'Winniee').split(' ')[0];
    return {
      shots: [
        { beats: 8, bg: g, cam: c.cam('push'), layers: [{ type: 'text', text: big, font: r.pick(['abril', 'cormorant', 'shippori', 'federo']), upper: true, size: 0.2, maxw: 1.1, color: c.pal.accent, x: 0.5, y: A * 0.36, in: { kind: 'fade', at: 0, dur: 1.5 } }, c.product(0, { y: A * 0.56, scale: 1.15, in: { kind: 'rise', at: 1, dur: 1.5 } }), { type: 'text', text: 'No. 01', font: 'jost', size: 0.035, track: 0.3, color: c.ink, x: 0.5, y: A * 0.12, in: { kind: 'fade', at: 1.5, dur: 1 } }], out: c.trans('soft') },
        { beats: 6, bg: g, cam: c.cam('drift'), layers: [c.product(0, { x: 0.36, y: A * 0.5, scale: 0.9 }), { type: 'text', text: c.words('classic'), font: c.font, size: 0.06, maxw: 0.4, align: 'left', color: c.ink, x: 0.78, y: A * 0.5, in: { kind: 'words', at: 0.5, stagger: 0.25, each: 'rise' } }], out: c.trans('soft') },
        c.end(),
      ],
      grade: r.pick(['film', 'clean']),
    };
  },
});

T({
  id: 'kinetic', family: 'classic', name: 'Big words on the beat', moods: ['bold', 'playful'], looks: ['pop', 'clean'], fonts: ['bold'], music: 'bold',
  make(c) {
    const { r, A } = c, words = c.words(r.pick(['classic', 'gift', 'vibe'])).replace(/[.?!,]/g, '').split(/\s+/).slice(0, 5);
    const pals = palettes(c, words.length + 2, ['bold', 'playful', 'summer']), shots = [];
    words.forEach((w, i) => {
      shots.push({ beats: 1, bg: c.ground(['solid'], pals[i]), cam: { from: { z: 1.1 }, to: { z: 1 } }, layers: [{ type: 'text', text: w, font: r.pick(['anton', 'archivo-black', 'bowlby', 'rubik-mono', 'unbounded']), upper: true, size: w.length > 6 ? 0.16 : 0.22, maxw: 0.95, color: pals[i].ink, x: 0.5, y: A / 2, in: { kind: 'stamp', at: 0, dur: 0.3 } }] });
      if (i % 2 === 1) shots.push({ beats: 1, bg: c.ground(['solid', 'grain'], pals[i + 1]), cam: { from: { z: 1.15 }, to: { z: 1 } }, layers: [c.product(0, { y: A * 0.52, scale: 1.2, r: r.range(-12, 12), sweep: undefined })] });
    });
    return { shots: [...shots, { beats: 4, bg: c.ground(['solid', 'grain'], pals[pals.length - 1]), cam: c.cam('push'), layers: [c.product(0, { y: A * 0.55, scale: 1.1, in: { kind: 'pop', at: 0, dur: 0.6 } })] }, c.end()], grade: 'pop' };
  },
});

T({
  id: 'zoom-chain', family: 'classic', name: 'Zoom from one to the next', min: 2, max: 5, moods: ['soft', 'bold', 'playful'], looks: ['clean', 'pop'], fonts: ['minimal', 'bold'], music: 'bold',
  make(c) {
    const { r, A, P } = c, pals = palettes(c, P.length, ['soft', 'bold', 'summer', 'dreamy']), words = c.words('grid');
    const shots = P.map((p, i) => ({ beats: 3, bg: c.ground(['solid', 'mesh', 'grain', 'rays'], pals[i]), cam: { from: { z: 1 }, to: { z: 1.15 }, ease: 'in' }, layers: [c.product(i, { y: A * 0.54, scale: 1.05 }), { ...c.text(words, { y: A * 0.16, style: 'pill', box: '#ffffff', color: '#1d1a18', size: 0.06 }), in: i ? undefined : { kind: 'pop', at: 0, dur: 0.5 } }], out: { kind: 'zoom', beats: 0.75 } }));
    return { shots: [...shots, c.end({ product: false })] };
  },
});

T({
  id: 'reflect', family: 'classic', name: 'Glossy floor', moods: ['luxe', 'dark', 'minimal'], looks: ['luxe', 'moody'], fonts: ['luxe', 'minimal'], dark: true, music: 'luxe',
  make(c) {
    const { A } = c, g = c.ground(['spot', 'sweep', 'velvet']);
    const p = c.product(0, { y: A * 0.6, pivot: [0.5, 1], scale: 0.95, reflect: { o: 0.22, fade: 2.5 }, in: { kind: 'fade', at: 0.5, dur: 1.5 }, idle: { kind: 'turntable', period: 8, amt: 0.35 }, shadow: { o: 0 }, sparkle: 6 });
    return { shots: [{ beats: 10, bg: g, cam: c.cam('push'), layers: [p, c.text(c.words('classic'), { y: A * 0.17, color: '#f3e7d0' })], out: c.trans('soft') }, c.end()], grade: 'luxe' };
  },
});


/* ------------------------------ playful ------------------------------ */




T({
  id: 'stop-motion', family: 'quirky', name: 'Stop motion', max: 4, moods: ['playful', 'soft', 'retro'], looks: ['film', 'warm', 'clean'], fonts: ['retro', 'playful'], music: 'quirky',
  make(c) {
    const { r, A, P } = c, g = c.ground(['paper', 'grid', 'linen', 'check', 'wood']);
    const n = P.length, row = (i) => 0.5 + (i - (n - 1) / 2) * (0.8 / Math.max(1, n));
    const layers = P.map((p, i) => {
      const path = [];
      let x = r.range(0.2, 0.8), y = A * r.range(0.35, 0.85);
      for (let k = 0; k < 6; k++) { path.push({ at: k * 1.5, x, y, r: r.range(-40, 40) }); x = Math.min(0.85, Math.max(0.15, x + r.range(-0.25, 0.25))); y = Math.min(A * 0.88, Math.max(A * 0.32, y + r.range(-0.25, 0.25))); }
      path.push({ at: 9, x: row(i), y: A * 0.6, r: 0, ease: 'out' });
      return c.product(i, { path, scale: n > 2 ? 0.45 : 0.6, sweep: undefined, sparkle: 2, shadow: { o: 0.35, blur: 1.5 }, jitter: 1.2, seed: i });
    });
    return { shots: [{ beats: 12, bg: g, stop: 8, cam: { from: { z: 1 }, to: { z: 1.02 } }, layers: [...layers, c.text(c.words('quirky'), { y: A * 0.15, font: 'special-elite', in: { kind: 'type', at: 0.5, stagger: 0.6, dur: 0.8 }, unit: 'lines' })], out: c.trans('playful') }, c.end({ ground: g })], grade: 'film' };
  },
});

T({
  id: 'meme', family: 'quirky', name: 'Meme', max: 1, moods: ['bold', 'playful', 'retro'], looks: ['vhs', 'pop'], fonts: ['bold'], music: 'bold',
  make(c) {
    const { r, A } = c, [first, second = ''] = c.words('meme').split('\n');
    const g = c.ground(['solid', 'grain', 'rays', 'check']);
    return {
      shots: [
        { beats: 4, bg: { kind: 'solid', c: ['#111111', '#000000', '#222222', '#333333'], p0: [0.2, 0.4, 0, 0] }, layers: [{ type: 'text', text: first, font: 'archivo-black', size: 0.075, color: '#ffffff', x: 0.5, y: A * 0.42, in: { kind: 'words', at: 0.2, stagger: 0.25, each: 'pop' } }, { type: 'text', text: second, font: 'archivo-black', size: 0.075, color: '#ffd23f', x: 0.5, y: A * 0.56, in: { kind: 'words', at: 2, stagger: 0.25, each: 'pop' } }], out: { kind: 'glitch', beats: 0.5 } },
        { beats: 6, bg: g, cam: { from: { z: 1.25 }, to: { z: 1.05 }, punch: 0.06, shake: 0.5 }, layers: [c.product(0, { y: A * 0.52, scale: 1.2, in: { kind: 'stamp', at: 0, dur: 0.4 }, idle: { kind: 'wobble', period: 1 } }), fx(c, 'glints', { n: 10, size: 0.07 })], out: c.trans('playful') },
        c.end(),
      ],
      grade: r.pick(['vhs', 'pop']),
    };
  },
});
