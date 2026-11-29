// Design styles. A style dresses a whole post: its grounds, lettering, frames and effects. It belongs to the document,
// not to its layers, so any post can change style at any time and keeps everything else. Works in the browser and in Node.
import { hash } from './data.js';

/**
 * tones: the style's own colours. ground…ground4: grounds in turn; panel: tiles and cards; ink, soft: words; a–d: accents.
 * head, body: lettering (fx: its effect, see engine/type.js; scale: size against the brand's serif; upper, lower, lead, track in em/100).
 * piece: what a cut-out gets (engine/draw.js). shape: what tiles and plates get. trans: how scenes come in, in turn.
 * goes: formats and kinds of piece it suits, for suggestions. over: drawn over everything (engine/art.js).
 */
const S = (id, name, o) => ({ id, name, dark: false, trans: ['slide', 'left'], goes: [], ...o });
export const STYLES = [
  S('skeuo', 'Skeuomorphism', {
    dark: true, tones: { ground: '#6b4226', ground2: '#2f4a3c', ground3: '#7d4f2c', ground4: '#5a2530', panel: '#efe3cc', paper: '#f7ecd6', ink: '#f6e7c8', soft: '#dcc7a0', a: '#e9c987', b: '#c9a05a', c: '#8a5a33', d: '#3c2616' },
    head: { font: 'Abril Fatface', weight: 400, fx: 'foil', scale: 0.86, lead: 1.04 }, body: { font: 'Jost', weight: 500, fx: 'press' }, shape: { kind: 'tray' }, trans: ['fade', 'slide'], goes: ['card', 'how', 'box', 'statement', 'amber', 'festive'],
  }),
  S('neu', 'Neumorphism', {
    tones: { ground: '#e7eaf1', ground2: '#e6edea', ground3: '#f0e8e6', ground4: '#ebe7f2', panel: '#eef1f6', paper: '#ffffff', deep: '#dfe4f2', ink: '#3c4356', soft: '#78809a', a: '#5b6ee1', b: '#8f9be8', c: '#f2a5b5', d: '#7cc6b0' },
    head: { font: 'Nunito', weight: 800, fx: 'neu', scale: 0.82, lead: 1.06 }, body: { font: 'Nunito', weight: 600 }, shape: { kind: 'neu' }, piece: { type: 'soft' }, trans: ['fade'], goes: ['nosize', 'how', 'budget', 'translucent', 'everyday', 'minimal'],
  }),
  S('nouveau', 'Art Nouveau', {
    tones: { ground: '#f3e7cb', ground2: '#e3e2c2', ground3: '#f0d9b5', ground4: '#ecd2c0', panel: '#fbf3df', paper: '#fdf7e8', ink: '#3a2a18', soft: '#6d573a', a: '#5d6b36', b: '#b8873a', c: '#a44a2d', d: '#2f6460' },
    head: { font: 'Elsie Swash Caps', weight: 900, scale: 0.86, lead: 1.02, align: 'center' }, body: { font: 'Federo', weight: 400, align: 'center' }, shape: { kind: 'frame' }, trans: ['fade', 'slide'], goes: ['her', 'story', 'card', 'botanical', 'floral', 'romantic'],
  }),
  S('chrome', 'Liquid chrome', {
    dark: true, tones: { ground: '#0c0e14', ground2: '#141826', ground3: '#1b1626', ground4: '#101b22', panel: '#1c2130', paper: '#f2f5fb', ink: '#f3f6fc', soft: '#aab4c8', a: '#b7c6ff', b: '#e6b8ff', c: '#8ef0ff', d: '#4c5776' },
    head: { font: 'Unbounded', weight: 800, fx: 'chrome', scale: 0.62, lead: 1.08 }, body: { font: 'Space Grotesk', weight: 500 }, shape: { kind: 'glass' }, piece: { type: 'glow', tone: 'a' }, trans: ['zoom', 'fade'], goes: ['macro', 'guess', 'which', 'translucent', 'statement'],
  }),
  S('destijl', 'De Stijl', {
    tones: { ground: '#f4f1e8', ground2: '#f4f1e8', ground3: '#f4f1e8', ground4: '#f4f1e8', panel: '#fbfaf5', paper: '#fbfaf5', ink: '#111111', soft: '#3d3d3d', a: '#1f4aa8', b: '#f4c918', c: '#d62828', d: '#111111' },
    head: { font: 'Archivo Black', weight: 400, upper: true, scale: 0.66, lead: 1.0, track: -2 }, body: { font: 'Archivo', weight: 600 }, shape: { kind: 'block' }, trans: ['cut', 'left'], goes: ['which', 'budget', 'match', 'geometric', 'everyday'],
  }),
  S('memphis', 'Memphis', {
    tones: { ground: '#ffe3ec', ground2: '#d6f5ef', ground3: '#fff3c4', ground4: '#e6dcff', panel: '#ffffff', paper: '#ffffff', ink: '#17141f', soft: '#4b4658', a: '#6b3df5', b: '#ffcf33', c: '#ff4f81', d: '#16c0ad' },
    head: { font: 'Bowlby One', weight: 400, fx: 'hard', scale: 0.66, lead: 1.04 }, body: { font: 'Fredoka', weight: 600 }, shape: { kind: 'pop' }, piece: { type: 'sticker', tone: 'paper' }, trans: ['left', 'zoom'], goes: ['which', 'guess', 'finder', 'ask', 'playful', 'bright'],
  }),
  S('psych', 'Psychedelic', {
    tones: { ground: '#ff6a13', ground2: '#e5007d', ground3: '#ffc400', ground4: '#7a2bbf', panel: '#fff1c9', paper: '#fff4d6', ink: '#3b0a45', soft: '#5e1c5a', a: '#e5007d', b: '#ffc400', c: '#00a6a6', d: '#7a2bbf' },
    head: { font: 'Shrikhand', weight: 400, fx: 'wave', scale: 0.8, lead: 1.36, align: 'center' }, body: { font: 'Fredoka', weight: 600, align: 'center' }, shape: { kind: 'blob' }, piece: { type: 'sticker', tone: 'paper' }, trans: ['zoom', 'fade'], goes: ['look', 'guess', 'bright', 'playful', 'statement'],
  }),
  S('vapor', 'Vaporwave', {
    dark: true, tones: { ground: '#2b0b4f', ground2: '#1a1150', ground3: '#4a0f57', ground4: '#132a63', panel: '#3a1769', paper: '#fff0fb', ink: '#fff0fb', soft: '#e3b8ff', a: '#ff5fd2', b: '#ffd166', c: '#2de2e6', d: '#8a4bff' },
    head: { font: 'Orbitron', weight: 900, fx: 'retro', scale: 0.62, lead: 1.1, upper: true }, body: { font: 'Space Grotesk', weight: 500 }, shape: { kind: 'window' }, piece: { type: 'glow', tone: 'c' }, trans: ['zoom', 'slide'], goes: ['her', 'guess', 'macro', 'translucent', 'romantic'],
  }),
  S('steam', 'Steampunk', {
    dark: true, tones: { ground: '#3a281a', ground2: '#2a2a25', ground3: '#4a2f1b', ground4: '#33241f', panel: '#e9d9b6', paper: '#f0e2c2', ink: '#f2dfb4', soft: '#d2b483', a: '#d9a441', b: '#b87333', c: '#8c5a2b', d: '#5f7a6a' },
    head: { font: 'Smythe', weight: 400, fx: 'brass', scale: 0.92, lead: 1.02 }, body: { font: 'Special Elite', weight: 400 }, shape: { kind: 'plate' }, trans: ['slide', 'left'], goes: ['how', 'story', 'amber', 'statement', 'vintage'],
  }),
  S('grunge', 'Grunge', {
    tones: { ground: '#ded8cc', ground2: '#cfd0c6', ground3: '#e5dcc3', ground4: '#d8cdc8', panel: '#efe9dc', paper: '#f5f0e4', ink: '#161412', soft: '#3f3a34', a: '#c4261d', b: '#e0b400', c: '#1f1b18', d: '#4d5a3c' },
    head: { font: 'Rubik Dirt', weight: 400, upper: true, scale: 0.74, lead: 0.98, fx: 'worn' }, body: { font: 'Special Elite', weight: 400 }, shape: { kind: 'taped' }, piece: { type: 'torn', tone: 'paper' }, trans: ['cut', 'left'], goes: ['card', 'hint', 'ask', 'statement', 'bold'],
  }),
  S('paper', 'Paper cutout', {
    tones: { ground: '#fbe3d0', ground2: '#d5ebe2', ground3: '#fdeec4', ground4: '#f6cfd0', panel: '#fffaf0', paper: '#fffaf0', ink: '#3a2b3f', soft: '#6c5a6d', a: '#e4573d', b: '#f2b134', c: '#2a9d8f', d: '#7d5ba6' },
    head: { font: 'Lilita One', weight: 400, fx: 'cut', scale: 0.8, lead: 1.06 }, body: { font: 'Fredoka', weight: 600 }, shape: { kind: 'sheet' }, piece: { type: 'sticker', tone: 'paper', lift: true }, trans: ['slide', 'left'], goes: ['card', 'finder', 'date', 'botanical', 'floral', 'playful'],
  }),
  S('glitch', 'Glitch', {
    dark: true, tones: { ground: '#07080c', ground2: '#0b0a14', ground3: '#0a1012', ground4: '#120811', panel: '#14151d', paper: '#f4f7ff', ink: '#f4f7ff', soft: '#9aa3b8', a: '#00f0ff', b: '#e6ff00', c: '#ff0f5b', d: '#6d5cff' },
    head: { font: 'Chakra Petch', weight: 700, fx: 'glitch', upper: true, scale: 0.82, lead: 1.02 }, body: { font: 'Share Tech Mono', weight: 400 }, shape: { kind: 'hud' }, piece: { type: 'ghost' }, trans: ['cut', 'zoom'], goes: ['guess', 'macro', 'ask', 'bold', 'statement'],
  }),
  S('anti', 'Anti-design', {
    tones: { ground: '#00e676', ground2: '#ff2bd6', ground3: '#ffe600', ground4: '#c9c9c9', panel: '#ffffff', paper: '#ffffff', ink: '#0000e6', soft: '#111111', a: '#ff2bd6', b: '#ffe600', c: '#0000e6', d: '#ff3b00' },
    head: { font: 'Syne', weight: 800, fx: 'tilt', scale: 0.78, lead: 0.96 }, body: { font: 'Times New Roman', weight: 400 }, shape: { kind: 'os' }, piece: { type: 'hard', tone: 'c' }, trans: ['cut', 'left'], goes: ['ask', 'which', 'hint', 'playful', 'bold'],
  }),
  S('inflate', '3D inflated', {
    tones: { ground: '#ffd9ea', ground2: '#cfeeff', ground3: '#fff0bd', ground4: '#e4d8ff', panel: '#fff6fb', paper: '#ffffff', ink: '#3a1d4d', soft: '#6c4a80', a: '#ff5fa8', b: '#ffc53d', c: '#4fb8ff', d: '#9b6bff' },
    head: { font: 'Bagel Fat One', weight: 400, fx: 'inflate', scale: 0.86, lead: 1.0 }, body: { font: 'Fredoka', weight: 600 }, shape: { kind: 'puff' }, trans: ['zoom', 'slide'], goes: ['guess', 'finder', 'which', 'playful', 'bright', 'romantic'],
  }),
  S('iso', 'Isometric', {
    tones: { ground: '#e9e4ff', ground2: '#d9f2ea', ground3: '#ffe9d6', ground4: '#dfeaff', panel: '#ffffff', paper: '#ffffff', ink: '#272052', soft: '#5a5488', a: '#6c5ce7', b: '#ffb347', c: '#ff7a8a', d: '#2bb7a3' },
    head: { font: 'Rubik Mono One', weight: 400, fx: 'block', scale: 0.56, lead: 1.14 }, body: { font: 'Space Grotesk', weight: 600 }, shape: { kind: 'block3' }, trans: ['slide', 'left'], goes: ['budget', 'nosize', 'how', 'box', 'geometric', 'everyday'],
  }),
  S('ukiyo', 'Ukiyo-e', {
    tones: { ground: '#efe2c6', ground2: '#dfe0c4', ground3: '#ecd5b0', ground4: '#e8cdb8', panel: '#f8efd9', paper: '#fbf4e2', ink: '#1d2a3f', soft: '#4c5563', a: '#1f3f6e', b: '#c8402a', c: '#4f7f86', d: '#8c6a3a' },
    head: { font: 'Zen Antique', weight: 400, scale: 0.86, lead: 1.04 }, body: { font: 'Shippori Mincho', weight: 600 }, shape: { kind: 'frame' }, piece: { type: 'line', tone: 'ink' }, trans: ['fade', 'slide'], goes: ['story', 'her', 'date', 'botanical', 'floral', 'tender'],
  }),
  S('brutal', 'Brutalism', {
    tones: { ground: '#f2f2ef', ground2: '#ffe600', ground3: '#c9c7c0', ground4: '#ff5a36', panel: '#ffffff', paper: '#ffffff', ink: '#0a0a0a', soft: '#2b2b2b', a: '#0a0a0a', b: '#ffe600', c: '#ff3b1f', d: '#2b59ff' },
    head: { font: 'Anton', weight: 400, upper: true, scale: 1.02, lead: 0.98, track: -1 }, body: { font: 'Space Mono', weight: 700 }, shape: { kind: 'brick' }, piece: { type: 'hard', tone: 'ink' }, trans: ['cut', 'slide'], goes: ['budget', 'which', 'hint', 'guess', 'bold', 'statement'],
  }),
  S('bauhaus', 'Bauhaus', {
    tones: { ground: '#f3e9d6', ground2: '#f3e9d6', ground3: '#f0dfc0', ground4: '#e9e2d4', panel: '#fbf5e8', paper: '#fbf5e8', ink: '#16130f', soft: '#4b4339', a: '#1f4e9c', b: '#f0b323', c: '#d5392c', d: '#16130f' },
    head: { font: 'Josefin Sans', weight: 700, lower: true, scale: 0.84, lead: 1.0, track: -1 }, body: { font: 'Josefin Sans', weight: 600 }, shape: { kind: 'block' }, trans: ['left', 'slide'], goes: ['finder', 'match', 'budget', 'geometric', 'everyday', 'minimal'],
  }),
  S('midcentury', 'Mid-century modern', {
    tones: { ground: '#f4e6c8', ground2: '#d9d3ad', ground3: '#f0cf9a', ground4: '#e9c7a8', panel: '#fbf2dc', paper: '#fbf2dc', ink: '#33251a', soft: '#6b523b', a: '#1f6f6b', b: '#d99a2b', c: '#c9532b', d: '#6b3e23' },
    head: { font: 'Yellowtail', weight: 400, scale: 1.0, lead: 1.16 }, body: { font: 'Jost', weight: 500 }, shape: { kind: 'round' }, trans: ['slide', 'fade'], goes: ['look', 'finder', 'match', 'amber', 'vintage', 'everyday'],
  }),
];
const BY = new Map(STYLES.map((s) => [s.id, s]));
export const style = (id) => BY.get(id) ?? null;
export const styleOf = (doc) => style(doc?.style?.look);
export const FXS = ['none', 'hard', 'foil', 'press', 'neu', 'chrome', 'wave', 'retro', 'neon', 'brass', 'worn', 'cut', 'glitch', 'tilt', 'inflate', 'block', 'outline'];
export const FX_NAME = { none: 'Plain', hard: 'Hard shadow', foil: 'Gold foil', press: 'Pressed', neu: 'Soft', chrome: 'Chrome', wave: 'Wave', retro: 'Retro chrome', neon: 'Neon', brass: 'Brass', worn: 'Worn', cut: 'Cut paper', glitch: 'Glitch', tilt: 'Tilted', inflate: 'Inflated', block: '3D block', outline: 'Outline' };
export const PIECE_FX = ['none', 'sticker', 'hard', 'glow', 'ghost', 'torn', 'line', 'soft'];

