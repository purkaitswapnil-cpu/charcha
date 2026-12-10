// Where a reel happens, and the shots a place gives a product.
//
// A setting is a few words about a place (anything under the sky: a beach, a mountain, inside a flight). A shot is
// a kind (held up, lying, worn, macro, ...) told in that place, in the way the product's type is held, laid and worn.
// Each shot has a start photo (made free in Flow's image model, checked against the real piece) and a move for the
// video model. Moves are the kind AI does well: the world moves (waves, flames, rain, steam), the camera moves, the
// piece only sways. No spins of the piece itself: the models get that physics wrong.

/** Places. place: where; backdrop: what's behind, blurred; surface: what it can lie on; light; motion: what moves. */
export const SETTINGS = {
  beach: { name: 'Beach at sunset', place: 'a beach at sunset', backdrop: 'the sea and the horizon softly blurred', surface: 'smooth wet sand with a few tiny shells', light: 'the low golden sun behind, warm glow', motion: ['gentle waves rolling in and glittering', 'the low sun flickering on the water', 'sea foam sliding over the sand'], props: ['a small seashell'], hook: 'Wear the sunset', tags: ['summer', 'travel'] },
  mountain: { name: 'Mountain sunrise', place: 'a misty mountain viewpoint at sunrise', backdrop: 'layers of blue mountains and drifting mist softly blurred', surface: 'a lichen-covered granite rock', light: 'soft pink sunrise light', motion: ['mist drifting slowly across the valley', 'tall grass moving in the wind'], props: ['a sprig of wild heather'], hook: 'Made for the view', tags: ['travel', 'nature'] },
  flight: { name: 'Window seat', place: 'inside a plane at the window seat', backdrop: 'the oval window with white clouds and blue sky outside, softly blurred', surface: 'the fold-down tray table beside a paper cup of coffee', light: 'bright daylight through the small window', motion: ['clouds drifting past the window', 'sunlight sweeping slowly across as the plane banks'], props: ['a boarding pass'], hook: 'Packed for the window seat', tags: ['travel'] },
  cafe: { name: 'Café window', place: 'a cosy café by the window', backdrop: 'the street outside and passers-by softly blurred', surface: 'a marble café table beside a cappuccino', light: 'warm afternoon light', motion: ['steam rising from the coffee', 'people walking past outside'], props: ['a cappuccino with latte art'], hook: 'Coffee date, sorted', tags: ['everyday'] },
  diwali: { name: 'Diwali night', place: 'a home on Diwali night', backdrop: 'strings of warm fairy lights and lit diyas in golden bokeh', surface: 'a dark wooden floor with lit clay diyas and a few marigold petals', light: 'warm flickering flame light', motion: ['the diya flames flickering', 'fairy lights twinkling'], props: ['a lit clay diya'], hook: 'Your Diwali look, sorted', tags: ['festive'] },
  wedding: { name: 'Wedding mandap', place: 'an Indian wedding mandap', backdrop: 'marigold and jasmine garlands and warm lights softly blurred', surface: 'a red silk cushion scattered with rose petals', light: 'warm golden evening light', motion: ['rose petals drifting down', 'garlands swaying gently'], props: ['a few rose petals'], hook: 'Wedding season is here', tags: ['festive', 'wedding'] },
  haldi: { name: 'Haldi morning', place: 'a haldi ceremony courtyard', backdrop: 'yellow drapes and marigold strings softly blurred', surface: 'a brass thali with haldi paste, rose petals and a small diya', light: 'bright warm morning light', motion: ['marigold petals falling slowly', 'the small diya flame flickering'], props: ['a brass bowl of haldi'], hook: 'Haldi-ready', tags: ['festive', 'wedding'] },
  monsoon: { name: 'Monsoon window', place: 'a window on a monsoon afternoon', backdrop: 'glass covered in raindrops with lush green trees blurred outside', surface: 'a wooden windowsill with a cup of chai', light: 'soft grey-green daylight', motion: ['rain running down the glass', 'raindrops landing and trickling'], props: ['a cup of chai'], hook: 'Monsoon mood', tags: ['season'] },
  garden: { name: 'Spring garden', place: 'a garden in full bloom', backdrop: 'flower beds and leaves in soft bokeh', surface: 'a moss-covered stone among small flowers', light: 'dappled morning sunlight', motion: ['petals drifting down', 'leaves trembling in a light breeze'], props: ['a fresh flower'], hook: 'Picked from the garden', tags: ['nature', 'spring'] },
  forest: { name: 'Forest stream', place: 'a forest stream', backdrop: 'ferns and tall trees softly blurred', surface: 'a wet mossy river stone with clear water flowing around it', light: 'soft green forest light with sunbeams', motion: ['clear water flowing and sparkling', 'sunbeams shifting through the leaves'], props: ['a fern frond'], hook: 'Straight from the forest', tags: ['nature'] },
  desert: { name: 'Desert dunes', place: 'sand dunes at golden hour', backdrop: 'rolling dunes and a hazy sky softly blurred', surface: 'rippled golden sand', light: 'low warm golden-hour sun', motion: ['fine sand blowing across the dunes', 'the heat haze shimmering'], props: ['a dry desert twig'], hook: 'Golden hour, always', tags: ['travel'] },
  snow: { name: 'Snowy pines', place: 'a snowy pine forest', backdrop: 'snow-covered pines softly blurred', surface: 'fresh soft snow on a wooden fence post', light: 'cool soft winter light', motion: ['snowflakes falling gently', 'snow sliding off a branch'], props: ['a small pine cone'], hook: 'Winter, but warmer', tags: ['season'] },
  rooftop: { name: 'Rooftop at night', place: 'a city rooftop at night', backdrop: 'city lights and a big full moon in a deep blue sky softly blurred', surface: 'a concrete ledge with a few fairy lights', light: 'cool moonlight and warm city glow', motion: ['city lights twinkling', 'thin clouds drifting past the moon'], props: ['a string of fairy lights'], hook: 'Made for night plans', tags: ['night', 'city'] },
  temple: { name: 'Temple steps', place: 'old stone temple steps', backdrop: 'brass bells, flower offerings and carved stone softly blurred', surface: 'a stone step with jasmine flowers and a small brass lamp', light: 'warm morning sun', motion: ['incense smoke curling', 'a brass bell swaying gently'], props: ['a string of jasmine'], hook: 'For the good days', tags: ['festive'] },
  market: { name: 'Flower market', place: 'an Indian flower market in the morning', backdrop: 'heaps of marigolds and roses and busy stalls softly blurred', surface: 'a heap of fresh marigolds and rose petals', light: 'soft morning daylight', motion: ['petals falling from a vendor\'s basket', 'people moving past the stalls'], props: ['a marigold garland'], hook: 'Fresh from the market', tags: ['everyday', 'festive'] },
  bookshop: { name: 'Old bookshop', place: 'an old bookshop', backdrop: 'shelves of old books softly blurred', surface: 'an open old book with pressed flowers between the pages', light: 'warm lamp light and dust in the air', motion: ['a page turning slowly in a breeze', 'dust floating in the lamp light'], props: ['a pressed flower'], hook: 'For the book lovers', tags: ['everyday'] },
  kitchen: { name: 'Morning chai', place: 'a sunny kitchen in the morning', backdrop: 'plants and a window softly blurred', surface: 'a wooden counter beside a steaming glass of chai', light: 'warm morning window light', motion: ['steam curling up from the chai', 'sunlight shifting across the counter'], props: ['a glass of masala chai'], hook: 'Chai, and something pretty', tags: ['everyday'] },
  bedroom: { name: 'Slow morning', place: 'a bright bedroom on a slow morning', backdrop: 'white linen curtains moving in the breeze, softly blurred', surface: 'crumpled white linen sheets', light: 'soft morning light through the curtains', motion: ['the curtains swaying gently', 'light flickering through the moving curtains'], props: ['a small vase of flowers'], hook: 'Slow mornings', tags: ['everyday'] },
  pool: { name: 'Poolside', place: 'the edge of a sunny swimming pool', backdrop: 'blue rippling water with light patterns softly blurred', surface: 'a warm white stone pool edge with a few water drops', light: 'bright midday sun', motion: ['water rippling with dancing light patterns', 'water drops sliding off the stone'], props: ['a pair of sunglasses'], hook: 'Out of office', tags: ['summer', 'travel'] },
  roadtrip: { name: 'Road trip', place: 'a car on a road trip at golden hour', backdrop: 'the open road and fields rushing past the window, softly blurred', surface: 'the car dashboard beside a map', light: 'warm low sun through the windscreen', motion: ['the landscape rushing past the window', 'sun flares flickering through trees'], props: ['an old paper map'], hook: 'Road trip essentials', tags: ['travel'] },
  studio: { name: 'Velvet studio', place: 'a dark studio', backdrop: 'a deep black velvet backdrop', surface: 'black velvet', light: 'a single soft spotlight from above', motion: ['a slow sweep of light across the piece', 'tiny dust motes floating in the beam'], props: [], hook: 'Look closer', tags: ['luxe'] },
  silk: { name: 'Silk and light', place: 'a soft fabric set', backdrop: 'folds of champagne silk softly blurred', surface: 'flowing champagne silk', light: 'soft diffused daylight', motion: ['the silk rippling gently', 'soft light gliding over the folds'], props: [], hook: 'Soft, but it shines', tags: ['luxe'] },
  mirror: { name: 'Mirror and light', place: 'a vanity table', backdrop: 'a round mirror and perfume bottles softly blurred', surface: 'a mirrored tray', light: 'warm vanity lights', motion: ['reflections shimmering in the mirror', 'a soft light flare drifting'], props: ['a perfume bottle'], hook: 'Getting ready', tags: ['everyday', 'luxe'] },
  rain_city: { name: 'City in the rain', place: 'a city street in the rain at dusk', backdrop: 'wet street reflections, neon signs and umbrellas softly blurred', surface: 'a rain-wet café table outside', light: 'cool dusk light with warm neon reflections', motion: ['raindrops falling and splashing', 'neon reflections rippling on the wet street'], props: ['a clear umbrella'], hook: 'Rainy days need this', tags: ['city', 'season'] },
};

