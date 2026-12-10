// Many different reels from one set of clips, for free: each template is a different story (pick-one, gift, outfit,
// detail) with its own hook, order, music and call to action. The words come from the design's own facts only.
//
//   node lib/reels/cli.mjs remix <slug> [--count 4] [--seed 1]
//
// A template names the clips it wants by role; the clips are the ones in data/reels/flow/clips/<slug>/ (AI motion
// clips from Flow and still-*.mp4 inserts made from free background photos).
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../paths.mjs';
import { designOf } from './clips.mjs';

export const RECIPES = path.join(DATA, 'reels', 'flow', 'recipes');

// Tracks from Openverse with the section that scored best (see lib/reels/music.mjs, beats.py).
export const TRACKS = [
  { file: 'data/reels/music/bright-inspiration-soundrider-dope.mp3', start: 145.75, bpm: 129.2 },
  { file: 'data/reels/music/uptown-guitar-mix-himi.mp3', start: 11.97, bpm: 99.38 },
  { file: 'data/reels/music/bright-sun-80-m-o-r-s.mp3', start: 89.98, bpm: 123.05 },
  { file: 'data/reels/music/lucky-acoustic-jesse-keller.mp3', start: 138.83, bpm: 92.29 },
  { file: 'data/reels/music/cow-boy-fest-dorine-levy.mp3', start: 165.71, bpm: 99.38 },
];

const shot = (clip, from, beats, more = {}) => ({ clip, from, beats, ...more });
const HERO = (beats = 6) => shot('spin-orbit-gold.mp4', 1.7, beats, { speed: 0.75, riser: true, cue: { at: 2.9, sound: 'shimmer' }, push: 0.06 });

/** The templates: (facts) → { name, hook, shots, texts }. Beats count from the reel's start. */
export const TEMPLATES = {
  'pick-one': (f) => ({
    hook: f.both ? 'Silver or gold?' : f.line,
    shots: [
      shot('spin-orbit-gold.mp4', 2.9, 2, { punch: [1] }),
      shot('swoop-orbit-silver.mp4', 0.15, 2, { whip: 'left' }),
      shot('spin-orbit-gold.mp4', 0.9, 2, { speed: 1.3 }),
      shot('still-marble-push.mp4', 0.2, 2),
      shot('hand-lift-gold.mp4', 1.3, 2, { speed: 1.5, whip: 'left' }),
      HERO(6),
      shot('still-gift-box-rise.mp4', 0.3, 2, { whip: 'up' }),
      shot('push-orbit-styled.mp4', 3.68, 4, { speed: 0.66, punch: [2] }),
      shot('hand-lift-gold.mp4', 3.52, 4, { speed: 0.75 }),
    ],
    texts: (h) => [
      { text: h, style: 'hook', at: 0, beats: 8 },
      { text: 'Silver', style: 'tag', at: 2, beats: 2 }, { text: 'Gold', style: 'tag', at: 4, beats: 2 }, { text: 'Silver', style: 'tag', at: 6, beats: 2 },
      { text: f.see, style: 'note', at: 12, beats: 4 },
      { text: f.both ? 'Comment SILVER or GOLD' : f.cta, style: 'cta', at: 16, beats: 10 },
      { text: f.soon, style: 'tag', at: 18, beats: 8, y: 0.19 },
    ],
  }),
  gift: (f) => ({
    hook: 'Wrapped and ready to gift',
    shots: [
      shot('still-gift-box-rise.mp4', 0.1, 2),
      shot('spin-orbit-gold.mp4', 0.9, 2, { speed: 1.3, punch: [1] }),
      shot('still-marble-push.mp4', 0.3, 2, { whip: 'left' }),
      shot('swoop-orbit-silver.mp4', 0.2, 2),
      HERO(4),
      shot('push-orbit-styled.mp4', 0.1, 2, { speed: 1.2, whip: 'left', shake: 4 }),
      shot('still-linen-chai-orbit.mp4', 0.3, 4),
      shot('hand-lift-gold.mp4', 3.52, 4, { speed: 0.75 }),
    ],
    texts: (h) => [
      { text: h, style: 'hook', at: 0, beats: 8 },
      { text: f.see, style: 'note', at: 9, beats: 3 },
      { text: f.cta, style: 'cta', at: 14, beats: 8 },
      { text: f.soon, style: 'tag', at: 16, beats: 6, y: 0.19 },
    ],
  }),
  outfit: (f) => ({
    hook: f.outfit ? `POV: your ${f.outfit} needed this` : f.line,
    shots: [
      shot('still-cafe-hand-slide.mp4', 0.2, 2),
      shot('spin-orbit-gold.mp4', 2.9, 2, { punch: [1] }),
      shot('swoop-orbit-silver.mp4', 0.15, 2, { whip: 'left' }),
      shot('still-linen-chai-orbit.mp4', 0.2, 2),
      shot('hand-lift-gold.mp4', 1.3, 2, { speed: 1.5, whip: 'up' }),
      HERO(6),
      shot('push-orbit-styled.mp4', 3.68, 4, { speed: 0.66 }),
      shot('still-marble-push.mp4', 0.5, 4, { punch: [2] }),
    ],
    texts: (h) => [
      { text: h, style: 'hook', at: 0, beats: 8 },
      { text: f.see, style: 'note', at: 12, beats: 4 },
      { text: f.cta, style: 'cta', at: 16, beats: 8 },
      { text: f.soon, style: 'tag', at: 18, beats: 6, y: 0.19 },
    ],
  }),
  detail: (f) => ({
    hook: f.detail,
    shots: [
      shot('push-orbit-styled.mp4', 0.1, 2, { speed: 1.2, shake: 4 }),
      shot('still-marble-push.mp4', 0.2, 2, { punch: [1] }),
      shot('swoop-orbit-silver.mp4', 0.2, 2, { whip: 'left' }),
      shot('spin-orbit-gold.mp4', 0.9, 2, { speed: 1.3 }),
      HERO(6),
      shot('still-gift-box-rise.mp4', 0.3, 2, { whip: 'up' }),
      shot('hand-lift-gold.mp4', 3.52, 4, { speed: 0.75 }),
    ],
    texts: (h) => [
      { text: h, style: 'hook', at: 0, beats: 8 },
      { text: f.both ? 'Comment SILVER or GOLD' : f.cta, style: 'cta', at: 14, beats: 6 },
      { text: f.soon, style: 'tag', at: 16, beats: 4, y: 0.19 },
    ],
  }),
};