/** The files behind the styles' fonts (all open licence, web/fonts/styles). The heavier weight first. */
export const FILES = {
  'Abril Fatface': ['abril-fatface-400'], Nunito: ['nunito-800', 'nunito-600'], 'Elsie Swash Caps': ['elsie-swash-caps-900'], Federo: ['federo-400'], Unbounded: ['unbounded-800'], 'Space Grotesk': ['space-grotesk-600'], 'Archivo Black': ['archivo-black-400'], Archivo: ['archivo-600'], 'Bowlby One': ['bowlby-one-400'], Fredoka: ['fredoka-600'], Shrikhand: ['shrikhand-400'], Orbitron: ['orbitron-900'], Smythe: ['smythe-400'], 'Special Elite': ['special-elite-400'], 'Rubik Dirt': ['rubik-dirt-400'], 'Lilita One': ['lilita-one-400'], 'Chakra Petch': ['chakra-petch-700'], 'Share Tech Mono': ['share-tech-mono-400'], Syne: ['syne-800'], 'Bagel Fat One': ['bagel-fat-one-400'], 'Rubik Mono One': ['rubik-mono-one-400'], 'Zen Antique': ['zen-antique-400'], 'Shippori Mincho': ['shippori-mincho-600'], Anton: ['anton-400'], 'Space Mono': ['space-mono-700'], 'Josefin Sans': ['josefin-sans-700', 'josefin-sans-600'], Yellowtail: ['yellowtail-400'],
};

