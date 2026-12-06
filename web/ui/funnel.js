// Funnel: the marketing plan by stage. Get seen, help him choose, get the order, after the order.
// Everything here is the owner's to change: the mix, each stage, the plays (recipes for posts),
// comment keywords, the profile and paid ads. A play becomes a post in the plan with Make.
import { SIZES } from '/shared/formats.js';
import { FORMATS } from '/shared/formats.js';
import { clean, compile } from '/shared/doc.js';
import { CTAS, KINDS, SLIDES, STAGE_IDS, WHO, facts, mixOf, playStatus, specFor, suggestPieces } from '/shared/funnel.js';
import { app, btn, call, copy, h, post, seg, thumb, toast, toggle, tryIt } from './core.js';
import { closePop, pop } from './controls.js';
import { openEditor } from './editor.js';

const F = { data: null, stage: 'all', loading: false };
const label = (list, k) => list.find(([x]) => x === k)?.[1] ?? k;
const ctx = () => ({ orders: app.state.settings.orders, today: app.state.today });
const ro = () => Boolean(app.state?.online);

function fetchFunnel() {
  if (F.loading) return;
  F.loading = true;
  call('GET', 'funnel').then((f) => { F.data = f; F.loading = false; if (app.view === 'funnel') app.draw(); }, (e) => { F.loading = false; toast(e.message, true); });
}
/** Saves the whole funnel; the server keeps only what it knows. */
async function keep(redraw = true) {
  F.data = await post('funnel', { funnel: F.data });
  if (redraw) app.draw();
}
export const funnelChanged = () => { F.data = null; };

/* ------------------------------ a play's pictures ------------------------------ */

const docFor = (play, slugs) => {
  const s = specFor(play, slugs ?? suggestPieces(play, app.d, 0), app.d, ctx());
  return { doc: clean(compile({ kind: s.kind, size: SIZES[s.kind], scenes: s.scenes }, app.d), app.d, SIZES), caption: s.caption };
};

/* ------------------------------ stages and the mix ------------------------------ */

function mixBar(parts, cls) {
  return h('div', { class: `fmix ${cls}` }, STAGE_IDS.map((s) => (parts[s] ? h('i', { class: s, style: `flex:${parts[s]}`, title: `${s} ${parts[s]}%` }, `${parts[s]}%`) : null)));
}

function stages() {
  const f = F.data, aim = f.mixes[f.mix], now = mixOf(app.state.items, app.state.today);
  const setAim = (s, v) => { f.mixes[f.mix][s] = Math.max(0, Math.min(100, Math.round(Number(v) || 0))); keep(); };
  return h('section', {},
    h('div', { class: 'row', style: 'margin-bottom:12px' },
      seg(Object.entries(f.mixes).map(([k, m]) => [k, m.name]), f.mix, (v) => { f.mix = v; if (ro()) app.draw(); else keep(); }),
      h('span', { style: 'flex:1' }),
      h('label', { class: 'row soft' }, 'Plan by this mix', toggle(f.planByMix, (v) => { if (ro()) return; f.planByMix = v; keep(); }, 'Plan by this mix'))),
    h('div', { class: 'fmixes' },
      h('div', { class: 'row' }, h('b', { class: 'fl' }, 'Aim'), mixBar(aim, 'aim')),
      h('div', { class: 'row' }, h('b', { class: 'fl' }, 'Planned'), now.total ? mixBar(now.share, 'now') : h('span', { class: 'soft' }, 'Nothing planned in the next 4 weeks'), h('span', { class: 'soft' }, now.total ? `${now.total} posts, next 4 weeks` : ''))),
    h('div', { class: 'fstages' }, f.stages.map((st) => h('div', { class: `card fstage ${st.id}` },
      h('div', { class: 'row' }, h('span', { class: `chip fs ${st.id}` }, st.short), h('span', { style: 'flex:1' }),
        ro() ? h('b', {}, `${aim[st.id]}%`) : h('label', { class: 'row tight soft' }, h('input', { type: 'number', min: 0, max: 100, value: aim[st.id], class: 'fpct', 'aria-label': `${st.name} share`, onchange: (e) => setAim(st.id, e.target.value) }), '%'),
        ro() ? null : btn('', 'brush', (e) => editStage(e.currentTarget, st), '', { name: `Edit ${st.name}` })),
      h('h2', {}, st.name),
      h('p', {}, st.goal),
      h('p', { class: 'soft' }, st.who),
      h('div', { class: 'row tight' }, st.measure.map((m) => h('span', { class: 'chip' }, m))),
      h('p', { class: 'soft fpaid' }, h('b', {}, 'Ads '), st.paid),
      h('button', { class: 'fcount', onclick: () => { F.stage = st.id; app.draw(); document.getElementById('plays')?.scrollIntoView({ behavior: 'smooth' }); } }, `${f.plays.filter((p) => p.stage === st.id).length} plays`)))));
}