/**
 * How a product type is held, laid, worn and gripped. place 'held' and 'worn' read like a photo description.
 * heldMove and wornMove are what may move: a small sway, a breath, a hand, never a spin of the piece.
 */
export const KINDS = {
  dangle: { one: 'one earring', pair: 'the pair of earrings', held: 'one earring held up by its hook between a woman\'s thumb and finger', heldMove: 'the earring sways gently on its hook, only a little', worn: 'one earring worn on a woman\'s ear, an extreme close-up of only the ear, the earring and a little hair tucked behind it, no face', wornMove: 'a hand gently tucks a strand of hair behind the ear and the earring sways a little', grip: 'its hook', lying: 'the pair of earrings lying side by side' },
  hoop: { one: 'one hoop', pair: 'the pair of hoops', held: 'one hoop held up between a woman\'s thumb and finger', heldMove: 'the hand tilts slightly so the light slides around the hoop', worn: 'one hoop worn on a woman\'s ear, an extreme close-up of only the ear and the hoop, no face', wornMove: 'the head turns a little so the hoop catches the light, no face', grip: 'the hoop', lying: 'the pair of hoops lying side by side' },
  stud: { one: 'one stud', pair: 'the pair of studs', held: 'the pair of studs resting on a woman\'s fingertip', heldMove: 'the fingertip tilts slightly so the light glints on the studs', worn: 'one stud worn on a woman\'s earlobe, an extreme close-up of only the ear, no face', wornMove: 'the head turns a little so the light glints on the stud, no face', grip: 'its post', lying: 'the pair of studs lying side by side' },
  jacket: { one: 'one ear jacket', pair: 'the pair of ear jackets', held: 'one ear jacket resting on a woman\'s open palm', heldMove: 'the palm tilts slightly so the light moves across it', worn: 'one ear jacket worn on a woman\'s earlobe with its part behind the lobe showing, an extreme close-up of only the ear, no face', wornMove: 'the head turns a little so the ear jacket catches the light, no face', grip: 'its front', lying: 'the pair of ear jackets lying side by side' },
  pendant: { one: 'the pendant', pair: 'the necklace', held: 'the necklace held up by its chain from a woman\'s fingers, the pendant hanging below', heldMove: 'the pendant sways gently on its chain', worn: 'the necklace worn on a woman\'s collarbone, a close-up of only the neck and collarbone, no face', wornMove: 'she breathes softly and the pendant catches the light, no face', grip: 'its chain', lying: 'the necklace laid out in a soft curve' },
  choker: { one: 'the choker', pair: 'the choker', held: 'the choker draped over a woman\'s open hand', heldMove: 'the hand tilts slightly so the light moves along the choker', worn: 'the choker worn snugly on a woman\'s neck, a close-up of only the neck and collarbone, no face', wornMove: 'she turns her head slightly so the choker catches the light, no face', grip: 'its clasp', lying: 'the choker laid out in a soft circle' },
  ring: { one: 'the ring', pair: 'the ring', held: 'the ring held up between a woman\'s thumb and finger', heldMove: 'the hand tilts slightly so the light slides over the ring', worn: 'the ring worn on a woman\'s finger, a close-up of the hand resting naturally', wornMove: 'the fingers move gently so the ring catches the light', grip: 'its band', lying: 'the ring standing upright' },
  bracelet: { one: 'the bracelet', pair: 'the bracelet', held: 'the bracelet hanging from a woman\'s finger', heldMove: 'the bracelet sways gently on the finger', worn: 'the bracelet worn on a woman\'s wrist, a close-up of the wrist and hand', wornMove: 'the wrist turns slowly so the bracelet catches the light', grip: 'its clasp', lying: 'the bracelet laid out in a soft curve' },
  bangle: { one: 'the bangle', pair: 'the bangle', held: 'the bangle held up between a woman\'s fingers', heldMove: 'the hand tilts slightly so the light slides around the bangle', worn: 'the bangle worn on a woman\'s wrist, a close-up of the wrist and hand', wornMove: 'the wrist turns slowly and the bangle slides a little', grip: 'the bangle', lying: 'the bangle standing on its edge' },
  anklet: { one: 'the anklet', pair: 'the anklet', held: 'the anklet hanging from a woman\'s finger', heldMove: 'the anklet sways gently on the finger', worn: 'the anklet worn on a woman\'s bare ankle, a close-up of the ankle and foot', wornMove: 'the foot shifts gently so the anklet catches the light', grip: 'its chain', lying: 'the anklet laid out in a soft curve' },
  armcuff: { one: 'the arm cuff', pair: 'the arm cuff', held: 'the arm cuff resting on a woman\'s open palm', heldMove: 'the palm tilts slightly so the light moves across it', worn: 'the arm cuff worn on a woman\'s upper arm, a close-up of the arm and shoulder', wornMove: 'the arm moves slightly so the cuff catches the light', grip: 'the cuff', lying: 'the arm cuff standing on its edge' },
};

