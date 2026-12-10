// The director: turns products (and, if given, one of your phone photos) into a recipe. With a photo, the photo
// becomes a 3D set, the products are put in it, and a motion style cuts many camera takes together on the beat
// (takes.js). Without one, a studio template puts the cut-out on grounds (templates.js). Every open choice (style,
// rhythm, takes, ground, palette, fonts, changes between shots, music, colour grade) comes from the seed: the same
// inputs give the same reel, a new seed a new one. Anything can be pinned (opts) or changed in the recipe afterwards.
import { make as makeGround, forMood, KINDS } from './grounds.js';
import { PALETTES, full, fromProduct, palette as paletteById, fontsFor, LOOKS, WORDS, TAGS, fill, inkOn } from './library.js';
import { rng } from './motion.js';
import { TEMPLATES } from './templates.js';
import { photoEdit, STYLES, STYLE_IDS, TAKES } from './takes.js';

export { TEMPLATES, STYLES, STYLE_IDS, TAKES };

/** Studio templates that can be made with these products. */
export function templatesFor(products, family) {
  return Object.values(TEMPLATES).filter((t) => (!family || t.family === family) && products.length >= (t.min ?? 1) && (!t.cats || products.some((p) => t.cats.includes(p.category))));
}

const MUSIC_MOODS = {
  classic: ['santoor-sunrise', 'acoustic-love', 'koto-breeze', 'bollywood-sparkle', 'lofi-sunshine', 'garden-party'],
  luxe: ['bollywood-sparkle', 'santoor-sunrise', 'koto-breeze', 'acoustic-love'],
  dreamy: ['koto-breeze', 'santoor-sunrise', 'lofi-sunshine', 'tropical-kalimba'],
  quirky: ['sunny-pop', 'pizzicato-play', 'tropical-kalimba', 'indie-strum', 'sitar-funk', 'garden-party'],
  bold: ['sitar-funk', 'indie-strum', 'sunny-pop', 'festive-dhol', 'pizzicato-play'],
};
const BPM = { 'sunny-pop': 112, 'festive-dhol': 120, 'tropical-kalimba': 104, 'indie-strum': 116, 'santoor-sunrise': 100, 'sitar-funk': 118, 'bollywood-sparkle': 108, 'lofi-sunshine': 90, 'pizzicato-play': 124, 'acoustic-love': 96, 'garden-party': 110, 'koto-breeze': 102 };

function chooseMusic(styles, opts, r) {
  const m = opts.music ?? 'composer';
  if (m === 'none') return { source: 'none', bpm: opts.bpm ?? 110 };
  if (typeof m === 'object') return { ...m, bpm: m.bpm ?? 110 };
  if (m === 'library' && opts.tracks?.length) {
    const t = r.pick(opts.tracks.filter((x) => x.bpm));
    if (t) return { source: 'library', file: t.file, name: t.name, start: r.pick(t.starts ?? [0]), bpm: t.bpm };
  }
  const style = opts.song ?? r.pick(styles);
  return { source: 'composer', style, seed: r.int(1, 99999), bpm: BPM[style] ?? 110 };
}

/** Sets a value deep in the recipe: 'shots.0.bg.kind', 'grade.grain', 'music.style'. Numbers and true/false are read as such. */
export function setPath(obj, key, value) {
  const out = structuredClone(obj), parts = key.split('.');
  let o = out;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = /^\d+$/.test(parts[i]) ? +parts[i] : parts[i];
    o[k] ??= /^\d+$/.test(parts[i + 1]) ? [] : {};
    if (typeof o[k] === 'string') o[k] = parts[i] === 'grade' ? { ...LOOKS[o[k]] } : {};
    o = o[k];
  }
  const v = typeof value === 'string' ? (value === 'true' ? true : value === 'false' ? false : value !== '' && !Number.isNaN(+value) ? +value : value) : value;
  o[parts[parts.length - 1]] = v;
  return out;
}