function editStage(anchor, st) {
  const field = (name, key, rows = 2) => h('label', { class: 'f' }, name, h('textarea', { rows, oninput: (e) => { st[key] = e.target.value; } }, st[key]));
  pop(anchor, h('div', { class: 'col' },
    h('label', { class: 'f' }, 'Name', h('input', { type: 'text', value: st.name, oninput: (e) => { st.name = e.target.value; } })),
    field('Goal', 'goal'), field('Who', 'who'),
    h('label', { class: 'f' }, 'Measure (one a line)', h('textarea', { rows: 4, oninput: (e) => { st.measure = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean); } }, st.measure.join('\n'))),
    field('Ads', 'paid', 3),
    h('div', { class: 'row' }, btn('Save', 'check', () => tryIt(async () => { closePop(); await keep(); toast('Saved'); }), 'go'))), { width: 380 });
}

/* ------------------------------ plays ------------------------------ */

function playCard(play) {
  const st = playStatus(play, app.d, ctx());
  const reel = play.kind === 'reel';
  const canMake = !play.needs?.some((n) => ['filmed', 'layout', 'buyer'].includes(n));
  const chips = [label(KINDS, play.kind), label(WHO, play.who), play.slides.length > 1 && play.kind === 'carousel' ? `${play.slides.length} pictures` : null, play.keyword ? `Comment ${play.keyword}` : null].filter(Boolean);
  return h('article', { class: `card fplay ${play.stage}` },
    h('button', { class: 'fpv', title: 'See every picture', onclick: (e) => preview(e.currentTarget, play) }, thumb(() => docFor(play).doc, 200), reel ? h('span', { class: 'chip dark fk' }, 'Reel') : null),
    h('div', { class: 'col fbody' },
      h('div', { class: 'row' }, h('span', { class: `chip fs ${play.stage}` }, F.data.stages.find((s) => s.id === play.stage)?.short), h('h3', {}, play.name)),
      h('div', { class: 'row tight' }, chips.map((c) => h('span', { class: 'chip' }, c))),
      play.hooks[0] ? h('p', { class: 'fhook' }, `“${facts(play.hooks[0], app.d, ctx())}”`) : null,
      h('details', {}, h('summary', { class: 'soft' }, 'Why'), h('p', { class: 'soft' }, play.why),
        play.hooks.length > 1 ? h('div', {}, h('b', {}, 'Hooks'), h('ul', {}, play.hooks.map((x) => h('li', {}, x)))) : null,
        play.shots?.length ? h('div', {}, h('b', {}, 'Shots'), h('ol', {}, play.shots.map((x) => h('li', {}, x)))) : null,
        h('p', { class: 'soft' }, h('b', {}, 'Watch '), play.measure)),
      st.needs.length ? h('div', { class: 'row tight' }, st.needs.map((n) => h('span', { class: 'chip bad' }, n))) : null,
      st.problems.length ? h('div', { class: 'row tight' }, st.problems.map((p) => h('span', { class: `chip ${p.stop ? 'bad' : ''}`, title: p.say }, p.say))) : null,
      ro() ? null : h('div', { class: 'row tight', style: 'margin-top:auto' },
        btn('Make', 'make', (e) => makeIt(e.currentTarget, play), canMake ? 'go' : '', { disabled: !canMake, title: canMake ? 'Add it to the plan' : 'Not in Charcha yet' }),
        btn('Edit', 'brush', () => editPlay(play)),
        btn('', 'dup', () => tryIt(async () => { const c = { ...structuredClone(play), id: `${play.id}-copy`, name: `${play.name} (copy)` }; F.data.plays.splice(F.data.plays.indexOf(play) + 1, 0, c); await keep(); }), '', { name: 'Copy' }),
        btn('', 'trash', (e) => pop(e.currentTarget, h('div', { class: 'col' }, h('b', {}, `Delete “${play.name}”?`), btn('Delete', 'trash', () => tryIt(async () => { closePop(); F.data.plays = F.data.plays.filter((x) => x !== play); await keep(); }), 'warn')), { width: 260 }), '', { name: 'Delete' }))));
}