/* ------------------------------ colours ------------------------------ */

const DARK = { parchment: 'ground', sage: 'ground2', champagne: 'ground3', blush: 'ground4', white: 'panel', ink: 'ink', muted: 'soft', mist: 'soft', forest: 'a', gold: 'b' };
/** The brand's own colours in a style's places, for posts that keep them. */
const BRAND = { ground: '#f4f0e6', ground2: '#e3e1d3', ground3: '#e9e0ca', ground4: '#ead6d0', panel: '#fffdf8', paper: '#fffdf8', ink: '#302d28', soft: '#635e54', a: '#173d35', b: '#c9b277', c: '#b98a80', d: '#8e9078' };
const BRAND_DARK = { ground: '#173d35', ground2: '#1f4a40', ground3: '#12332c', ground4: '#2a4a3f', panel: '#24524a', paper: '#fffdf8', ink: '#f4f0e6', soft: '#b9c4b4', a: '#d6c9a9', b: '#e9e0ca', c: '#ead6d0', d: '#0e2a24' };
/** A style's colours on a post: its own, or the brand's put in their places. */
export const tonesOf = (doc) => { const s = styleOf(doc); return !s ? null : doc.style.tone === 'brand' ? (s.dark ? BRAND_DARK : BRAND) : s.tones; };
/** One of the brand's colour names, in the post's style. */
export const toned = (doc, name) => { const t = tonesOf(doc); return t ? t[DARK[name]] ?? null : null; };