function caption(P, hook, family) {
  const p = P[0], tags = [...TAGS.base.slice(0, 2), ...(TAGS[p.category] ?? []).slice(0, 1), ...(TAGS[family] ?? TAGS.classic).slice(0, 1)].slice(0, 5);
  const names = P.slice(0, 3).map((x) => x.name).filter(Boolean);
  return [hook ? hook.replace(/\n/g, ' ') : null, names.length ? names.join(' · ') : null, tags.join(' ')].filter(Boolean).join('\n\n');
}

/**
 * A recipe. products: [{ id, name, category, colours, cut: { w, h, hang, bright, colours }, ai }].
 * opts: { photo: a scene's info (from lib/reels/scene3d.mjs) to shoot on, style (a motion style), template (studio),
 *         family, seed, seconds, music: 'composer' | 'none' | 'library' | { … }, tracks, song, words, palette, ground,
 *         look, font, size, fps, bpm, set: { 'path.to.field': value } }.
 */
export function direct(products, opts = {}) {
  const recipe = opts.photo ? onPhoto(products, opts) : inStudio(products, opts);
  let out = recipe;
  for (const [k, v] of Object.entries(opts.set ?? {})) out = setPath(out, k, v);
  return out;
}

/* ------------------------------ on a phone photo ------------------------------ */

const HOOK_FONTS = { 'fast-cut': ['archivo-black', 'syne', 'unbounded'], hype: ['anton', 'bowlby', 'archivo-black'], cinematic: ['cormorant-italic', 'shippori', 'federo'], dreamy: ['yellowtail', 'cormorant-italic', 'elsie'], snappy: ['bagel', 'lilita', 'fredoka'], handheld: ['jost', 'space-grotesk', 'special-elite'], luxury: ['cormorant-italic', 'abril', 'federo'], glitch: ['space-mono', 'rubik-mono', 'chakra-petch'] };

function onPhoto(products, opts) {
  const seed = opts.seed ?? 1, scene = opts.photo;
  const r = rng(`${seed}:photo:${scene.name}:${products.map((p) => p.id).join(',')}`);
  const style = opts.style ?? r.pick(STYLE_IDS);
  if (!STYLES[style]) throw new Error(`No motion style called ${style}`);
  const P = products.slice(0, 4);
  const music = chooseMusic(STYLES[style].music, opts, r);
  const bpm = opts.bpm ?? music.bpm ?? 110, size = opts.size ?? [1080, 1920], A = size[1] / size[0];
  const beats = Math.round(((opts.seconds ?? r.pick([9, 11, 13])) * bpm) / 60);
  const font = opts.font ?? r.pick(HOOK_FONTS[style] ?? ['jost']);
  // What the photo is of, from its name (cat.jpg, my-dog-2.jpg): lines that name it only when it is known.
  const thing = opts.subject ?? /(cat|kitten|dog|puppy|apple|banana|orange|lemon|coffee|chai|tea|cake|donut|croissant|cookie|flower|rose|plant|book|shoe|bag|bed|sofa)/i.exec(scene.name)?.[1]?.toLowerCase();
  const pool = (r.chance(0.5) ? WORDS.quirky : WORDS.classic).filter((l) => thing || !l.includes('{prop}'));
  const line = fill(opts.words ?? r.pick(pool), { ...P[0], prop: thing ?? 'photo' });
  const loud = ['hype', 'glitch', 'snappy', 'fast-cut'].includes(style);
  const hook = {
    type: 'text', text: line, font, size: loud ? 0.072 : 0.078, color: loud ? '#1d1a18' : '#ffffff', style: loud ? 'pill' : 'shadow', box: '#ffffff', stroke: 'rgba(0,0,0,0.55)',
    x: 0.5, y: A * 0.16, maxw: 0.84, unit: loud ? 'all' : 'words',
    in: loud ? { kind: 'stamp', at: 0.2, dur: 0.35 } : { kind: 'words', at: 0.3, stagger: 0.22, each: 'rise' }, out: { kind: 'fade', at: 5.5, dur: 0.6 },
  };
  const end = [
    { type: 'text', text: 'Winniee', font: 'cormorant', weight: 600, size: 0.12, color: '#ffffff', style: 'shadow', stroke: 'rgba(0,0,0,0.5)', x: 0.5, y: A * 0.2, track: 0.04, in: { kind: 'fade', at: 0.2, dur: 0.8 } },
    { type: 'text', text: fill(r.pick(WORDS.end.slice(1)), P[0]), font: 'jost', size: 0.045, color: '#ffffff', style: 'shadow', stroke: 'rgba(0,0,0,0.55)', x: 0.5, y: A * 0.28, in: { kind: 'rise', at: 0.6, dur: 0.7 } },
  ];
  const edit = photoEdit({ scene, P, r, style, beats, frame: size, hook, end });
  return {
    v: 2, id: `${scene.name}.${style}.${seed}`, kind: 'photo', style, seed, size, fps: opts.fps ?? 30, bpm, blur: opts.blur ?? 0.7,
    products: P.map((p) => p.id), photo: scene.name, music, grade: opts.look ?? edit.look, beatfx: edit.beatfx, font,
    shots: edit.shots, caption: caption(P, line, 'quirky'), ai: P.some((p) => p.ai),
  };
}