/** Every picture of a play, big enough to read, with its caption. */
function preview(anchor, play) {
  const { doc, caption } = docFor(play);
  pop(anchor, h('div', { class: 'col' },
    h('div', { class: 'row' }, h('h2', { style: 'flex:1' }, play.name), btn('', 'x', closePop, '', { name: 'Close' })),
    h('div', { class: 'fstrip' }, doc.scenes.map((_, i) => h('figure', {}, thumb(() => doc, 260, 'pic', i), h('figcaption', { class: 'soft' }, play.slides[i]?.role ?? '')))),
    caption ? h('p', { class: 'fcap' }, caption) : null,
    play.kind === 'reel' && play.shots?.length ? h('div', {}, h('b', {}, 'Shots'), h('ol', {}, play.shots.map((x) => h('li', {}, x)))) : null), { wide: true });
}

/** Pick the pieces and the day, then it goes into the plan and opens in the editor. */
function makeIt(anchor, play) {
  const chosen = suggestPieces(play, app.d, Date.now() % 997);
  let date = app.state.today;
  const pieces = app.d.ours;
  pop(anchor, h('div', { class: 'col' },
    h('b', {}, play.name),
    chosen.map((slug, i) => h('label', { class: 'f' }, `Piece ${i + 1}`, h('select', { onchange: (e) => { chosen[i] = e.target.value; } }, pieces.map((p) => h('option', { value: p.slug, selected: p.slug === slug }, p.name))))),
    h('label', { class: 'f' }, 'From', h('input', { type: 'date', value: date, min: app.state.today, onchange: (e) => { date = e.target.value; } })),
    h('p', { class: 'soft' }, 'Goes on the first day from then without one.'),
    btn('Make', 'make', (e) => tryIt(async () => {
      const it = await post('funnel-make', { play: play.id, slugs: chosen, date, next: true });
      closePop();
      await app.refresh();
      toast(`Added to ${it.date}`);
      openEditor(it.id);
    }, e.currentTarget), 'go')), { width: 320 });
}

/* ------------------------------ editing a play ------------------------------ */