/* ------------------------------ a layer in a style ------------------------------ */

/** An effect is only for lettering big enough to carry it. */
const LEAST = { retro: 66, chrome: 56, foil: 52, brass: 46, hard: 46, wave: 56, inflate: 50, block: 46, cut: 44 };
const roleOf = (l) => (l.font === undefined || l.font === 'head' ? 'head' : l.font === 'body' ? 'body' : null);
/** A layer as its post's style shows it. What the layer says for itself stays. */
export function dress(doc, l) {
  const s = styleOf(doc);
  if (!s || l.plain) return l;
  if (l.type === 'text' || l.type === 'list' || l.type === 'card' || l.type === 'chat') {
    const role = l.type === 'chat' ? 'body' : l.type === 'list' ? roleOf({ font: l.font ?? 'body' }) : roleOf(l), r = role && s[role];
    if (!r) return l;
    const logo = l.id === 'logo', out = { ...l };
    if (r.weight) out.weight = r.weight;
    if (r.upper && l.upper === undefined && !logo) out.upper = true;
    if (r.lower && l.upper === undefined && !logo) out.lower = true;
    if (l.type !== 'card' && l.italic && role === 'head') out.italic = undefined;
    if (l.type === 'card') out.italic = false;
    if (!logo && l.type === 'text') {
      if (r.lead) out.lead = Math.max(r.lead, role === 'body' ? l.lead ?? 1 : 0);
      if (r.scale) { out.size = (l.size ?? 60) * r.scale; out.min = Math.min(l.min ?? 24, out.size) * Math.min(1, r.scale + 0.1); }
      out.track = r.track !== undefined ? ((r.track / 100) * out.size) : role === 'head' ? 0 : l.track;
      if (r.align && l.align === undefined && !/^(number|letter|price[AB]|name[AB]|name\d|price\d|day|month|sub)$/.test(l.id)) out.align = r.align;
      if (out.fx === undefined && r.fx) out.fx = (out.size ?? 60) >= (LEAST[r.fx] ?? 34) ? r.fx : r.fx === 'retro' ? 'neon' : undefined;
    }
    return out;
  }
  if (l.type === 'piece' && l.edge === undefined && s.piece) return { ...l, edge: s.piece.type };
  return l;
}

