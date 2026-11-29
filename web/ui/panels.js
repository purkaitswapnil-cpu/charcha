// What can be changed about the layer, the picture or the post that is open.
import { photo } from '/shared/data.js';
import { PALETTE, TOKENS, say } from '/shared/doc.js';
import { POSES } from '/shared/poses.js';
import { FORMATS, build, create, format, picksUnder } from '/shared/formats.js';
import { check, stops } from '/shared/rules.js';
import { ink, isBare, lookOf, pictureOf } from '/engine/layers.js';
import { app, btn, call, copy, cutOut, h, icon, post, seg, three, toast, tryIt } from './core.js';
import { FXS, FX_NAME, PIECE_FX, STYLES, styleOf } from '/shared/styles.js';
import { check as tick, chips, choose, closePop, colours, cover1, fonts, library, num, part, pieceGrid, pop, shootFor, styleThumb, tools, two } from './controls.js';

const KIND = { post: 'Post', reel: 'Reel', story: 'Story' };
const MOVE = { sweep: 'Sweep', spin: 'Spin', sway: 'Sway', low: 'Low', macro: 'Close', lay: 'Above', drift: 'Drift', near: 'Near', turn: 'Full turn', still: 'Still' };
const MOVE2 = { drift: 'Drift', zoom: 'Zoom in', out: 'Zoom out', pan: 'Pan', swing: 'Swing', still: 'Still' };
const IN = { none: 'None', fade: 'Fade', rise: 'Rise', lines: 'By line', type: 'Typed', pop: 'Pop', left: 'From left', right: 'From right', drop: 'Drop', guess: 'Reveal price' };
const TRANSN = { slide: 'Slide up', left: 'Slide in', fade: 'Fade', zoom: 'Zoom', cut: 'Cut' };
const CLOTH = { ivory: 'Ivory', stone: 'Stone', blush: 'Blush', roseSilk: 'Rose silk', maroonSilk: 'Maroon silk', handloomPlain: 'Handloom', handloomIvory: 'Handloom border', linenStone: 'Linen' };

export function panel(E, api) {
  if (E.tab === 'layer' && E.sel.size) return layerPanel(E, api);
  if (E.tab === 'post') return postPanel(E, api);
  if (E.tab === 'style') return stylePanel(E, api);
  return picturePanel(E, api);
}
/** Sets a layer's own values. undefined takes one away. */
const setter = (api, l) => (p, done = true, opt) => api.change((d, s) => { const x = s.layers.find((q) => q.id === l.id); if (x) for (const [k, v] of Object.entries(p)) { if (v === undefined) delete x[k]; else x[k] = v; } }, done, opt);

/* ------------------------------ a layer ------------------------------ */

function layerPanel(E, api) {
  const list = api.picked(), l = api.one();
  const head = tools([
    ['dup', 'Copy (Ctrl+D)', api.duplicate], ['trash', 'Delete', api.remove], ['brush', 'Copy style', api.copyStyle, false, !l], ['drop', 'Paste style', api.pasteStyle], ['up', 'Forward ( ] )', () => api.order(1)], ['dn', 'Back ( [ )', () => api.order(-1)],
    ['al', 'Left', () => api.align('al')], ['ac', 'Centre', () => api.align('ac')], ['ar', 'Right', () => api.align('ar')], ['at', 'Top', () => api.align('at')], ['am', 'Middle', () => api.align('am')], ['ab', 'Bottom', () => api.align('ab')],
  ]);
  if (!l) return h('div', { class: 'col' }, head, h('span', { class: 'soft' }, list.map((x) => x.type).join(', ')));
  const set = setter(api, l);
  const own = { text: textPart, piece: piecePart, photo: photoPart, shape: shapePart, group: groupPart, box: boxPart, card: cardPart, list: listPart, chat: chatPart, arrow: arrowPart }[l.type];
  return h('div', { class: 'col' }, head, ...[own(E, api, l, set), timePart(E, api, l, set), placePart(E, api, l, set)].flat().filter(Boolean));
}

