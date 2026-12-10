// Ways to tell a reel. A format is a run of shots (a kind, in which of the chosen places, for how many beats) and
// where the words go. The study of real reels (docs/reel-study.md) adds and sharpens these as it goes.
//
// at: which chosen setting a shot is in (0 = the first; 'each' repeats the shot once per setting; 'last' = the last).

export const FORMATS = {
  world: {
    name: 'One place, many angles',
    about: 'The piece in one place: held up to the light, lying there, in close detail, picked up, worn, given.',
    settings: 'one',
    shots: [
      { kind: 'held', at: 0, role: 'hook', beats: 2, punch: [1] },
      { kind: 'ambient', at: 0, role: 'montage', beats: 2, whip: 'left' },
      { kind: 'macro', at: 0, role: 'montage', beats: 2, speed: 0.8 },
      { kind: 'lying', at: 0, role: 'montage', beats: 2 },
      { kind: 'pickup', at: 0, role: 'montage', beats: 2, speed: 1.4, whip: 'left' },
      { kind: 'held', at: 0, role: 'montage', beats: 4, speed: 0.75, cue: true },
      { kind: 'worn', at: 0, role: 'hero', beats: 4, speed: 0.8 },
      { kind: 'wide', at: 0, role: 'montage', beats: 2, whip: 'up' },
      { kind: 'gift', at: 0, role: 'end', beats: 4, reverse: true },
    ],
    words: { hook: [0, 6], note: 'hero', cta: 'end' },
  },
  anywhere: {
    name: 'Anywhere',
    about: 'The piece stays in the same spot on screen while the world changes every beat: sea, diyas, rain, sand.',
    settings: 'many',
    shots: [
      { kind: 'held', at: 0, role: 'hook', beats: 2, punch: [1] },
      { kind: 'held', at: 'each-but-first', role: 'montage', beats: 2, whip: 'left', match: true },
      { kind: 'worn', at: 'last', role: 'hero', beats: 4, speed: 0.8 },
      { kind: 'gift', at: 'last', role: 'end', beats: 4, reverse: true },
    ],
    words: { hook: [0, 6], note: 'hero', cta: 'end' },
  },
  tryon: {
    name: 'Try-on',
    about: 'Worn in each place, then held up close, then the call.',
    settings: 'many',
    shots: [
      { kind: 'worn', at: 0, role: 'hook', beats: 2, punch: [1] },
      { kind: 'worn', at: 'each-but-first', role: 'montage', beats: 2, whip: 'left' },
      { kind: 'held', at: 0, role: 'hero', beats: 4, speed: 0.75, cue: true },
      { kind: 'reveal', at: 'last', role: 'end', beats: 2, reverse: true },
    ],
    words: { hook: [0, 6], note: 'hero', cta: 'end' },
  },
  gift: {
    name: 'Gift',
    about: 'Opens on the gift box, then the piece in the hand, worn, and the call.',
    settings: 'one',
    shots: [
      { kind: 'gift', at: 0, role: 'hook', beats: 4, reverse: true },
      { kind: 'reveal', at: 0, role: 'montage', beats: 2, reverse: true },
      { kind: 'held', at: 0, role: 'montage', beats: 2, punch: [1] },
      { kind: 'macro', at: 0, role: 'montage', beats: 2, speed: 0.8 },
      { kind: 'worn', at: 0, role: 'hero', beats: 4, speed: 0.8 },
      { kind: 'held', at: 0, role: 'end', beats: 4, speed: 0.75 },
    ],
    words: { hook: [0, 6], note: 'hero', cta: 'end', hookKind: 'gift' },
  },
  detail: {
    name: 'Detail (calm)',
    about: 'Slow and close: macro passes, the light moving, the piece lying still. For satisfying, calm reels.',
    settings: 'one',
    shots: [
      { kind: 'macro', at: 0, role: 'hook', beats: 4, speed: 0.8 },
      { kind: 'ambient', at: 0, role: 'montage', beats: 4 },
      { kind: 'lying', at: 0, role: 'montage', beats: 4 },
      { kind: 'held', at: 0, role: 'hero', beats: 4, speed: 0.75, cue: true },
      { kind: 'worn', at: 0, role: 'end', beats: 4, speed: 0.8 },
    ],
    words: { hook: [0, 8], note: 'hero', cta: 'end', hookKind: 'detail' },
  },
};