/** What the design itself says, turned into on-screen words. Nothing it doesn't say. */
export function factsOf(slug) {
  const d = designOf(slug) ?? {};
  const see = d.facts?.see ?? [];
  const name = (d.name ?? slug).replace(/-/g, ' ');
  const flower = see.find((s) => /in clear resin/.test(s))?.replace(/^a /, '') ?? null;
  return {
    name,
    both: fs.existsSync(path.join(DATA, 'designs', slug, 'more-variant-gold.jpg')),
    line: d.facts?.lines?.find((l) => l[0] === 'visual')?.[2] ?? name,
    see: (() => {
      if (!see.length) return name;
      const cap = (t) => t[0].toUpperCase() + t.slice(1), bare = (t) => t.replace(/^(a little|a|an|the) /, '');
      const m = see[0].match(/^(.*) in clear resin$/);
      if (m && see[1]) return `${cap(m[1])} and ${bare(see[1])}\nin clear resin`;
      return cap(see[0]);
    })(),
    detail: flower ? `Clear resin. One ${flower.replace(/ in clear resin$/, '')}.` : name,
    outfit: (d.facts?.outfits?.[1] ?? d.facts?.outfits?.[0] ?? '').replace(/^(a|an|the) /, '') || null,
    cta: `Comment ${(name.split(' ')[1] ?? 'YES').toUpperCase()}`,
    soon: d.availability === 'coming-soon' ? 'Get it first · coming soon' : 'Link in bio',
  };
}

/** count recipes for a design: a different template and track each, written to data/reels/flow/recipes/. */
export function remix(slug, { count = 4, seed = 1 } = {}) {
  const f = factsOf(slug), names = Object.keys(TEMPLATES), out = [];
  for (let k = 0; k < count; k++) {
    const t = names[(k + seed - 1) % names.length], track = TRACKS[(k + seed - 1) % TRACKS.length], tpl = TEMPLATES[t](f);
    const recipe = {
      name: `remix-${t}-${path.basename(track.file, '.mp3').split('-').slice(0, 2).join('-')}`,
      slug, template: t, music: { file: track.file, start: track.start },
      shots: tpl.shots, texts: tpl.texts(tpl.hook), sfx: 'auto',
    };
    fs.mkdirSync(RECIPES, { recursive: true });
    const file = path.join(RECIPES, `${slug}-${recipe.name}.json`);
    fs.writeFileSync(file, JSON.stringify(recipe, null, 1));
    out.push({ file, recipe });
  }
  return out;
}