function typePart(E, api, l, set, { size = [8, 400], color = true } = {}) {
  const solid = (l.type === 'text' || l.type === 'list');
  return [
    fonts('Font', l.font ?? 'head', (v) => set({ font: v }), { shown: (f) => E.family(f) }),
    h('div', { class: 'row tight' }, chips([[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semi'], [700, 'Bold']], l.weight ?? 400, (v) => set({ weight: v }))),
    num('Size', l.size ?? 60, { min: size[0], max: size[1], step: 1 }, (v, done) => set({ size: v, ...(l.min > v ? { min: v } : {}) }, done, { quiet: true })),
    color ? colours('Colour', E.doc, l.color ?? 'ink', (v, done) => set({ color: v }, done)) : null,
    solid ? h('div', { class: 'row tight' },
      tools([['al', 'Left', () => set({ align: undefined }), (l.align ?? 'left') === 'left'], ['ac', 'Centre', () => set({ align: 'center' }), l.align === 'center'], ['ar', 'Right', () => set({ align: 'right' }), l.align === 'right']]),
      h('div', { class: 'tools' }, h('button', { class: l.italic ? 'on' : '', title: 'Italic', style: 'font-style:italic', onclick: () => set({ italic: l.italic ? undefined : true }) }, 'I'), l.type === 'text' ? h('button', { class: l.upper ? 'on' : '', title: 'Capitals', onclick: () => set({ upper: l.upper ? undefined : true }) }, 'AA') : null)) : null,
  ];
}
function textPart(E, api, l, set) {
  const ta = h('textarea', { rows: 3, value: say(l.text, E.doc, app.d, l), 'aria-label': 'Words', oninput: (e) => set({ text: e.target.value }, false), onchange: (e) => set({ text: e.target.value }, true, { quiet: true }) });
  const put = (k, i) => { set({ text: `${l.text.trimEnd()} {${i}.${k}}`.trim() }); };
  const fresh = newWords(E, l);
  const bank = hooksFor(E, l);
  return [part('Words', ta,
    h('div', { class: 'row tight' },
      fresh ? btn('New words', 'shuffle', () => set({ text: fresh() })) : null,
      bank.length ? btn('Lines', 'list', (e) => pop(e.currentTarget, h('div', { class: 'hooks' }, bank.map((x) => h('button', { onclick: () => { closePop(); set({ text: x.text }); } }, x.text))), { width: 380 })) : null,
      btn('Name · price', 'piece', (e) => pop(e.currentTarget, h('div', { class: 'col' }, E.doc.slots.map((s, i) => h('div', { class: 'row tight' }, h('img', { class: 'mini', src: cover1(s), alt: '' }), h('div', { class: 'chips' }, TOKENS.map((k) => h('button', { onclick: () => { closePop(); put(k, i); } }, { name: 'Name', price: 'Price', line: 'Line', short: 'About', meaning: 'Meaning', more: 'More', with: 'With' }[k])))))), { width: 400 })))),
  part('Type', ...typePart(E, api, l, set),
    choose('Effect', [['', styleOf(E.doc) ? 'As the style' : 'Plain'], ...FXS.map((k) => [k, FX_NAME[k]]).slice(styleOf(E.doc) ? 0 : 1)], l.fx ?? '', (v) => set({ fx: v || undefined })),
    num('Line height', l.lead ?? 1, { min: 0.7, max: 2, step: 0.02, def: 1 }, (v, done) => set({ lead: v }, done, { quiet: true })),
    num('Spacing', l.track ?? 0, { min: -10, max: 60, step: 0.5, def: 0 }, (v, done) => set({ track: v || undefined }, done, { quiet: true })),
    num('Most lines', l.lines ?? 3, { min: 1, max: 12, step: 1 }, (v, done) => set({ lines: v }, done, { quiet: true })),
    num('Shadow', l.shadow ?? 0, { min: 0, max: 1, step: 0.05, def: 0 }, (v, done) => set({ shadow: v || undefined }, done, { quiet: true })),
    colours('Behind', E.doc, l.back ?? 'none', (v, done) => set({ back: v === 'none' ? undefined : v }, done), { none: true }),
    l.back ? num('Padding', l.backPad ?? 24, { min: 0, max: 100, step: 1 }, (v, done) => set({ backPad: v }, done, { quiet: true })) : null)];
}
/** Other words the format has for this very line. */
function newWords(E, l) {
  if (E.ad || !format(E.it.format) || /[{]/.test(l.text) || l.id === 'logo') return null;
  const at = E.doc.scenes[E.i], seen = new Set([l.text]);
  const opts = [];
  for (let v = 1; v <= 14; v++) {
    const alt = build({ ...E.it, doc: undefined, texts: {}, caption: null, v: (E.it.v ?? 0) + v }, app.d, app.state.settings).doc.scenes.find((s) => s.id === at.id)?.layers.find((x) => x.id === l.id)?.text;
    if (alt && !/[{]/.test(alt) && !seen.has(alt)) { seen.add(alt); opts.push(alt); }
  }
  if (!opts.length) return null;
  return () => opts[Math.floor(Math.random() * opts.length)];
}
/** Lines from the hook bank that are true of the pieces here. */
function hooksFor(E, l) {
  if (l.id === 'logo' || (l.size ?? 60) < 60) return [];
  const ctx = { orders: app.state.settings.orders, website: app.state.settings.website, prices: null }, slugs = new Set(E.doc.slots);
  return app.d.hooks.filter((x) => x.screen && x.fits === 'any' && (slugs.has(x.product) || x.product === null) && x.template !== 'price-guess' && (app.state.settings.hinglish || x.lang === 'en') && !stops(check(x.text, 'caption', ctx)).length).sort((a, b) => Boolean(b.product) - Boolean(a.product));
}

/** Which piece a layer shows. */
const slotPick = (E, api, l, set) => part('Piece', h('div', { class: 'slotp' },
  E.doc.slots.map((s, i) => h('button', { class: i === l.slot ? 'on' : '', title: app.d.piece(s)?.name, onclick: () => set({ slot: i, ...(l.look === 'file' && l.src?.startsWith('/shots/') ? { look: '3d', src: undefined } : {}) }) }, h('img', { src: cover1(s), alt: '' }))),
  h('button', { class: 'plus', title: 'Another piece', 'aria-label': 'Another piece', onclick: (e) => pop(e.currentTarget, pieceGrid(null, (x) => { closePop(); const n = api.addSlot(x); set({ slot: n, ...(l.look === 'file' ? { look: '3d', src: undefined } : {}) }); api.paintTop(); }), { width: 460 }) }, icon('plus')),
  l.type !== 'piece' ? h('button', { class: Number.isInteger(l.slot) ? '' : 'on', title: 'None', 'aria-label': 'None', onclick: () => set({ slot: undefined }) }, icon('x')) : null));

function piecePart(E, api, l, set) {
  const slug = E.doc.slots[l.slot], p = app.d.piece(slug), real = app.d.real?.[slug] ?? [], look = lookOf(l, slug, app.d, three() ?? { has: () => true });
  const strip = h('div', { class: 'looks' });
  const tile = (key, src, label, on, active) => h('button', { class: active ? 'on' : '', title: label, onclick: on }, src ? h('img', { src, alt: '', loading: 'lazy' }) : icon(key), h('span', {}, label));
  const go = (o) => set({ src: undefined, pose: l.pose, ground: undefined, ...o });
  strip.append(...[
    tile('turn', null, '3D', () => go({ look: '3d', move: POSES[l.move] ? l.move : 'sweep' }), l.look === '3d'),
    tile(null, cover1(slug), 'Cut-out', () => go({ look: 'cut', move: MOVE2[l.move] ? l.move : 'drift' }), l.look === 'cut'),
    real.length ? null : tile(null, photo.detail(slug), 'Close-up', () => go({ look: 'detail', move: MOVE2[l.move] ? l.move : 'zoom' }), l.look === 'detail'),
    real.length ? null : tile(null, photo.styled(slug), 'Styled', () => go({ look: 'styled', move: MOVE2[l.move] ? l.move : 'zoom' }), l.look === 'styled'),
    p?.ear || p?.worn || photo.hers(slug).length ? tile(null, p?.design ? photo.hers(slug)[0] : `/w/images/model/on-her/${slug}-480.webp`, 'On her', () => go({ look: 'her', move: 'drift' }), l.look === 'her') : null,
    ...real.map((m) => tile(null, m.poster ?? m.src, m.clip ? 'Clip' : 'Real', () => go({ look: 'real', src: m.src, move: 'zoom' }), l.look === 'real' && l.src === m.src)),
  ].filter(Boolean));
  // The studio's own photos of this piece.
  call('GET', 'shots').then((shots) => strip.append(
    ...shots.filter((n) => n.startsWith(`${slug}-`)).slice(0, 12).map((n) => tile(null, `/shots/${n}`, 'Studio', () => go({ look: 'file', src: `/shots/${n}`, move: 'zoom' }), l.src === `/shots/${n}`)),
    tile('studio', null, 'Shoot', () => shootFor(slug, (m) => go({ look: 'file', src: m.src, move: 'zoom', ground: m.keep ? 'keep' : undefined }))),
    tile('photo', null, 'Any picture', (e) => library(e.currentTarget, { slug, value: l.src, on: (m) => go({ look: 'file', src: m.src, move: m.clip ? 'still' : 'zoom', ground: m.keep ? 'keep' : undefined }) }), l.look === 'file' && !l.src?.startsWith('/shots/'))));
  const solid = look === '3d', src = pictureOf(l, slug, app.d, look);
  return [slotPick(E, api, l, set), part('Look', strip, look === 'cut' || solid || !src ? null : ground(E, api, l, set, src)),
    solid ? posePart(E, api, l, set) : look === 'cut' ? part('Move', chips(Object.entries(MOVE2), l.move ?? 'drift', (v) => set({ move: v })), num('Zoom', l.zoom ?? 1, { min: 0.3, max: 3, step: 0.02, def: 1 }, (v, done) => set({ zoom: v === 1 ? undefined : v }, done, { quiet: true })), tick('Flip', Boolean(l.flip), (v) => set({ flip: v || undefined })), ...bareTune(l, set, real.find((m) => m.cut)?.cut), ...tune(l, set))
      : look === 'her' ? picturePart(E, api, l, set) : picturePart(E, api, l, set, src)];
}
const WHY = { empty: 'Nothing to cut out', failed: 'Couldn’t cut it out', busy: 'No plain ground', coloured: 'No plain ground', dark: 'Too dark', pale: 'Too pale' };
/** What is behind a picture's product: nothing, unless it's wanted. */
function ground(E, api, l, set, src) {
  const c = app.d.cuts?.[src], bare = isBare(l, src, app.d);
  if (c?.why === 'not' || c?.why === 'missing') return null;
  const row = (...x) => h('div', { class: 'f' }, h('span', {}, 'Background'), h('div', { class: 'row tight' }, ...x));
  const pick = (v) => seg([['cut', 'Off'], ['keep', 'On']], v, async (to) => {
    if (to === 'keep') return set({ ground: 'keep' });
    if (!app.d.cuts?.[src]) set({ ground: undefined });
    const i = app.d.cuts?.[src] ?? (await tryIt(() => cutOut(src)));
    if (!i) return;
    (app.d.cuts ??= {})[src] = i;
    if (i.why) { toast(WHY[i.why] ?? WHY.failed, true); return api.paintSide(); }
    set({ ground: i.sure ? undefined : 'cut' });
  });
  if (l.ground === 'keep') return row(pick('keep'));
  if (bare === null) return row(h('span', { class: 'soft' }, 'Cutting out…'));
  if (c.why) return row(h('span', { class: 'soft' }, WHY[c.why] ?? WHY.failed), btn('', 'sync', async (e) => { delete app.d.cuts[src]; const i = await tryIt(() => cutOut(src), e.currentTarget); if (i) app.d.cuts[src] = i; api.paintSide(); api.redraw(); }, '', { name: 'Try again' }));
  return row(pick(bare ? 'cut' : 'keep'), h('a', { class: 'btn ic', href: `${c.png}&save=${src.split('/').pop().replace(/\.\w+$/, '')}.png`, title: 'Save as PNG', 'aria-label': 'Save as PNG' }, icon('down')));
}
const ROUND = { none: 'Plain', sticker: 'Sticker', hard: 'Hard shadow', glow: 'Glow', ghost: 'Ghost', torn: 'Torn', line: 'Outline', soft: 'Soft' };
/** For a product with nothing behind it: its shadow, and how clear its clear parts are. */
const bareTune = (l, set, c) => [
  choose('Edge', [['', 'As the style'], ...PIECE_FX.filter((k) => k !== 'soft').map((k) => [k, ROUND[k]])], l.edge ?? '', (v) => set({ edge: v || undefined })),
  num('Shadow', l.shadow ?? 0.24, { min: 0, max: 0.48, step: 0.02, def: 0.24 }, (v, done) => set({ shadow: v === 0.24 ? undefined : v }, done, { quiet: true })),
  c?.kind === 'photo' && c.sheet === 'white' ? num('Clear', l.glass ?? 0, { min: 0, max: 1, step: 0.05, def: 0 }, (v, done) => set({ glass: v || undefined }, done, { quiet: true })) : null,
].filter(Boolean);
const tune = (l, set) => [num('Brightness', l.bright ?? 1, { min: 0.4, max: 1.8, step: 0.02, def: 1 }, (v, done) => set({ bright: v === 1 ? undefined : v }, done, { quiet: true })), num('Colour', l.sat ?? 1, { min: 0, max: 2, step: 0.02, def: 1 }, (v, done) => set({ sat: v === 1 ? undefined : v }, done, { quiet: true }))];
/** A flat picture: how it fills its box and how it moves. */
function picturePart(E, api, l, set, src = null) {
  if (src && isBare(l, src, app.d)) return part('Picture',
    num('Zoom', l.zoom ?? 1, { min: 0.3, max: 4, step: 0.02, def: 1 }, (v, done) => set({ zoom: v === 1 ? undefined : v }, done, { quiet: true })), tick('Flip', Boolean(l.flip), (v) => set({ flip: v || undefined })),
    ...bareTune(l, set, app.d.cuts?.[src]), ...tune(l, set), chips(Object.entries(MOVE2), l.move ?? 'zoom', (v) => set({ move: v })));
  return part('Picture',
    h('div', { class: 'row tight' }, seg([['cover', 'Fill'], ['contain', 'Whole']], l.fit === 'contain' ? 'contain' : 'cover', (v) => set({ fit: v === 'contain' ? v : undefined })), tick('Flip', Boolean(l.flip), (v) => set({ flip: v || undefined }))),
    num('Zoom', l.zoom ?? 1, { min: 0.5, max: 4, step: 0.02, def: 1 }, (v, done) => set({ zoom: v === 1 ? undefined : v }, done, { quiet: true })),
    num('Across', l.fx ?? 0.5, { min: 0, max: 1, step: 0.01, def: 0.5 }, (v, done) => set({ fx: v }, done, { quiet: true })), num('Up, down', l.fy ?? 0.5, { min: 0, max: 1, step: 0.01, def: 0.5 }, (v, done) => set({ fy: v }, done, { quiet: true })),
    num('Corners', l.radius ?? 0, { min: 0, max: 540, step: 1, def: 0 }, (v, done) => set({ radius: v || undefined }, done, { quiet: true })), num('Shade', l.shade ?? 0, { min: 0, max: 0.9, step: 0.02, def: 0 }, (v, done) => set({ shade: v || undefined }, done, { quiet: true })),
    ...tune(l, set), chips(Object.entries(MOVE2), l.move ?? 'zoom', (v) => set({ move: v })));
}
/** The camera's move round a 3D thing. It belongs to the layer, not to the piece. */
function posePart(E, api, l, set) {
  const o = E.poseOf(l), reel = api.reel();
  const put = (key, i, v, done) => {
    const pair = [...(o[key] ?? [0, 0])];
    if (reel) pair[i] = v; else { pair[0] = v; pair[1] = v; }
    o[key] = pair;
    set({ pose: { ...(l.pose ?? {}), [key]: pair } }, done, { quiet: true });
    l.pose = { ...(l.pose ?? {}), [key]: pair };
  };
  const mid = (key) => (o[key] ? (o[key][0] + o[key][1]) / 2 : 0);
  const line = (label, key, opt) => (reel ? two(label, o[key] ?? [0, 0], opt, (i, v, done) => put(key, i, v, done)) : num(label, mid(key), opt, (v, done) => put(key, 0, v, done)));
  return part(l.type === 'piece' ? 'Move' : 'Camera',
    l.type === 'piece' ? chips(Object.entries(MOVE), l.move ?? 'sweep', (v) => set({ move: v, pose: undefined })) : null,
    h('div', { class: 'row tight' }, btn('Turn it', 'turn', () => api.orbit(!E.orbit), E.orbit ? 'go' : ''), reel ? seg([['start', 'Start'], ['both', 'Both'], ['end', 'End']], E.which, (v) => { api.which = v; api.paintSide(); }) : null, l.pose ? btn('', 'auto', () => set({ pose: undefined }), '', { name: 'As the move has it' }) : null),
    line('Height', 'el', { min: 4, max: 89, step: 1 }), line('Turn', 'az', { min: -180, max: 180, step: 1 }), line('Size', 'k', { min: 0.2, max: 3, step: 0.01 }), line('Light', 'light', { min: -180, max: 180, step: 1 }),
    l.type === 'piece' ? line('Spin', 'ry', { min: -360, max: 360, step: 1 }) : null, l.type === 'piece' ? line('Tilt', 'rz', { min: -90, max: 90, step: 1 }) : null, l.type === 'piece' ? line('Lift', 'y', { min: 0, max: 12, step: 0.1 }) : null,
    l.type === 'piece' ? h('div', { class: 'row tight' }, seg([['all', 'Whole'], ['detail', 'Best part']], o.part ?? 'all', (v) => set({ pose: { ...(l.pose ?? {}), part: v } }))) : null,
    num('Shadow', l.shadow ?? 0.24, { min: 0, max: 0.8, step: 0.02, def: 0.24 }, (v, done) => set({ shadow: v }, done, { quiet: true })),
    reel && l.type === 'piece' ? tick('Punch in', Boolean(l.punch), (v) => set({ punch: v || undefined })) : null,
    l.type === 'piece' && l.auto ? tick('Real clips first', true, () => set({ auto: undefined })) : null);
}
function photoPart(E, api, l, set) {
  return [part('', h('div', { class: 'row tight' }, btn(l.src ? 'Change' : 'Choose', 'photo', (e) => library(e.currentTarget, { slug: E.doc.slots[0], value: l.src, on: (m) => set({ src: m.src, ground: m.keep ? 'keep' : undefined }) }), 'go')), l.src && pictureOf(l) ? ground(E, api, l, set, l.src) : null), picturePart(E, api, l, set, pictureOf(l))];
}
function shapePart(E, api, l, set) {
  return part('Shape', h('div', { class: 'row tight' }, seg([['rect', 'Box'], ['ellipse', 'Round'], ['line', 'Line']], l.shape, (v) => set({ shape: v }))),
    colours(l.shape === 'line' ? 'Colour' : 'Fill', E.doc, l.fill, (v, done) => set({ fill: v }, done), { none: l.shape !== 'line' }),
    l.shape === 'line' ? null : colours('Edge', E.doc, l.stroke ?? 'none', (v, done) => set({ stroke: v === 'none' ? undefined : v }, done), { none: true }),
    l.shape === 'line' || l.stroke ? num('Thickness', l.width ?? 3, { min: 1, max: 60, step: 1 }, (v, done) => set({ width: v }, done, { quiet: true })) : null,
    l.shape === 'rect' ? num('Corners', l.radius ?? 0, { min: 0, max: 540, step: 1, def: 0 }, (v, done) => set({ radius: v || undefined }, done, { quiet: true })) : null);
}
function groupPart(E, api, l, set) {
  return [part('Pieces', h('div', { class: 'slotp' }, E.doc.slots.map((s, i) => h('button', { class: l.slots.includes(i) ? 'on' : '', title: app.d.piece(s)?.name, onclick: () => set({ slots: l.slots.includes(i) ? l.slots.filter((x) => x !== i) : [...l.slots, i].slice(0, 6) }) }, h('img', { src: cover1(s), alt: '' }))),
    h('button', { class: 'plus', title: 'Another piece', 'aria-label': 'Another piece', onclick: (e) => pop(e.currentTarget, pieceGrid(null, (x) => { closePop(); const n = api.addSlot(x); set({ slots: [...new Set([...l.slots, n])].slice(0, 6) }); api.paintTop(); }), { width: 460 }) }, icon('plus'))),
    seg([['3d', '3D'], ['cut', 'Cut-outs']], l.look ?? '3d', (v) => set({ look: v })),
    btn('Take apart', 'piece', () => api.apart(l)),
    api.reel() ? num('One every', l.gap ?? 0.6, { min: 0, max: 2, step: 0.05 }, (v, done) => set({ gap: v }, done, { quiet: true })) : null), l.look === 'cut' ? null : posePart(E, api, l, set)];
}
function boxPart(E, api, l, set) {
  return [part('', h('div', { class: 'row tight' }, seg([[true, 'Open'], [false, 'Shut']], l.open, (v) => set({ open: v })))), l.open ? slotPick(E, api, l, set) : null,
    part('Box', colours('Box', E.doc, l.colour ?? 'forest', (v, done) => set({ colour: v }, done)), colours('Ribbon', E.doc, l.ribbon ?? 'gold', (v, done) => set({ ribbon: v }, done)), h('label', { class: 'f' }, 'Name', h('input', { type: 'text', maxLength: 24, value: l.name ?? 'WINNIEE', oninput: (e) => set({ name: e.target.value }, false), onchange: (e) => set({ name: e.target.value }, true, { quiet: true }) }))), posePart(E, api, l, set)];
}
function cardPart(E, api, l, set) {
  return [part('Words', h('textarea', { rows: 3, value: say(l.text, E.doc, app.d, l), 'aria-label': 'Words', oninput: (e) => set({ text: e.target.value }, false), onchange: (e) => set({ text: e.target.value }, true, { quiet: true }) }),
    h('div', { class: 'row tight' }, seg([['3d', '3D'], ['2d', 'Flat']], l.look ?? '3d', (v) => set({ look: v })), api.reel() ? tick('Being written', Boolean(l.write), (v) => set({ write: v || undefined })) : null, tick('Italic', l.italic !== false, (v) => set({ italic: v ? undefined : false })))),
  slotPick(E, api, l, set), part('Type', ...typePart(E, api, { ...l, weight: l.weight ?? 500 }, set, { size: [60, 220] })),
  part('Card', colours('Paper', E.doc, l.paper ?? 'white', (v, done) => set({ paper: v }, done)), colours('Edge', E.doc, l.edge ?? 'gold', (v, done) => set({ edge: v }, done))), l.look === '2d' ? null : posePart(E, api, l, set)];
}
function listPart(E, api, l, set) {
  return [part('Lines', h('textarea', { rows: Math.max(3, l.items.length), value: l.items.map((x) => say(x, E.doc, app.d, l)).join('\n'), 'aria-label': 'Lines', oninput: (e) => set({ items: e.target.value.split('\n').slice(0, 12) }, false), onchange: (e) => set({ items: e.target.value.split('\n').filter((x) => x.trim()).slice(0, 12) }, true, { quiet: true }) }), num('Row', l.row ?? 132, { min: 40, max: 300, step: 1 }, (v, done) => set({ row: v }, done, { quiet: true }))),
    part('Type', ...typePart(E, api, l, set, { size: [14, 160] }), colours('Rule', E.doc, l.rule ?? 'none', (v, done) => set({ rule: v }, done), { none: true }))];
}
function chatPart(E, api, l, set) {
  const msgs = structuredClone(l.messages), put = (done = true, o) => set({ messages: structuredClone(msgs) }, done, o);
  return [part('Messages', h('div', { class: 'col msgs' }, msgs.map((m, i) => h('div', { class: 'row tight', style: 'flex-wrap:nowrap' },
    h('button', { class: 'side1', title: 'Change side', onclick: () => { m.me = !m.me; put(); } }, icon(m.me ? 'right' : 'left')),
    h('input', { type: 'text', value: say(m.text, E.doc, app.d, l), 'aria-label': `Message ${i + 1}`, oninput: (e) => { m.text = e.target.value; put(false); }, onchange: () => put(true, { quiet: true }) }),
    h('button', { class: 'side1', title: 'Delete', 'aria-label': 'Delete', onclick: () => { msgs.splice(i, 1); put(); } }, icon('x')))), btn('Message', 'plus', () => { msgs.push({ me: !msgs.at(-1)?.me, text: '…' }); put(); }))),
  part('Type', fonts('Font', l.font ?? 'body', (v) => set({ font: v }), { shown: (f) => E.family(f) }), num('Size', l.size ?? 50, { min: 18, max: 110, step: 1 }, (v, done) => set({ size: v }, done, { quiet: true })), colours('Mine', E.doc, l.mine, (v, done) => set({ mine: v }, done)), colours('Theirs', E.doc, l.theirs, (v, done) => set({ theirs: v }, done)))];
}
const arrowPart = (E, api, l, set) => part('Arrow', colours('Colour', E.doc, l.color, (v, done) => set({ color: v }, done)));

/** When it comes in and goes, in a reel. */
function timePart(E, api, l, set) {
  if (!api.reel()) return null;
  const dur = api.durOf(), kinds = ['text', 'list'].includes(l.type) ? Object.entries(IN) : Object.entries(IN).filter(([k]) => !['lines', 'type', 'guess'].includes(k));
  const span = l.span ?? [0, 1];
  return part('Timing',
    choose('Comes in', kinds, l.in?.type ?? 'none', (v) => set({ in: v === 'none' ? undefined : { ...(l.in ?? {}), type: v, at: l.in?.at ?? 0.1 } })),
    l.in && l.in.type !== 'none' && l.in.type !== 'guess' ? num('After', l.in.at ?? 0, { min: 0, max: Math.max(1, dur), step: 0.05 }, (v, done) => set({ in: { ...l.in, at: v } }, done, { quiet: true })) : null,
    l.in && l.in.type !== 'none' && l.in.type !== 'guess' ? num('Takes', l.in.dur ?? 0.55, { min: 0.05, max: 4, step: 0.05 }, (v, done) => set({ in: { ...l.in, dur: v } }, done, { quiet: true })) : null,
    choose('Goes', [['none', 'Stays'], ['fade', 'Fade'], ['left', 'Left'], ['right', 'Right'], ['drop', 'Down']], l.out?.type ?? 'none', (v) => set({ out: v === 'none' ? undefined : { type: v } })),
    two('On show', span.map((v) => v * 100), { min: 0, max: 100, step: 1 }, (i, v, done) => { const s = [...span]; s[i] = Math.max(0, Math.min(1, v / 100)); if (s[0] < s[1] - 0.02) { span[i] = s[i]; set({ span: s[0] === 0 && s[1] === 1 ? undefined : s }, done, { quiet: true }); } }));
}
function placePart(E, api, l, set) {
  const r = E.rects?.get(l.id);
  if (!r) return null;
  const put = (i, v, done) => api.change((d, s) => { const x = s.layers.find((q) => q.id === l.id), q = E.rects.get(l.id), b = [q.x, q.y, q.w, x.type === 'text' ? x.box[3] : q.h]; b[i] = v; api.free(x, b); }, done, { quiet: true });
  const [W, H] = E.doc.size;
  return part('Place', h('div', { class: 'grid2' }, ...[['X', 0, -W, W], ['Y', 1, -H, H], ['Width', 2, 16, W * 1.6], ['Height', 3, 8, H * 1.4]].filter(([, i]) => !(i === 3 && ['text', 'chat', 'list'].includes(l.type))).map(([n, i, a, b]) => num(n, [r.x, r.y, r.w, r.h][i], { min: a, max: b, step: 1 }, (v, done) => put(i, v, done)))),
    ['arrow', 'chat', 'list'].includes(l.type) ? null : num('Tilt', l.rot ?? 0, { min: -180, max: 180, step: 1, def: 0 }, (v, done) => set({ rot: v || undefined }, done, { quiet: true })),
    num('See-through', Math.round((1 - (l.op ?? 1)) * 100), { min: 0, max: 100, step: 1, def: 0 }, (v, done) => set({ op: v ? 1 - v / 100 : undefined }, done, { quiet: true })),
    l.flow0 ? btn('Back in place', 'auto', () => api.change((d, s) => { const x = s.layers.find((q) => q.id === l.id); x.flow = x.flow0; delete x.flow0; })) : null);
}

/* ------------------------------ the picture ------------------------------ */

function picturePanel(E, api) {
  const s = api.sc(), b = s.bg, set = (p, done = true, o) => api.change((d, x) => { Object.assign(x.bg, p); for (const k of Object.keys(x.bg)) if (x.bg[k] === undefined) delete x.bg[k]; }, done, o);
  const kind = (t) => api.change((d, x) => { x.bg = t === 'two' ? { type: 'two', from: x.bg.color ?? 'champagne', to: 'parchment', angle: 180 } : t === 'image' ? { type: 'image', src: undefined, color: x.bg.color ?? 'parchment' } : t === 'cloth' ? { type: 'cloth', name: 'linenStone' } : { type: 'color', color: x.bg.color ?? x.bg.from ?? 'parchment' }; });
  return h('div', { class: 'col' },
    part('Behind', seg([['color', 'Colour'], ['two', 'Blend'], ['image', 'Photo'], ['cloth', 'Cloth']], b.type, kind),
      b.type === 'color' ? colours('', E.doc, b.color, (v, done) => api.change((d, x) => { api.reink(x, x.bg.color, v); x.bg.color = v; }, done)) : null,
      ...(b.type === 'two' ? [colours('From', E.doc, b.from, (v, done) => set({ from: v }, done)), colours('To', E.doc, b.to, (v, done) => set({ to: v }, done)), num('Angle', b.angle ?? 180, { min: 0, max: 360, step: 5 }, (v, done) => set({ angle: v }, done, { quiet: true }))] : []),
      ...(b.type === 'image' ? [btn(b.src ? 'Change' : 'Choose', 'photo', (e) => library(e.currentTarget, { slug: E.doc.slots[0], value: b.src, on: (m) => set({ src: m.src }) }), 'go'), num('Zoom', b.zoom ?? 1, { min: 1, max: 4, step: 0.02, def: 1 }, (v, done) => set({ zoom: v }, done, { quiet: true })), num('Across', b.fx ?? 0.5, { min: 0, max: 1, step: 0.01, def: 0.5 }, (v, done) => set({ fx: v }, done, { quiet: true })), num('Up, down', b.fy ?? 0.5, { min: 0, max: 1, step: 0.01, def: 0.5 }, (v, done) => set({ fy: v }, done, { quiet: true })), num('Blur', b.blur ?? 0, { min: 0, max: 60, step: 1, def: 0 }, (v, done) => set({ blur: v || undefined }, done, { quiet: true })), api.reel() ? chips(Object.entries(MOVE2), b.move ?? 'still', (v) => set({ move: v })) : null] : []),
      b.type === 'cloth' ? h('div', { class: 'lib' }, Object.entries(CLOTH).map(([k, n]) => h('div', { class: 'lt' }, h('button', { class: b.name === k ? 'on' : '', title: n, onclick: () => set({ name: k }) }, h('img', { src: `/cloth/${k}.jpg`, alt: n, loading: 'lazy' }))))) : null,
      b.type === 'image' || b.type === 'cloth' ? num('Shade', b.shade ?? 0, { min: 0, max: 0.9, step: 0.02, def: 0 }, (v, done) => set({ shade: v || undefined }, done, { quiet: true })) : null,
      styleOf(E.doc) && (b.type === 'color' || b.type === 'two') ? tick('Pattern', s.art !== false, (v) => api.change((d, x) => { if (v) delete x.art; else x.art = false; })) : null,
      E.doc.scenes.length > 1 ? btn('On every picture', 'dup', () => api.change((d, x) => { for (const q of d.scenes) q.bg = structuredClone(x.bg); })) : null),
    api.reel() ? part('Time', num('Beats', s.beats ?? 4, { min: 0.5, max: 24, step: 0.5 }, (v, done) => api.change((d, x) => { x.beats = v; }, done, { quiet: true })), E.i ? choose('Comes in', Object.entries(TRANSN), s.trans ?? 'slide', (v) => api.change((d, x) => { x.trans = v; })) : null) : null);
}

/* ------------------------------ the style ------------------------------ */

function stylePanel(E, api) {
  const st = E.doc.style ?? {}, look = st.look ?? null, slug = E.doc.slots[0];
  // Until it has been edited, a post keeps following its idea, in any style.
  const set = (p) => (E.edited || E.ad ? api.change((d) => { d.style = { ...(d.style ?? {}), ...p }; for (const k of Object.keys(d.style)) if (d.style[k] === undefined || d.style[k] === null) delete d.style[k]; }) : api.patch({ ...('look' in p ? { look: p.look ?? null } : {}), ...('tone' in p ? { tone: p.tone ?? null } : {}), ...('seed' in p ? { lookSeed: p.seed ?? null } : {}) }, { redo: true }));
  const tile = (id, name) => h('button', { class: (look ?? 'brand') === id ? 'on' : '', title: name, onclick: () => set({ look: id === 'brand' ? undefined : id }) }, styleThumb(id, { slug, tone: st.tone, w: 96 }), h('span', {}, name));
  return h('div', { class: 'col' },
    part('', h('div', { class: 'stg' }, tile('brand', 'Winniee'), STYLES.map((s) => tile(s.id, s.name)))),
    look ? part('', seg([['own', 'Style’s colours'], ['brand', 'Winniee’s colours']], st.tone === 'brand' ? 'brand' : 'own', (v) => set({ tone: v === 'brand' ? 'brand' : undefined })), btn('Another drawing', 'shuffle', () => set({ seed: Math.floor(Math.random() * 900) + 1 }))) : null,
    lookPart(E, api));
}

/* ------------------------------ the post ------------------------------ */

/** Its fonts and its own colours. */
function lookPart(E, api) {
  const restyle = (p, done = true) => api.change((d) => { d.style = { ...(d.style ?? {}), ...p }; for (const k of Object.keys(d.style)) if (d.style[k] === undefined) delete d.style[k]; }, done);
  const st = E.doc.style ?? {};
  const changed = Boolean(st.head || st.body || Object.keys(st.colors ?? {}).length);
  const colourRow = (k) => {
    const v = ink(E.doc, app.d, k);
    return h('label', { class: 'pal', title: k }, h('input', { type: 'color', value: v, oninput: (e) => restyle({ colors: { ...(E.doc.style?.colors ?? {}), [k]: e.target.value } }, false), onchange: () => restyle({}) }), h('span', {}, k));
  };
  return part('Fonts and colours', fonts('Headings', st.head ?? E.family('head'), (v) => restyle({ head: v }), { brand: false, shown: (x) => E.family(x) }), fonts('Text', st.body ?? E.family('body'), (v) => restyle({ body: v }), { brand: false, shown: (x) => E.family(x) }),
      h('div', { class: 'pals' }, Object.keys(PALETTE).map(colourRow)),
      h('div', { class: 'row tight' }, changed ? btn('Use for everything', 'brush', async () => { await tryIt(() => post('settings', { look: { head: E.family('head'), body: E.family('body'), colors: { ...(app.d.look?.colors ?? {}), ...(st.colors ?? {}) } } })); app.d.look = { head: E.family('head'), body: E.family('body'), colors: { ...(app.d.look?.colors ?? {}), ...(st.colors ?? {}) } }; restyle({ head: undefined, body: undefined, colors: undefined }); toast('Set for everything'); }) : null, changed ? btn('As the style', 'auto', () => restyle({ head: undefined, body: undefined, colors: undefined })) : null));
}
function postPanel(E, api) {
  const it = E.it, f = format(it.format);
  return h('div', { class: 'col' },
    ...(E.ad ? [] : [it.kind === 'story' ? null : part('Caption', (() => { const ta = h('textarea', { rows: 7, value: api.captionOf(), 'aria-label': 'Caption', oninput: (e) => { it.caption = e.target.value; it.ownCaption = true; clearTimeout(E.capT); E.capT = setTimeout(() => api.patch({ caption: e.target.value }), 700); } }); return ta; })(), h('div', { class: 'row tight' }, btn('Copy', 'copy', () => copy(api.captionOf())), it.ownCaption ? btn('As written', 'auto', async () => { it.ownCaption = false; await api.patch({ caption: null }); api.paintSide(); }) : null)),
    part('', h('div', { class: 'two' }, h('label', { class: 'f' }, 'Date', h('input', { type: 'date', value: it.date, onchange: (e) => e.target.value && api.patch({ date: e.target.value }) })), h('label', { class: 'f' }, 'Time', h('input', { type: 'time', value: it.time, onchange: (e) => e.target.value && api.patch({ time: e.target.value }) }))),
      api.reel() ? h('label', { class: 'f' }, 'Music', h('select', { onchange: (e) => api.patch({ music: e.target.value === 'none' ? 'none' : e.target.value ? { style: e.target.value, seed: Math.floor(Math.random() * 99999) } : null }) }, [['', 'Best match'], ['none', 'None'], ...Object.keys(app.d.music).map((k) => [k, k.replace(/-/g, ' ')])].map(([v, l]) => h('option', { value: v, selected: v === (it.music === 'none' ? 'none' : it.music?.style ?? '') }, l)))) : null,
      seg(Object.entries(KIND), E.doc.kind, async (k) => { if (k === E.doc.kind) return; await api.saveNow(); if (!E.edited && f?.kinds.includes(k)) await api.patch({ kind: k }, { redo: true }); else { await api.patch({ doc: E.doc }); await api.patch({ kind: k }, { redo: true }); } })),
    ideaPart(E, api),
    part('', h('div', { class: 'row tight' },
      btn('Save as design', 'star', async (e) => { const name = prompt('Name it', f?.name ?? 'My design'); if (!name) return; await api.saveNow(); const r = await tryIt(() => post('design-save', { name, doc: E.doc, format: it.format, params: it.params, caption: it.ownCaption ? it.caption : '' }), e.currentTarget); if (r) toast('Saved in Make'); }),
      btn('Copy post', 'dup', async (e) => { await api.saveNow(); const r = await tryIt(() => post('new', { copy: E.id, date: it.date }), e.currentTarget); if (r) { await app.refresh(); toast('Copied'); } }),
      E.edited ? btn('Start over', 'undo', async () => { if (!confirm('Drop every change to this post?')) return; E.dirty = false; E.it.doc = undefined; await api.patch({ doc: null }, { redo: true }); }) : null,
      btn('', 'trash', async () => { if (!confirm('Delete this post?')) return; E.dirty = false; await post('delete', { id: E.id }); E.gone = true; api.close(); }, 'warn', { name: 'Delete' })))].filter(Boolean)));
}

/** The idea it started from. Changing it makes the post again. */
function ideaPart(E, api) {
  const it = E.it, f = format(it.format), d = app.d;
  if (!f) return null;
  const remake = async (params) => {
    if (E.edited && !confirm('This makes the post again from the idea and drops your changes. Go on?')) return api.paintSide();
    E.dirty = false;
    await api.patch({ params, texts: {}, doc: null }, { redo: true });
  };
  const opt = (list, v, on) => h('select', { onchange: (e) => on(e.target.value) }, list.map(([k, l]) => h('option', { value: k, selected: k === String(v) }, l)));
  const fields = f.fields.map((x) => {
    const v = it.params[x.key], set = (n, more = {}) => remake({ ...it.params, [x.key]: n, ...more });
    if (x.type === 'recipient' || x.type === 'occasion' || x.type === 'budget') {
      const list = { recipient: d.gifting.recipients, occasion: d.gifting.occasions, budget: d.gifting.budgets }[x.type];
      return h('label', { class: 'f' }, { recipient: 'For', occasion: 'Occasion', budget: 'Budget' }[x.type], opt(list.map((o) => [o.id, o.label]), v, (n) => {
        const p = { ...it.params, [x.key]: n };
        if ('recipient' in p) p.slugs = picksUnder(d, p.recipient, p.occasion, p.budget).slice(0, 3);
        else if (x.type === 'budget') { const max = d.gifting.budgets.find((b) => b.id === n)?.max ?? Infinity; p.slugs = d.forSale.filter((q) => q.price < max).sort((a, b) => b.price - a.price).filter((q, i, a) => a.findIndex((z) => z.category === q.category) === i).slice(0, 4).map((q) => q.slug); }
        remake(p);
      }));
    }
    if (x.type === 'look') return h('label', { class: 'f' }, 'Look', opt(d.looks.map((l) => [l.slug, l.name]), v, set));
    if (x.type === 'note') return h('label', { class: 'f' }, 'Note', opt(d.gifting.notes.map((n, i) => [String(i), `${n.occasion}: ${n.lines[0]}`]), v, (n) => set(Number(n))));
    if (x.type === 'day') return h('label', { class: 'f' }, 'Date', opt(d.days.filter((y) => y.date >= it.date).slice(0, 8).map((y) => [y.date, y.name]), v, set));
    return null;
  }).filter(Boolean);
  return h('details', { class: 'part idea' }, h('summary', {}, `Idea · ${f.name}`), ...fields,
    h('label', { class: 'f' }, 'Kind of post', opt(FORMATS.filter((x) => x.kinds.includes(it.kind)).map((x) => [x.id, x.name]), it.format, async (n) => {
      if (E.edited && !confirm('This makes the post again and drops your changes. Go on?')) return api.paintSide();
      const slug = E.doc.slots[0], nf = FORMATS.find((x) => x.id === n);
      const params = create({ id: it.id, date: it.date, time: it.time, kind: it.kind, formatId: n, d, settings: app.state.settings, params: Object.fromEntries(nf.fields.filter((x) => x.type === 'piece' && x.key !== 'b').map((x) => [x.key, slug])), pick: { date: it.date, day: d.days.find((x) => x.date >= it.date) } }).params;
      E.dirty = false;
      await api.patch({ format: n, params, texts: {}, doc: null }, { redo: true });
    })),
    btn('Other words', 'shuffle', async () => { if (E.edited && !confirm('This makes the post again and drops your changes. Go on?')) return; E.dirty = false; await api.patch({ v: (it.v ?? 0) + 1, texts: {}, caption: null, doc: null }, { redo: true }); }));
}