const lines = (v) => String(v).split('\n').map((x) => x.trim()).filter(Boolean);
function editPlay(play) {
  const p = structuredClone(play);
  const strip = h('div', { class: 'fstrip small' });
  const draw = () => {
    let doc;
    try { doc = docFor(p).doc; } catch { doc = null; }
    strip.replaceChildren(...(doc?.scenes ?? []).map((_, i) => thumb(() => doc, 150, 'pic', i)));
  };
  let soon;
  const later = () => { clearTimeout(soon); soon = setTimeout(draw, 350); };
  const text = (name, key, rows = 1, o = {}) => h('label', { class: 'f' }, name, rows > 1
    ? h('textarea', { rows, oninput: (e) => { p[key] = o.list ? lines(e.target.value) : e.target.value; later(); } }, o.list ? (p[key] ?? []).join('\n') : p[key] ?? '')
    : h('input', { type: 'text', value: p[key] ?? '', oninput: (e) => { p[key] = e.target.value; later(); } }));
  const pick = (name, key, options, after) => h('label', { class: 'f' }, name, h('select', { onchange: (e) => { p[key] = e.target.value; after?.(); later(); } }, options.map(([k, l]) => h('option', { value: k, selected: k === p[key] }, l))));
  const needs = [['giftBox', 'Gift box on'], ['buyer', 'A real buyer'], ['filmed', 'Filming'], ['layout', 'A new layout'], ['real', 'Real pieces']];
  const slidesBox = h('div', { class: 'col fslides' });
  const pieceOpts = () => [['', '—'], ...Array.from({ length: Math.max(1, p.pieces) }, (_, i) => [String(i), `Piece ${i + 1}`])];
  const drawSlides = () => slidesBox.replaceChildren(...p.slides.map((s, i) => {
    const set = (k, v) => { if (v === '' || v === undefined) delete s[k]; else s[k] = v; later(); };
    const move = (k) => { const j = i + k; if (j < 0 || j >= p.slides.length) return; [p.slides[i], p.slides[j]] = [p.slides[j], p.slides[i]]; drawSlides(); later(); };
    const extra = {
      list: () => h('label', { class: 'f' }, 'Lines (one a line, or {{care}})', h('textarea', { rows: 3, oninput: (e) => { s.items = e.target.value.trim() === '{{care}}' ? '{{care}}' : lines(e.target.value); later(); } }, Array.isArray(s.items) ? s.items.join('\n') : s.items ?? '')),
      chat: () => h('label', { class: 'f' }, 'Messages (“me: …” for his)', h('textarea', { rows: 3, oninput: (e) => { s.messages = lines(e.target.value).map((x) => (/^me:/i.test(x) ? { me: true, text: x.replace(/^me:\s*/i, '') } : { me: false, text: x })); later(); } }, (s.messages ?? []).map((m) => `${m.me ? 'me: ' : ''}${m.text}`).join('\n'))),
      grid: () => h('label', { class: 'f' }, 'Under ₹ (empty: the play’s pieces)', h('input', { type: 'number', value: s.under ?? '', oninput: (e) => { set('under', e.target.value ? Number(e.target.value) : ''); } })),
      versus: () => h('div', { class: 'row' }, ['a', 'b'].map((k) => h('select', { 'aria-label': k === 'a' ? 'Left' : 'Right', onchange: (e) => set(k, Number(e.target.value)) }, pieceOpts().slice(1).map(([v, l]) => h('option', { value: v, selected: String(s[k] ?? (k === 'a' ? 0 : 1)) === v }, l))))),
      photo: () => h('select', { 'aria-label': 'Photo', onchange: (e) => set('photo', e.target.value) }, [['styled', 'Styled'], ['detail', 'Detail']].map(([v, l]) => h('option', { value: v, selected: (s.photo ?? 'styled') === v }, l))),
    }[s.layout];
    return h('div', { class: 'fslide' },
      h('span', { class: 'chip' }, String(i + 1)),
      h('select', { 'aria-label': 'Layout', onchange: (e) => { s.layout = e.target.value; drawSlides(); later(); } }, SLIDES.map(([k, l]) => h('option', { value: k, selected: k === s.layout }, l))),
      h('input', { type: 'text', value: s.text ?? '', placeholder: 'Words', 'aria-label': 'Words', oninput: (e) => set('text', e.target.value) }),
      ['title', 'piece'].includes(s.layout) ? h('input', { type: 'text', value: s.sub ?? '', placeholder: 'Small line', 'aria-label': 'Small line', oninput: (e) => set('sub', e.target.value) }) : null,
      ['piece', 'turn', 'photo', 'her', 'box', 'note'].includes(s.layout) ? h('select', { 'aria-label': 'Piece', onchange: (e) => set('piece', e.target.value === '' ? '' : Number(e.target.value)) }, pieceOpts().map(([v, l]) => h('option', { value: v, selected: String(s.piece ?? '') === v }, l))) : null,
      h('input', { type: 'text', value: s.role ?? '', placeholder: 'Job', 'aria-label': 'Job', class: 'frole', oninput: (e) => { s.role = e.target.value; } }),
      extra?.(),
      h('div', { class: 'row tight' }, btn('', 'up', () => move(-1), '', { name: 'Earlier' }), btn('', 'dn', () => move(1), '', { name: 'Later' }), btn('', 'x', () => { p.slides.splice(i, 1); drawSlides(); later(); }, '', { name: 'Remove' })));
  }), btn('Picture', 'plus', () => { p.slides.splice(Math.max(0, p.slides.length - 1), 0, { layout: 'piece', text: '{name}', sub: '{price}', piece: 0, role: '' }); drawSlides(); later(); }));
  drawSlides();
  const types = FORMATS.map((x) => [x.id, x.name]);
  pop(null, h('div', { class: 'col fedit' },
    h('div', { class: 'row' }, h('h2', { style: 'flex:1' }, play.name), btn('', 'x', closePop, '', { name: 'Close' })),
    h('div', { class: 'fgrid' },
      h('div', { class: 'col' },
        text('Name', 'name'),
        h('div', { class: 'row' }, pick('Stage', 'stage', F.data.stages.map((s) => [s.id, s.name])), pick('Kind', 'kind', KINDS), pick('For', 'who', WHO)),
        h('div', { class: 'row' }, pick('Filed under', 'format', types),
          h('label', { class: 'f' }, 'Pieces', h('input', { type: 'number', min: 0, max: 4, value: p.pieces, oninput: (e) => { p.pieces = Math.max(0, Math.min(4, Number(e.target.value) || 0)); drawSlides(); later(); } })),
          h('label', { class: 'f' }, 'Comment word', h('input', { type: 'text', value: p.keyword ?? '', oninput: (e) => { p.keyword = e.target.value.toUpperCase(); } }))),
        text('Hooks (one a line; the first goes on the first picture)', 'hooks', 3, { list: true }),
        text('Caption', 'caption', 3),
        h('div', { class: 'row' }, pick('Ask for', 'cta', CTAS), text('Watch', 'measure')),
        h('div', { class: 'row tight' }, h('span', { class: 'soft' }, 'Needs'), needs.map(([k, l]) => h('label', { class: 'row tight' }, h('input', { type: 'checkbox', checked: p.needs?.includes(k), onchange: (e) => { p.needs = [...new Set([...(p.needs ?? []).filter((x) => x !== k), ...(e.target.checked ? [k] : [])])]; } }), l))),
        text('Why', 'why', 3),
        p.kind === 'reel' ? text('Shots (one a line)', 'shots', 4, { list: true }) : null,
        h('p', { class: 'soft' }, 'In words: {name} {price} {line} {meaning} for the piece; {{exchangeDays}} {{freeShippingFrom}} {{occasion}} {{orderBy}} {{note:Birthday}} from the shop.')),
      h('div', { class: 'col' }, h('b', {}, 'Pictures'), slidesBox, strip)),
    h('div', { class: 'row' }, btn('Save', 'check', () => tryIt(async () => {
      const i = F.data.plays.indexOf(play);
      F.data.plays[i] = p;
      closePop();
      await keep();
      toast('Saved');
    }), 'go'))), { wide: true });
  draw();
}