/** The kind of a catalogue product: from its category and name. */
export function kindOf(p) {
  const n = `${p.name ?? ''} ${p.text ?? ''}`.toLowerCase(), c = p.category ?? '';
  if (c === 'earrings') return /\bstud/.test(n) ? 'stud' : /\b(hoop|huggie)/.test(n) ? 'hoop' : /ear jacket/.test(n) ? 'jacket' : 'dangle';
  if (c === 'necklaces') return /choker/.test(n) ? 'choker' : 'pendant';
  if (c === 'rings') return 'ring';
  if (c === 'bracelets') return /bangle|cuff/.test(n) ? 'bangle' : 'bracelet';
  if (c === 'anklets') return 'anklet';
  if (c === 'arm-cuffs') return 'armcuff';
  return 'pendant';
}

/** The piece in words for the image model: what it is, from its own description. Nothing added. */
export function pieceWords(p) {
  const t = (p.text ?? p.name ?? '').replace(/\s+/g, ' ').trim();
  return t ? t[0].toLowerCase() + t.slice(1) : 'the piece';
}

/**
 * Shot kinds. photo: the start photo; motion: what the video model does. edit: how the editor treats it by default
 * (beats, speed, punch, reverse: the clip is played backwards, so "a hand closes over it" becomes "a hand opens").
 */