/* ------------------------------ in the studio ------------------------------ */

function inStudio(products, opts) {
  const seed = opts.seed ?? 1;
  const list = templatesFor(products, opts.family);
  if (!list.length) throw new Error('No template fits these products');
  const pickT = rng(`${seed}:template:${products.map((p) => p.id).join(',')}`);
  const tpl = opts.template ? TEMPLATES[opts.template] : pickT.pick(list);
  if (!tpl) throw new Error(`No template called ${opts.template}`);
  if (products.length < (tpl.min ?? 1)) throw new Error(`${tpl.id} needs ${tpl.min} products`);
  const r = rng(`${seed}:${tpl.id}:${products.map((p) => p.id).join(',')}`);
  const size = opts.size ?? [1080, 1920], A = size[1] / size[0];
  const P = products.slice(0, tpl.max ?? products.length);
  const music = chooseMusic(MUSIC_MOODS[tpl.music ?? tpl.family] ?? MUSIC_MOODS.classic, opts, r);
  const bpm = opts.bpm ?? music.bpm ?? 110;
  const pal = full(opts.palette ? paletteById(opts.palette) ?? PALETTES[0] : r.chance(tpl.ownColours ?? 0.35) && P[0]?.cut?.colours?.length ? fromProduct(P[0].cut.colours, r, { dark: tpl.dark ? true : undefined }) : r.pick(PALETTES.filter((p) => p.moods.some((m) => (tpl.moods ?? ['classic']).includes(m)))) ?? PALETTES[0]);
  const look = opts.look ?? r.pick(tpl.looks ?? ['clean', 'warm']);
  const font = opts.font ?? r.pick(fontsFor(...(tpl.fonts ?? ['classic'])));
  const c = context({ r, P, A, bpm, pal, font, opts, look });
  const made = tpl.make(c);
  return {
    v: 2, id: `${tpl.id}.${seed}`, kind: 'studio', template: tpl.id, family: tpl.family, seed, size, fps: opts.fps ?? 30, bpm,
    products: P.map((p) => p.id), music, grade: made.grade ?? look, palette: pal.id, font, beatfx: opts.style ? STYLES[opts.style]?.beatfx : made.beatfx,
    shots: made.shots ?? made, caption: caption(P, made.hook ?? c.used.hook, tpl.family), ai: P.some((p) => p.ai), stop: made.stop,
  };
}

const SIZE = { earrings: 0.62, necklaces: 0.7, bracelets: 0.66, rings: 0.44, anklets: 0.78 };
const TRANS = { soft: ['fade', 'blur', 'dissolve', 'wipe', 'leak', 'dip'], snappy: ['whip', 'zoom', 'push', 'flash', 'spin', 'pull', 'rgbwhip'], playful: ['whip', 'iris', 'heart', 'blinds', 'pixel', 'glitch', 'doors', 'ripple', 'slices', 'flip', 'cube', 'bounce'] };