/* ------------------------------ choosing one ------------------------------ */

/** How well a style suits a post: its format, and what its pieces are like. */
export function fits(s, { format, kind, pieces = [] }) {
  const tags = new Set(pieces.flatMap((p) => [...(p?.styles ?? []), ...(p?.tags ?? []), p?.category]).filter(Boolean));
  return (s.goes.includes(format) ? 3 : 0) + s.goes.filter((g) => tags.has(g)).length * 1.2 + (kind === 'reel' && ['glitch', 'vapor', 'psych', 'chrome', 'inflate', 'memphis'].includes(s.id) ? 0.6 : 0);
}
/** A style for a post: one that suits it, hasn't been seen lately and hasn't had more than its turn. list: the styles so far, in order. */
export function suggest({ seed, format, kind, pieces, list = [], skip = [] }) {
  const used = usedIn(list), turns = {};
  for (const id of list) if (id) turns[id] = (turns[id] ?? 0) + 1;
  const least = Math.min(...STYLES.filter((s) => !skip.includes(s.id)).map((s) => turns[s.id] ?? 0));
  const pool = STYLES.filter((s) => !skip.includes(s.id));
  if (!pool.length) return null;
  const score = (s) => fits(s, { format, kind, pieces }) + Math.min(8, used[s.id] ?? 8) * 0.9 - Math.max(0, (turns[s.id] ?? 0) - least) * 4 + (hash(`${seed}${s.id}`) % 1000) / 400;
  return pool.reduce((a, b) => (score(b) > score(a) ? b : a)).id;
}
/** How many posts ago each style was last used, newest last in `list` (styles in order). */
export const usedIn = (list) => { const out = {}; list.forEach((id, i) => { if (id) out[id] = list.length - i - 1; }); return out; };