/* ------------------------------ keywords, profile, paid, research ------------------------------ */

function keywords() {
  const f = F.data;
  return h('section', {}, h('h2', {}, 'Comment words'),
    h('div', { class: 'fkw' }, f.keywords.map((k, i) => h('div', { class: 'card fk1' },
      h('div', { class: 'row' }, ro() ? h('b', {}, k.word) : h('input', { type: 'text', value: k.word, class: 'fword', 'aria-label': 'Word', onchange: (e) => { k.word = e.target.value.toUpperCase(); keep(); } }),
        h('span', { style: 'flex:1' }), btn('', 'copy', () => copy(facts(k.reply, app.d, ctx())), '', { name: 'Copy the reply' }),
        ro() ? null : btn('', 'trash', () => { f.keywords.splice(i, 1); keep(); }, '', { name: 'Remove' })),
      ro() ? null : h('textarea', { rows: 3, 'aria-label': `Reply to ${k.word}`, onchange: (e) => { k.reply = e.target.value; keep(); } }, k.reply),
      h('p', { class: 'soft' }, facts(k.reply, app.d, ctx())))),
    ro() ? null : btn('Word', 'plus', () => { f.keywords.push({ word: 'NEW', reply: '' }); keep(); })));
}

function profile() {
  const pr = F.data.profile, plays = F.data.plays;
  const name = (id) => plays.find((x) => x.id === id)?.name ?? id;
  const playPick = (value, on) => h('select', { onchange: (e) => on(e.target.value) }, h('option', { value: '' }, '—'), plays.map((x) => h('option', { value: x.id, selected: x.id === value }, x.name)));
  return h('section', {}, h('h2', {}, 'Profile'),
    h('div', { class: 'fprof' },
      h('div', { class: 'card col fbox' }, h('b', {}, 'Bio'),
        ro() ? pr.bio.map((x) => h('p', {}, x)) : [0, 1, 2].map((i) => h('input', { type: 'text', value: pr.bio[i] ?? '', maxLength: 50, 'aria-label': `Bio line ${i + 1}`, onchange: (e) => { pr.bio[i] = e.target.value; pr.bio = pr.bio.filter(Boolean); keep(); } }))),
      h('div', { class: 'card col fbox' }, h('b', {}, 'Highlights'),
        pr.highlights.map((x, i) => h('div', { class: ro() ? 'row tight' : 'fhrow' },
          ro() ? h('span', { class: 'chip' }, x.name) : h('input', { type: 'text', value: x.name, maxLength: 15, class: 'fhl', 'aria-label': 'Highlight name', onchange: (e) => { x.name = e.target.value; keep(); } }),
          ro() ? h('span', { class: 'soft' }, name(x.play)) : playPick(x.play, (v) => { x.play = v; keep(); }),
          ro() ? null : btn('', 'x', () => { pr.highlights.splice(i, 1); keep(); }, '', { name: 'Remove' }))),
        ro() || pr.highlights.length >= 8 ? null : btn('Highlight', 'plus', () => { pr.highlights.push({ name: 'New', play: '' }); keep(); })),
      h('div', { class: 'card col fbox' }, h('b', {}, 'Pinned'),
        [0, 1, 2].map((i) => (ro() ? h('p', {}, name(pr.pinned[i] ?? '')) : playPick(pr.pinned[i], (v) => { pr.pinned[i] = v; pr.pinned = pr.pinned.filter(Boolean); keep(); }))),
        pr.pinNote ? h('p', { class: 'soft' }, pr.pinNote) : null)));
}