export const SHOTS = {
  held: {
    roles: ['hook', 'montage', 'hero'],
    photo: (k, s) => `${k.held}, in front of ${s.backdrop}, ${s.light}. Close-up, the piece large and sharp in the frame.`,
    motion: (k, s) => `Handheld phone footage. ${cap(k.heldMove)}; ${s.motion[0]}; slight natural hand drift; the piece always sharp.`,
    edit: { beats: 2, punch: [1] },
  },
  lying: {
    roles: ['montage'],
    photo: (k, s) => `${cap(k.lying)} on ${s.surface}${s.props?.[0] ? `, beside ${s.props[0]}` : ''}, ${s.light}, real soft shadows. Close-up from slightly above.`,
    motion: (k, s) => `A slow, smooth camera push-in toward the piece; ${s.motion[1] ?? s.motion[0]}; the piece stays still.`,
    edit: { beats: 2 },
  },
  ambient: {
    roles: ['hook', 'montage'],
    photo: (k, s) => `${cap(k.lying)} on ${s.surface}, with ${s.backdrop} behind, ${s.light}.`,
    motion: (k, s) => `The camera stays completely still. ${cap(s.motion.join('; '))}. The piece stays perfectly still.`,
    edit: { beats: 2 },
  },
  macro: {
    roles: ['montage', 'detail'],
    photo: (k, s) => `Extreme close-up macro photo of ${k.one} on ${s.surface}, every detail of the piece sharp, ${s.light}, shallow depth of field.`,
    motion: () => 'A very slow macro slide across the piece, the focus gliding gently over its details; soft light shifting. The piece stays still.',
    edit: { beats: 2, speed: 0.8 },
  },
  worn: {
    roles: ['hero'],
    photo: (k, s) => `${cap(k.worn)}, ${s.place} behind softly blurred, ${s.light}.`,
    motion: (k, s) => `${cap(k.wornMove)}; ${s.motion[0]} in the background; the camera is steady.`,
    edit: { beats: 4, speed: 0.8 },
  },
  pickup: {
    roles: ['montage'],
    photo: (k, s) => `${cap(k.lying)} on ${s.surface}, ${s.light}. Close-up from slightly above.`,
    motion: (k) => `A woman's hand comes in and gently picks up ${k.one} by ${k.grip} and lifts it toward the light; the camera follows smoothly.`,
    edit: { beats: 2, speed: 1.3 },
  },
  reveal: {
    roles: ['hero', 'end'],
    photo: (k, s) => `${cap(k.pair)} resting in a woman's open palm, ${s.place} softly blurred behind, ${s.light}.`,
    motion: () => 'The fingers slowly close over the piece until the hand is closed; the camera is steady.',
    edit: { beats: 2, reverse: true },
  },
  wide: {
    roles: ['hook', 'montage'],
    photo: (k, s) => `A wider photo of ${s.place}: ${k.pair} small but clear in the foreground on ${s.surface}, ${s.backdrop}, ${s.light}.`,
    motion: (k, s) => `A slow camera push-in toward the piece; ${s.motion[0]}.`,
    edit: { beats: 2 },
  },
  gift: {
    roles: ['end'],
    photo: (k, s) => `${cap(k.pair)} resting on cream tissue paper in a small open kraft gift box with a thin ribbon, on ${s.surface}, ${s.light}, real soft shadows.`,
    motion: () => 'A woman\'s hands slowly place the lid on the gift box and close it; the camera is steady.',
    edit: { beats: 4, reverse: true },
  },
};

const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/** The full prompts for one shot of a product in a setting. */
export function shotPrompts(p, settingId, kind) {
  const s = SETTINGS[settingId], k = KINDS[kindOf(p)], shot = SHOTS[kind];
  if (!s) throw new Error(`No setting ${settingId}; settings: ${Object.keys(SETTINGS).join(', ')}`);
  if (!shot) throw new Error(`No shot kind ${kind}; kinds: ${Object.keys(SHOTS).join(', ')}`);
  const piece = pieceWords(p);
  // Every metal part keeps its colour: a "gold-tone charm" once came back as a white pearl.
  const keep = `Use the piece from this photo exactly as it is: ${piece}; the same shape, size, colours and every detail; every metal part, bead and charm keeps exactly the colour it has in the photo.`;
  return {
    photo: `${keep} New real scene: ${shot.photo(k, s)} Tall vertical 9:16 phone photo, natural colours. No text, no logos, no other jewellery.`,
    motion: `${shot.motion(k, s)} The piece keeps exactly the same design: ${piece}; every metal part, bead and charm keeps its colour. The faint mark in the bottom-right corner stays exactly as it is; no sparkles or logos appear. No text, no new objects.`,
    edit: { ...shot.edit },
  };
}