/** The shots of a format in the chosen settings: [{ kind, setting, role, beats, ... }]. */
export function shotsOf(formatId, settings) {
  const f = FORMATS[formatId];
  if (!f) throw new Error(`No format ${formatId}; formats: ${Object.keys(FORMATS).join(', ')}`);
  if (!settings?.length) throw new Error('Choose at least one setting');
  const list = f.settings === 'one' ? [settings[0]] : settings, out = [];
  for (const s of f.shots) {
    const where = s.at === 'each-but-first' ? list.slice(1) : s.at === 'each' ? list : s.at === 'last' ? [list.at(-1)] : [list[Math.min(s.at, list.length - 1)]];
    for (const setting of where) out.push({ ...s, setting });
  }
  return out;
}

/* ------------------------------ words ------------------------------ */

const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/** What a design's own description says, in parts: shape, what's inside, metal. Nothing guessed. */
export function factsFrom(p) {
  const t = (p.text ?? '').replace(/\s+/g, ' ').trim();
  const shape = t.match(/^([A-Za-z -]+?)\s+(dangles|drops|studs|hoops|huggies|earrings|pendant|locket|charm|ring|band|cuff|bangle|bracelet|anklet|choker|necklace|chandelier|threaders?|jackets?)/i)?.[1] ?? null;
  const inside = t.match(/\bholding (an? [^,]+|[^,]+)/i)?.[1] ?? t.match(/\bwith (an? [^,]+?) (?:floating|suspended|inside|kept|pressed)/i)?.[1] ?? null;
  const metal = t.match(/\b(rose-gold|gold|silver)-tone\b/i)?.[1]?.toLowerCase() ?? null;
  const material = /resin/i.test(t) ? 'resin' : /glass/i.test(t) ? 'glass' : /enamel/i.test(t) ? 'enamel' : null;
  return { text: t, shape: shape?.toLowerCase() ?? null, inside: inside?.toLowerCase() ?? null, metal, material };
}

/**
 * Three hooks to test against each other (the first two seconds decide a reel), a note for the hero shot, and the
 * call to action. All from the design's description and the place; no claims it doesn't make.
 */
export function wordsFor(p, settingIds, formatId) {
  const f = factsFrom(p), s = (id) => SETTINGS_HOOKS[id] ?? null, fmt = FORMATS[formatId]?.words ?? {};
  const an = (w) => `${/^[aeiou]/i.test(w) ? 'an' : 'a'} ${w}`;
  const what = f.inside && f.shape ? `${cap(f.inside)} in ${an(f.shape)}${f.material ? ` of clear ${f.material}` : ''}` : f.inside ? `${cap(f.inside)}, kept in ${f.material ?? 'resin'}` : f.shape ? `${cap(f.shape)}, in ${f.metal ?? ''}`.replace(/, in $/, '') : null;
  const hooks = [];
  if (fmt.hookKind === 'gift') hooks.push('Wrapped and ready to gift');
  if (fmt.hookKind === 'detail' && what) hooks.push(`Look closer: ${what.toLowerCase()}`);
  if (what) hooks.push(what);
  for (const id of settingIds) if (s(id)) hooks.push(s(id));
  hooks.push(`Which outfit would you wear these with?`);
  const word = (f.inside?.match(/\b(marigold|rose|lavender|tulsi|aster|daisy|jasmine|mogra|clover|feather|fern|leaf|hydrangea|cosmos|dandelion|champa|tuberose|bougainvillea|saffron)\b/)?.[1] ?? f.shape?.split(' ').at(-1) ?? 'yes').toUpperCase();
  return {
    hooks: [...new Set(hooks)].slice(0, 3),
    note: f.inside ? `${cap(f.inside)}${f.material ? `, in clear ${f.material}` : ''}` : cap(f.text.split(',')[0]),
    cta: `Comment ${word}`,
    sub: 'We\'ll send you the details',
  };
}

// Kept here so words don't need the settings module's prompts.
import { SETTINGS } from './settings.mjs';
const SETTINGS_HOOKS = Object.fromEntries(Object.entries(SETTINGS).map(([k, v]) => [k, v.hook]));