function paid() {
  const pd = F.data.paid;
  const field = (c, key, name, rows = 1) => (ro() ? h('p', {}, h('b', {}, `${name} `), c[key]) : h('label', { class: 'f' }, name, rows > 1
    ? h('textarea', { rows, onchange: (e) => { c[key] = e.target.value; keep(); } }, c[key])
    : h('input', { type: 'text', value: c[key], onchange: (e) => { c[key] = e.target.value; keep(); } })));
  return h('section', {}, h('h2', {}, 'Ads'),
    h('p', { class: 'soft fnote' }, pd.note),
    h('div', { class: 'fpaid2' }, pd.campaigns.map((c) => h('div', { class: 'card col fbox' },
      h('div', { class: 'row' }, h('b', { style: 'flex:1' }, c.name), ro() ? h('span', { class: 'chip' }, `${c.share}%`) : h('label', { class: 'row tight soft' }, h('input', { type: 'number', min: 0, max: 100, value: c.share, class: 'fpct', 'aria-label': `${c.name} share`, onchange: (e) => { c.share = Number(e.target.value) || 0; keep(); } }), '%')),
      field(c, 'goal', 'Goal'), field(c, 'audience', 'Who', 2), field(c, 'creatives', 'Ads', 3)))),
    h('div', { class: 'row', style: 'margin-top:12px' }, h('span', { class: 'soft' }, 'Ads wait for: orders open, the shop’s web address, the Instagram account, real pieces. See Ads.'), btn('Ads', 'ads', () => app.go('ads'))));
}

