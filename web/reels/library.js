// What product reels are made from, besides the products: palettes, fonts, looks (colour grades), words on screen and
// captions. All of it is plain data, meant to be added to. Every line of words is checked against Winniee's rules
// (web/shared/rules.js) by the tests.

/* ------------------------------ colour ------------------------------ */

export const rgb = (hex) => { const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const hex = ([r, g, b]) => `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
export const lighten = (c, t) => mix(c, '#ffffff', t);
export const darken = (c, t) => mix(c, '#000000', t);
export const lum = (c) => { const [r, g, b] = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
/** Ink that reads on a colour. */
export const inkOn = (c, dark = '#1d1a18', light = '#fffaf3') => (contrast(c, dark) >= contrast(c, light) ? dark : light);
export function hsl(c) {
  const [r, g, b] = rgb(c).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function fromHsl(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return hex([f(0) * 255, f(8) * 255, f(4) * 255]);
}

/* ------------------------------ palettes ------------------------------ */

/** Hand-picked palettes. bg/bg2: the ground, accent/accent2: colour blocks and props, ink: words. */
export const PALETTES = [
  { id: 'cream', moods: ['classic', 'soft', 'minimal'], bg: '#f3e9dc', bg2: '#e6d5c1', accent: '#c9a27e', accent2: '#8a6f5c', ink: '#3b2f2a' },
  { id: 'blush', moods: ['soft', 'romantic', 'classic'], bg: '#f6dfe0', bg2: '#ecc5c8', accent: '#d98c97', accent2: '#9c4f5e', ink: '#4a2730' },
  { id: 'sage', moods: ['soft', 'minimal', 'classic'], bg: '#dfe7d9', bg2: '#c6d3bf', accent: '#8fa985', accent2: '#4f6b4a', ink: '#24301f' },
  { id: 'butter', moods: ['soft', 'playful', 'summer'], bg: '#fbf0c6', bg2: '#f3df98', accent: '#f2b84b', accent2: '#c0712f', ink: '#3d2d12' },
  { id: 'lilac', moods: ['soft', 'dreamy', 'romantic'], bg: '#e9e1f4', bg2: '#d4c6ea', accent: '#a58bd1', accent2: '#5e478f', ink: '#2c2140' },
  { id: 'sky', moods: ['dreamy', 'soft', 'summer'], bg: '#dcecf7', bg2: '#bcd9ee', accent: '#6fa8d6', accent2: '#2f5f8a', ink: '#14283a' },
  { id: 'mint', moods: ['soft', 'playful', 'summer'], bg: '#ddf3ea', bg2: '#bfe6d6', accent: '#5cc2a0', accent2: '#21806a', ink: '#0f3328' },
  { id: 'peach', moods: ['soft', 'playful', 'summer'], bg: '#fde3d3', bg2: '#f9c9ad', accent: '#f08a5d', accent2: '#b5502b', ink: '#40200f' },
  { id: 'terracotta', moods: ['classic', 'bold', 'retro'], bg: '#e8c3a7', bg2: '#d39b78', accent: '#b85c38', accent2: '#5c2a17', ink: '#2d140a' },
  { id: 'mocha', moods: ['classic', 'luxe', 'minimal'], bg: '#d9c3b0', bg2: '#b89a82', accent: '#7a5a46', accent2: '#3e2b20', ink: '#24170f' },
  { id: 'ivory-gold', moods: ['luxe', 'classic', 'festive'], bg: '#f7f1e3', bg2: '#eadfc4', accent: '#c9a24a', accent2: '#8a6a22', ink: '#2e2614' },
  { id: 'midnight', moods: ['luxe', 'dark', 'festive'], bg: '#1d2338', bg2: '#11152a', accent: '#c9a24a', accent2: '#e9d9a6', ink: '#f6efdf' },
  { id: 'noir', moods: ['luxe', 'dark', 'minimal'], bg: '#1b1a1a', bg2: '#0d0c0c', accent: '#d9b56b', accent2: '#8f8f8f', ink: '#f3eee6' },
  { id: 'emerald', moods: ['luxe', 'dark', 'classic'], bg: '#123c33', bg2: '#0a2520', accent: '#d6b46a', accent2: '#5fa38e', ink: '#f2ead8' },
  { id: 'wine', moods: ['luxe', 'dark', 'romantic'], bg: '#4a1426', bg2: '#2c0a15', accent: '#e3a6b4', accent2: '#c9a24a', ink: '#fbeef1' },
  { id: 'cobalt', moods: ['bold', 'playful', 'retro'], bg: '#2a4bd7', bg2: '#1a35a8', accent: '#ffd43b', accent2: '#ff7aa8', ink: '#ffffff' },
  { id: 'cherry', moods: ['bold', 'playful', 'romantic'], bg: '#e23a4e', bg2: '#b51f33', accent: '#ffd1dc', accent2: '#fff3b0', ink: '#ffffff' },
  { id: 'tangerine', moods: ['bold', 'playful', 'summer'], bg: '#ff8a3d', bg2: '#f0661a', accent: '#ffe7a3', accent2: '#3b2bd1', ink: '#2b1206' },
  { id: 'bubblegum', moods: ['playful', 'bold', 'retro'], bg: '#ff9fcf', bg2: '#ff6fb5', accent: '#7be0ff', accent2: '#fff27a', ink: '#3a0d26' },
  { id: 'lime', moods: ['playful', 'bold', 'summer'], bg: '#d7f26b', bg2: '#b7d93f', accent: '#ff5fa2', accent2: '#3a2bd1', ink: '#1d2606' },
  { id: 'pistachio', moods: ['soft', 'playful', 'minimal'], bg: '#e3edc9', bg2: '#cad9a4', accent: '#9bb56a', accent2: '#e98a74', ink: '#28301a' },
  { id: 'denim', moods: ['classic', 'minimal', 'retro'], bg: '#c9d6e8', bg2: '#9fb4d1', accent: '#45628f', accent2: '#e8c07a', ink: '#14213a' },
  { id: 'rose-gold', moods: ['romantic', 'luxe', 'soft'], bg: '#f2d6cf', bg2: '#e2b5aa', accent: '#b76e79', accent2: '#e8c39e', ink: '#3d1f22' },
  { id: 'aqua', moods: ['summer', 'dreamy', 'playful'], bg: '#c8f0f0', bg2: '#8fd8de', accent: '#1fa3b5', accent2: '#ffb38a', ink: '#06323a' },
  { id: 'sunset', moods: ['retro', 'summer', 'bold'], bg: '#ffb38a', bg2: '#ff7a7a', accent: '#ffe08a', accent2: '#6b3fa0', ink: '#2e0f2a' },
  { id: 'vapor', moods: ['retro', 'dreamy', 'bold'], bg: '#ffb6e6', bg2: '#8ad8ff', accent: '#b28dff', accent2: '#fffd9e', ink: '#2a1240' },
  { id: 'matcha', moods: ['soft', 'minimal', 'classic'], bg: '#cfdcb4', bg2: '#aebf8a', accent: '#6f8a43', accent2: '#f1e6c8', ink: '#232b14' },
  { id: 'chai', moods: ['classic', 'soft', 'festive'], bg: '#ead2b4', bg2: '#d4ad80', accent: '#9b5a2a', accent2: '#e0533d', ink: '#2d1708' },
  { id: 'marigold', moods: ['festive', 'bold', 'summer'], bg: '#ffcf5a', bg2: '#ffad33', accent: '#d9381e', accent2: '#2e7d32', ink: '#331a00' },
  { id: 'diwali', moods: ['festive', 'dark', 'luxe'], bg: '#3b0d3a', bg2: '#22061f', accent: '#ffb627', accent2: '#ff6f59', ink: '#fff2d6' },
  { id: 'snow', moods: ['minimal', 'soft', 'festive'], bg: '#f4f6f8', bg2: '#dde3ea', accent: '#b9c6d6', accent2: '#c0392b', ink: '#1c2430' },
  { id: 'clay', moods: ['soft', 'minimal', 'classic'], bg: '#e7d7cd', bg2: '#d2bcae', accent: '#a7826f', accent2: '#5d7b6f', ink: '#2e221c' },
  { id: 'ocean', moods: ['summer', 'dreamy', 'classic'], bg: '#9ed2e6', bg2: '#5aa6c8', accent: '#f4e3c1', accent2: '#ff8f70', ink: '#0b2a3a' },
  { id: 'grape', moods: ['bold', 'dark', 'playful'], bg: '#5b2a86', bg2: '#3c1361', accent: '#ffcf56', accent2: '#3ddc97', ink: '#fdf6ff' },
  { id: 'forest', moods: ['dark', 'classic', 'luxe'], bg: '#2f4a3a', bg2: '#1d3024', accent: '#e9c46a', accent2: '#f4a261', ink: '#f1f5ec' },
  { id: 'paper', moods: ['minimal', 'playful', 'classic'], bg: '#f5f1e8', bg2: '#e8e1d2', accent: '#1d1d1d', accent2: '#e2553f', ink: '#1d1d1d' },
];

/** Every role a ground or prop may ask for, worked out from a palette's few colours. */
export function full(p) {
  const dark = lum(p.bg) < 0.12;
  return {
    ...p,
    light: p.light ?? (dark ? lighten(p.bg, 0.35) : lighten(p.bg, 0.6)),
    dark: p.dark ?? (dark ? darken(p.bg2, 0.3) : darken(p.bg2, 0.72)),
    deep: p.deep ?? darken(p.bg2, dark ? 0.2 : 0.18),
    vein: p.vein ?? (dark ? lighten(p.accent, 0.2) : mix(darken(p.bg2, 0.35), '#8a8580', 0.4)),
    shade: p.shade ?? mix(darken(p.bg2, 0.25), p.accent2, 0.15),
    warm: p.warm ?? '#ffd8a3',
    water: p.water ?? (hsl(p.bg)[1] > 0.25 && hsl(p.bg)[0] > 160 && hsl(p.bg)[0] < 220 ? p.bg : '#7fd3df'),
    sky: p.sky ?? (dark ? p.bg : mix('#9fd0f0', p.bg, 0.35)),
    white: '#fffaf3',
    sun: p.sun ?? (dark ? p.accent : '#ffd36b'),
    velvet: p.velvet ?? (dark ? p.bg : darken(p.accent, 0.35)),
    wood: '#c7956a', woodDark: '#8b5a36', sand: '#ecd7b2', sandDark: '#cfae86',
    text: p.ink,
  };
}

/** A palette from the product's own colours: a soft ground in its colour family, or its opposite for contrast. */
export function fromProduct(colours, r, opts = {}) {
  const main = (colours ?? []).find((c) => hsl(c)[1] > 0.25 && hsl(c)[2] > 0.15 && hsl(c)[2] < 0.85) ?? colours?.[0] ?? '#c9a27e';
  const [h, s] = hsl(main);
  const way = opts.way ?? r.pick(['same', 'same', 'opposite', 'near']);
  const hue = way === 'opposite' ? h + 180 : way === 'near' ? h + r.pick([-35, 35]) : h;
  const darkGround = opts.dark ?? r.chance(0.2);
  const sat = Math.min(0.55, s * 0.6 + 0.1);
  const bg = darkGround ? fromHsl(hue, sat * 0.8, 0.16) : fromHsl(hue, sat, 0.88);
  const bg2 = darkGround ? fromHsl(hue, sat * 0.8, 0.09) : fromHsl(hue, sat, 0.78);
  const accent = fromHsl(h, Math.min(0.85, s + 0.1), darkGround ? 0.62 : 0.55);
  const accent2 = fromHsl(h + 180, 0.45, darkGround ? 0.7 : 0.4);
  return { id: `own-${way}${darkGround ? '-dark' : ''}`, moods: darkGround ? ['dark', 'luxe'] : ['soft', 'classic', 'minimal'], bg, bg2, accent, accent2, ink: inkOn(bg) };
}

export const palette = (id) => PALETTES.find((p) => p.id === id);
export const palettesFor = (...moods) => PALETTES.filter((p) => p.moods.some((m) => moods.includes(m)));

/* ------------------------------ fonts ------------------------------ */

/** Fonts that come with Charcha (open licence, web/fonts/LICENCES.txt), by feel. */
export const FONTS = {
  cormorant: { family: 'Cormorant Garamond', file: 'cormorant-garamond-latin-wght-normal.woff2', weight: '300 700', feel: ['classic', 'luxe', 'romantic'] },
  'cormorant-italic': { family: 'Cormorant Garamond', file: 'cormorant-garamond-latin-wght-italic.woff2', weight: '300 700', style: 'italic', feel: ['classic', 'luxe', 'romantic'] },
  jost: { family: 'Jost', file: 'jost-latin-wght-normal.woff2', weight: '300 700', feel: ['minimal', 'classic', 'soft'] },
  abril: { family: 'Abril Fatface', file: 'styles/abril-fatface-400.woff2', feel: ['classic', 'bold', 'luxe'] },
  anton: { family: 'Anton', file: 'styles/anton-400.woff2', feel: ['bold', 'retro'] },
  'archivo-black': { family: 'Archivo Black', file: 'styles/archivo-black-400.woff2', feel: ['bold', 'minimal'] },
  bagel: { family: 'Bagel Fat One', file: 'styles/bagel-fat-one-400.woff2', feel: ['playful', 'bold'] },
  bowlby: { family: 'Bowlby One', file: 'styles/bowlby-one-400.woff2', feel: ['bold', 'retro', 'playful'] },
  fredoka: { family: 'Fredoka', file: 'styles/fredoka-600.woff2', weight: '600', feel: ['playful', 'soft'] },
  josefin: { family: 'Josefin Sans', file: 'styles/josefin-sans-700.woff2', weight: '700', feel: ['minimal', 'retro'] },
  lilita: { family: 'Lilita One', file: 'styles/lilita-one-400.woff2', feel: ['playful', 'bold'] },
  nunito: { family: 'Nunito', file: 'styles/nunito-800.woff2', weight: '800', feel: ['playful', 'soft', 'minimal'] },
  shrikhand: { family: 'Shrikhand', file: 'styles/shrikhand-400.woff2', feel: ['playful', 'retro', 'bold'] },
  syne: { family: 'Syne', file: 'styles/syne-800.woff2', weight: '800', feel: ['bold', 'minimal'] },
  unbounded: { family: 'Unbounded', file: 'styles/unbounded-800.woff2', weight: '800', feel: ['bold', 'playful'] },
  yellowtail: { family: 'Yellowtail', file: 'styles/yellowtail-400.woff2', feel: ['romantic', 'retro', 'playful'] },
  elsie: { family: 'Elsie Swash Caps', file: 'styles/elsie-swash-caps-900.woff2', weight: '900', feel: ['romantic', 'luxe'] },
  smythe: { family: 'Smythe', file: 'styles/smythe-400.woff2', feel: ['romantic', 'retro'] },
  'space-mono': { family: 'Space Mono', file: 'styles/space-mono-700.woff2', weight: '700', feel: ['minimal', 'retro', 'playful'] },
  'special-elite': { family: 'Special Elite', file: 'styles/special-elite-400.woff2', feel: ['retro', 'playful'] },
  'rubik-mono': { family: 'Rubik Mono One', file: 'styles/rubik-mono-one-400.woff2', feel: ['bold', 'playful'] },
  'space-grotesk': { family: 'Space Grotesk', file: 'styles/space-grotesk-600.woff2', weight: '600', feel: ['minimal', 'bold'] },
  shippori: { family: 'Shippori Mincho', file: 'styles/shippori-mincho-600.woff2', weight: '600', feel: ['classic', 'luxe', 'minimal'] },
  federo: { family: 'Federo', file: 'styles/federo-400.woff2', feel: ['classic', 'luxe'] },
};
export const fontsFor = (...feel) => Object.keys(FONTS).filter((k) => FONTS[k].feel.some((f) => feel.includes(f)));

/* ------------------------------ looks ------------------------------ */

/** Colour grades for the finished picture. Any value can be set in a recipe's grade. */
export const LOOKS = {
  clean: { exposure: 1.0, contrast: 1.03, saturation: 1.02, warmth: 0, vignette: 0.12, grain: 0.012 },
  warm: { exposure: 1.02, contrast: 1.05, saturation: 1.05, warmth: 0.45, vignette: 0.18, grain: 0.02 },
  film: { exposure: 1.0, contrast: 1.08, saturation: 0.92, warmth: 0.25, vignette: 0.28, grain: 0.045, fade: 0.35, split: 0.25, shadows: '#3a4a6a', highs: '#ffd9a8' },
  moody: { exposure: 0.95, contrast: 1.14, saturation: 0.88, warmth: -0.1, vignette: 0.42, grain: 0.03, bloom: 0.25 },
  pop: { exposure: 1.02, contrast: 1.1, saturation: 1.22, warmth: 0.05, vignette: 0.08, grain: 0.015, sharpen: 0.3 },
  dreamy: { exposure: 1.04, contrast: 0.96, saturation: 0.95, warmth: 0.15, vignette: 0.15, grain: 0.02, bloom: 0.55, fade: 0.25 },
  retro: { exposure: 1.0, contrast: 1.06, saturation: 1.05, warmth: 0.35, vignette: 0.35, grain: 0.06, fade: 0.4, leak: 0.35, leakColour: '#ff9a5a' },
  luxe: { exposure: 0.98, contrast: 1.12, saturation: 0.96, warmth: 0.2, vignette: 0.38, grain: 0.02, bloom: 0.45 },
  sparkle: { exposure: 1.02, contrast: 1.06, saturation: 1.08, warmth: 0.15, vignette: 0.2, grain: 0.015, bloom: 0.7 },
  vhs: { exposure: 1.02, contrast: 1.04, saturation: 1.15, warmth: 0.05, vignette: 0.3, grain: 0.05, vhs: 1, chroma: 0.6 },
  comic: { exposure: 1.02, contrast: 1.15, saturation: 1.25, warmth: 0, vignette: 0.05, grain: 0.0, halftone: 0.35 },
  leak: { exposure: 1.02, contrast: 1.04, saturation: 1.04, warmth: 0.3, vignette: 0.2, grain: 0.03, leak: 0.55, leakColour: '#ffb07a', leakSpeed: 0.7 },
};

/* ------------------------------ words ------------------------------ */

/**
 * Words on screen. {name} becomes the piece's name, {kind} its kind ("earrings"), {colour} its first colour word.
 * Nothing here may claim what Winniee can't (no "handmade", "best seller", prices that aren't real, shopping words while
 * orders are closed): the tests check every line.
 */
export const WORDS = {
  classic: [
    'Made to be noticed', 'Your new everyday', 'Golden hour, all day', 'Pressed petals, kept forever', 'Soft. Shiny. Yours.',
    'For the one who has everything', 'Tiny garden, worn', 'Quietly the best part of the outfit', 'A little sunshine to wear',
    'Wear the flowers', 'Light catches it like this', 'Details that stay', 'The {kind} she keeps reaching for',
    'Flowers that never wilt', 'Clear resin, real colour', 'Meet {name}', 'Everyday {kind}, not everyday',
    'Look closer', 'Made for the light', 'Simple, then not',
  ],
  gift: [
    'Gift her this', 'The gift she wears every day', 'No size to guess', 'What to get her? This.', 'For her birthday',
    'Wrap it, she’ll wear it tomorrow', 'Send this to the one buying you a gift', 'Hint, hint',
  ],
  quirky: [
    'POV: the fruit bowl got dressed up', 'Nobody:\nMe: earrings on breakfast', 'Plot twist: it’s jewellery', 'Rate this outfit (the {prop})',
    'Accessorising everything, sorry', 'My {prop} has better jewellery than me', 'Tag someone who would steal this', 'Send this to your sister',
    'This is your sign', 'Main character energy', 'Serving looks, literally', 'Not a snack. Okay, also a snack.', 'Which one is you? 1, 2 or 3',
    'Too cute to eat', 'Dressed for the occasion: Tuesday',
  ],
  cat: [
    'How much jewellery before she wakes up?', 'She’s not asleep, she’s modelling', 'POV: your cat is now a jewellery stand',
    'Do not disturb: shoot in progress', 'Testing the jewellery on my cat', 'One more piece…', 'She knows.',
  ],
  apple: ['An apple a day keeps boring away', 'The core collection', 'Bite-sized sparkle', 'Snack, then accessorise'],
  breakfast: ['Breakfast of champions', 'Sunny side, shiny side', 'Most important accessory of the day', 'Rise and shine'],
  donut: ['Round things only', 'Donut worry, be shiny', 'Sweet, then sweeter', 'Ring, but make it a donut'],
  chai: ['Chai + jhumkas = personality', 'Cutting chai, cutting edge', 'Chai break, but fancy', 'Kadak chai, kadak look'],
  cactus: ['Prickly but pretty', 'Low maintenance, high shine', 'Stuck on these'],
  duck: ['Just ducking around', 'Bath time, but make it fancy', 'Quack, but shiny'],
  icecream: ['Sprinkles, upgraded', 'Cherry on top', 'Two scoops of sparkle'],
  books: ['Currently reading: this', 'Chapter one: the earrings', 'Bookmark this look'],
  plant: ['Plant parent, jewellery parent', 'Grown, not bought', 'Leaf it to me'],
  this: ['Which one for her?', 'This or that?', '1 or 2?', 'Pick one, no pressure', 'Left or right?'],
  vibe: ['Which vibe is she?', 'Pick a mood', 'Same piece, every mood', 'Goes with everything (see?)', 'Pick the colour, keep the piece'],
  moon: ['Over the moon', 'Moonstruck', 'Night out, sorted', 'For the night owls'],
  coffee: ['But first, coffee', 'Espresso yourself', 'Coffee, then compliments', 'Hot drink, cool earrings'],
  shell: ['Found at the beach (not really)', 'Shell yeah', 'Beach, please', 'Sea you wearing this'],
  meme: ['Nobody:\nMe at 2am: one more pair', 'Me: I have enough jewellery\nAlso me:', 'My bank account: no\nMe: but look', 'Her: get me something small\nMe:'],
  collection: ['Your new set', 'The {colour} edit', 'One of each, please', 'Build your stack', 'A little collection'],
  grid: ['Pick your colour', 'Which one is you?', 'Find your flower', 'Choose one. Just one.'],
  end: ['Winniee', 'Save this for later', 'Send this to her', 'Which one would you wear?', 'Follow for more', 'Tag your bestie'],
};

/** Hashtags (Instagram allows five). */
export const TAGS = {
  base: ['#winniee', '#resinjewellery', '#pressedflowers'],
  earrings: ['#earrings', '#statementearrings'], necklaces: ['#necklace', '#pendant'], bracelets: ['#bracelet', '#bangles'],
  rings: ['#rings', '#flowerring'], anklets: ['#anklet', '#summerjewellery'],
  quirky: ['#jewelleryreels', '#stilllife'], classic: ['#jewellerylover', '#everydayjewellery'], gift: ['#giftsforher'],
};

/** Fills {name}, {kind}, {colour}, {prop}. */
export function fill(text, p = {}) {
  const kind = { earrings: 'earrings', necklaces: 'necklace', bracelets: 'bracelet', rings: 'ring', anklets: 'anklet' }[p.category] ?? 'piece';
  return String(text).replace(/\{name\}/g, p.name ?? 'this one').replace(/\{kind\}/g, kind).replace(/\{colour\}/g, p.colours?.[0] ?? '').replace(/\{prop\}/g, p.prop ?? 'apple');
}