function context({ r, P, A, bpm, pal, font, opts, look }) {
  const used = {};
  const c = {
    r, P, A, bpm, pal, font, look, used, opts,
    ink: pal.ink ?? inkOn(pal.bg),
    ground(kinds, p = pal, extra = {}) {
      const list = Array.isArray(kinds) ? kinds : forMood(kinds);
      const kind = opts.ground ?? r.pick(list.length ? list : KINDS);
      return { ...makeGround(kind, p, r), ...extra };
    },
    product(i, o = {}) {
      const p = P[i % P.length];
      return { type: 'product', p: i % P.length, x: 0.5, y: A * 0.52, w: (SIZE[p.category] ?? 0.6) * (o.scale ?? 1), sparkle: r.int(3, 7), sweep: r.chance(0.7) ? { at: r.range(0.5, 2), every: r.pick([4, 6, 8]), angle: r.range(20, 60) } : undefined, seed: r.int(0, 99), ...o };
    },
    text(text, o = {}) {
      return { type: 'text', text, font, size: 0.074, color: c.ink, x: 0.5, y: A * 0.17, maxw: 0.82, in: { kind: 'words', at: 0.3, stagger: 0.22, each: r.pick(['pop', 'rise', 'fade', 'drop']) }, ...o };
    },
    words(kind, extra = {}) {
      const t = fill(opts.words ?? r.pick(WORDS[kind] ?? WORDS.classic), { ...P[0], ...extra });
      used.hook ??= t;
      return t;
    },
    trans(kind = 'soft', beats) { return { kind: opts.trans ?? r.pick(TRANS[kind] ?? TRANS.soft), beats: beats ?? r.pick([0.5, 0.75, 1]), dir: r.pick(['l', 'r', 'u', 'd']) }; },
    cam(kind = r.pick(['push', 'pull', 'drift', 'tilt', 'still'])) {
      const y = A / 2;
      switch (kind) {
        case 'push': return { from: { z: 1 }, to: { z: r.range(1.08, 1.2) }, ease: 'inOut' };
        case 'pull': return { from: { z: r.range(1.15, 1.3) }, to: { z: 1 }, ease: 'out' };
        case 'drift': { const d = r.pick([-1, 1]) * r.range(0.03, 0.07); return { from: { x: 0.5 - d, z: 1.08 }, to: { x: 0.5 + d, z: 1.08 }, ease: 'sine' }; }
        case 'tilt': return { from: { y: y - 0.08, z: 1.1 }, to: { y: y + 0.06, z: 1.1 }, ease: 'sine' };
        case 'handheld': return { from: { z: 1.05 }, to: { z: 1.08 }, shake: 1 };
        default: return { from: { z: 1.02 }, to: { z: 1.04 } };
      }
    },
    end(o = {}) {
      const g = o.ground ?? c.ground(['solid', 'sweep', 'grain', 'paper', 'linen'], pal);
      const line = fill(r.pick(WORDS.end.slice(1)), P[0]);
      return {
        beats: o.beats ?? 4, bg: g, cam: { from: { z: 1.04 }, to: { z: 1 } },
        layers: [
          ...(o.product === false ? [] : [c.product(0, { y: A * 0.56, scale: 0.75, in: { kind: 'pop', at: 0, dur: 0.6 }, idle: { kind: 'float', period: 4 } })]),
          { type: 'text', text: 'Winniee', font: o.brandFont ?? 'cormorant', weight: 600, size: 0.13, color: c.ink, x: 0.5, y: A * 0.2, track: 0.04, in: { kind: 'fade', at: 0.2, dur: 1 } },
          { type: 'text', text: line, font: o.lineFont ?? 'jost', size: 0.045, color: c.ink, x: 0.5, y: A * 0.29, in: { kind: 'rise', at: 0.8, dur: 0.8 } },
        ],
      };
    },
  };
  return c;
}