function research() {
  const r = F.data.research;
  const group = (from, title) => {
    const list = r.filter((x) => x.from === from);
    return list.length ? h('div', { class: 'col' }, h('b', {}, title), h('ul', { class: 'fres' }, list.map((x) => h('li', {}, x.say, ' ', x.src ? h('a', { href: x.src, target: '_blank', rel: 'noopener', class: 'soft' }, 'source') : null)))) : null;
  };
  return h('section', {}, h('details', { class: 'card fbox' }, h('summary', {}, h('h2', { style: 'display:inline' }, 'What we found')),
    group('instagram', 'On Instagram (December 2026)'), group('web', 'Studies and ad guides')));
}

/* ------------------------------ the screen ------------------------------ */

export function funnel(top) {
  if (!F.data) {
    fetchFunnel();
    return [top('Funnel'), h('p', { class: 'soft' }, '…')];
  }
  const f = F.data;
  const plays = f.plays.filter((p) => F.stage === 'all' || p.stage === F.stage);
  return [
    top('Funnel', ro() ? null : btn('', 'undo', (e) => pop(e.currentTarget, h('div', { class: 'col' }, h('b', {}, 'Back to the starting funnel?'), h('p', { class: 'soft' }, 'Your changes here are lost.'), btn('Start again', 'undo', () => tryIt(async () => { closePop(); F.data = await post('funnel-reset'); app.draw(); }), 'warn')), { width: 280 }), '', { name: 'Start again' })),
    stages(),
    h('section', { id: 'plays' },
      h('div', { class: 'row', style: 'margin-bottom:14px' }, h('h2', { style: 'margin-right:auto' }, 'Plays'),
        seg([['all', 'All'], ...f.stages.map((s) => [s.id, s.name])], F.stage, (v) => { F.stage = v; app.draw(); }),
        ro() ? null : btn('Play', 'plus', () => { const p = { id: `play-${Date.now().toString(36)}`, stage: F.stage === 'all' ? 'seen' : F.stage, name: 'New play', kind: 'carousel', who: 'both', format: 'story', pieces: 1, why: '', hooks: ['Your hook.'], slides: [{ layout: 'title', text: 'Your hook.', pieces: 'all', role: 'Hook' }, { layout: 'piece', text: '{name}', sub: '{price}', piece: 0, role: 'Show' }, { layout: 'end', text: 'Save it.', role: 'Ask' }], caption: '', cta: 'save', measure: '' }; f.plays.push(p); keep(false).then(() => editPlay(f.plays.find((x) => x.id === p.id))); })),
      h('div', { class: 'fplays' }, plays.map(playCard))),
    keywords(),
    profile(),
    paid(),
    research(),
  ];
}
