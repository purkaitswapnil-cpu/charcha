// The app's screens.
import { inr, knownPrices, photo } from '/shared/data.js';
import { addDays, dayMonth, monthName, monthYear, range, weekday, weekdayName } from '/shared/dates.js';
import { PILLARS, SIZES } from '/shared/formats.js';
import { PALETTE, compile } from '/shared/doc.js';
import { family, ink } from '/engine/layers.js';
import { LIMITS } from '/shared/rules.js';
import { app, btn, call, copy, cutOut, docOf, h, icon, post, save, seg, start as load, thumb, toast, toggle, tryIt } from './core.js';
import { cover1, fonts } from './controls.js';
import { shelf, studioPanel } from './studio.js';
import { KIND, openAd, openEditor, statusChip, toPhone, when } from './editor.js';
import { make, makeMore } from './make.js';
import { designs } from './designs.js';
import { funnel } from './funnel.js';
import { STYLES, style } from '/shared/styles.js';
import { closePop, pop } from './controls.js';

const main = document.getElementById('view');
const start = async () => { await load(); app.prices = knownPrices(app.d); app.palette = PALETTE; };
const fileAt = (it, f) => `/out/${it.id.replace(/[^a-z0-9-]/gi, '_')}/${f}?${it.made.stamp}`;
/** A post's first picture: the finished one if it's made. */
const face = (it, w, cls = 'pic') => (it.ready && it.made ? h('img', { class: cls, src: fileAt(it, it.kind === 'reel' ? 'cover.jpg' : it.made.files[0]), alt: '', loading: 'lazy' }) : thumb(() => docOf(it), w, cls));
const VIEWS = [['today', 'Today'], ['gallery', 'Gallery'], ['month', 'Month'], ['funnel', 'Funnel'], ['make', 'Make'], ['studio', 'Studio'], ['pieces', 'Pieces'], ['designs', 'Designs'], ['ads', 'Ads'], ['replies', 'Replies'], ['setup', 'Setup']];
const top = (title, ...right) => h('header', { class: 'top' }, h('h1', {}, title), ...right);
const S = () => app.state.settings;
const good = (it) => !it.problems.some((p) => p.stop);

const dropItem = (it, el) => confirm(`Delete "${it.name}"?`) && tryIt(async () => {
  for (const v of document.querySelectorAll('main video')) v.pause();
  await post('delete', { id: it.id });
  await app.refresh();
}, el);

/* ------------------------------ today ------------------------------ */

function card(it) {
  const src = `/out/${it.id.replace(/[^a-z0-9-]/gi, '_')}`;
  const pv = h('div', { class: 'pv', onclick: () => openEditor(it.id) },
    it.kind === 'reel' && it.ready ? h('video', { class: 'pic', src: `${src}/reel.mp4?${it.made.stamp}`, poster: `${src}/cover.jpg?${it.made.stamp}`, muted: true, loop: true, playsInline: true, preload: 'none', onmouseenter: (e) => e.target.play().catch(() => {}), onmouseleave: (e) => e.target.pause() }) : face(it, 432),
    it.kind === 'reel' ? h('span', { class: 'play' }, icon('play')) : null, h('span', { class: 'ed1' }, icon('edit'), 'Edit'));
  const bar = it.making !== null ? h('div', { class: 'bar', 'data-making': it.id }, h('i', { style: `width:${Math.round(it.making * 100)}%` })) : null;
  return h('article', { class: 'card' },
    h('div', { class: 'when' }, icon(it.kind), h('b', {}, it.time), h('span', { class: 'soft' }, it.name), statusChip(it)),
    pv, bar,
    it.error ? h('span', { class: 'chip bad' }, it.error.slice(0, 60)) : null,
    it.sticker ? h('span', { class: 'soft' }, `${it.sticker.type}: ${it.sticker.text}`) : null,
    it.caption ? h('div', { class: 'cap' }, it.caption) : null,
    h('div', { class: 'row' },
      it.status === 'posted' ? null : btn(it.status === 'approved' ? 'Approved' : 'Approve', 'check', (e) => tryIt(() => post('item', { id: it.id, patch: { status: it.status === 'approved' ? 'idea' : 'approved' } }), e.currentTarget), it.status === 'approved' ? '' : 'go', { disabled: !good(it) }),
      it.ready && it.made?.files?.length ? h('a', { class: 'btn ic', href: `${fileAt(it, it.made.files[0])}&save=winniee-${it.date}-${it.format}.${it.made.files[0].split('.').pop()}`, download: `winniee-${it.date}-${it.format}.${it.made.files[0].split('.').pop()}`, title: 'Download', 'aria-label': 'Download' }, icon('down')) : null,
      it.caption ? btn('', 'copy', () => copy(it.caption), '', { name: 'Copy caption' }) : null,
      btn('', 'phone', (e) => toPhone([it.id], e.currentTarget), '', { name: 'Send to phone', disabled: !good(it) }),
      it.status === 'posted' ? null : btn('Posted', null, (e) => tryIt(() => post('item', { id: it.id, patch: { status: 'posted' } }), e.currentTarget)),
      btn('', 'trash', (e) => dropItem(it, e.currentTarget), 'warn', { name: 'Delete' })));
}
function today() {
  const t = app.state.today;
  const items = app.state.items;
  if (!items.length) return [top('Today'), h('div', { class: 'card empty' }, h('h2', {}, 'Nothing planned yet'), btn('Fill the month', 'spark', fillMonth, 'go'), btn('Make the first nine', null, openingNine))];
  const days = range(t, 7).filter((day) => items.some((i) => i.date === day && i.status !== 'skipped'));
  const week = items.filter((i) => i.date >= t && i.date <= addDays(t, 6) && i.status !== 'posted' && i.status !== 'skipped' && good(i));
  const left = week.filter((i) => !i.ready);
  // Is it safe to shut the laptop?
  const sv = app.state.on.server, going = items.filter((i) => i.status === 'approved' && i.kind !== 'story' && i.date >= t && !i.held && good(i)), waiting = sv ? going.filter((i) => i.date <= addDays(t, 13) && !i.server) : [];
  const line = !sv ? null : sv.error ? h('p', { class: 'chip bad' }, `${sv.error}. Trying again every minute.`) : waiting.length ? h('p', { class: 'soft' }, `Sending ${waiting.length} to the server. Keep the laptop open.`) : sv.to ? h('p', { class: 'soft' }, `Approved posts are on the server up to ${dayMonth(sv.to)}. You can close the laptop.`) : null;
  return [
    top(`${weekdayName(t, 'long')}, ${dayMonth(t)}`,
      week.some((i) => i.held) ? btn('Need real photos', 'pieces', () => app.go('pieces')) : null,
      left.length ? btn(`Make the week · ${left.length}`, 'spark', () => { post('make-week'); toast('Making the week…'); }) : null,
      week.some((i) => i.status === 'idea') ? btn('Approve the week', 'check', (e) => tryIt(async () => { for (const i of week.filter((x) => x.status === 'idea')) await post('item', { id: i.id, patch: { status: 'approved' } }); }, e.currentTarget), 'go') : null),
    line,
    ...days.map((day) => h('section', { style: 'margin-bottom:34px' }, h('h2', { style: 'margin-bottom:12px' }, day === t ? 'Today' : day === addDays(t, 1) ? 'Tomorrow' : `${weekdayName(day, 'long')} ${dayMonth(day)}`), h('div', { class: 'today' }, items.filter((i) => i.date === day && i.status !== 'skipped').map(card)))),
  ];
}
const fillMonth = (e) => tryIt(async () => { const r = await post('fill', { days: 30 }); toast(r.added ? `${r.added} ideas` : 'Already full'); await app.refresh(); }, e?.currentTarget);
const openingNine = (e) => tryIt(async () => { const r = await post('opening', {}); toast(`${r.added} posts`); await app.refresh(); }, e?.currentTarget);

/* ------------------------------ gallery ------------------------------ */

const fileOf = fileAt;
/** Everything already made, ready to watch. */
function gallery() {
  const done = app.state.items.filter((i) => i.ready && i.made && i.status !== 'skipped');
  if (!done.length) return [top('Gallery'), h('div', { class: 'card empty' }, h('h2', {}, 'Nothing made yet'), btn('Make the week', 'spark', () => { post('make-week'); toast('Making the week…'); }, 'go'))];
  const under = (it, extra) => h('figcaption', {}, h('div', {}, h('button', { class: 'nm', onclick: () => openEditor(it.id) }, it.name), h('div', { class: 'soft' }, [style(it.look)?.name, extra, dayMonth(it.date)].filter(Boolean).join(' · '))),
    btn('', 'plus', () => makeMore({ kind: it.kind, format: it.format, look: it.look ?? 'brand' }), '', { name: 'More like this' }),
    h('a', { class: 'btn ic', href: `${fileOf(it, it.made.files[0])}&save=winniee-${it.date}-${it.format}.${it.made.files[0].split('.').pop()}`, download: `winniee-${it.date}-${it.format}.${it.made.files[0].split('.').pop()}`, title: 'Download', 'aria-label': 'Save' }, icon('down')),
    btn('', 'trash', (e) => dropItem(it, e.currentTarget), 'warn', { name: 'Delete' }));
  const reel = (it) => {
    const v = h('video', { src: fileOf(it, 'reel.mp4'), poster: fileOf(it, 'cover.jpg'), playsInline: true, loop: true, preload: 'none', onplay: () => { for (const o of document.querySelectorAll('main video')) if (o !== v) o.pause(); } });
    const b = h('button', { class: 'go', 'aria-label': `Play ${it.name}`, onclick: () => { v.controls = true; b.remove(); v.play(); } }, h('span', { class: 'play' }, icon('play')));
    return h('figure', {}, h('div', { class: 'sl' }, v, b, h('button', { class: 'ed1 on', onclick: () => openEditor(it.id) }, icon('edit'), 'Edit')), under(it, `${Math.round(it.made.seconds)} s`));
  };
  const pics = (it) => {
    let at = 0;
    const img = h('img', { src: fileOf(it, it.made.files[0]), alt: it.name, loading: 'lazy', class: 'can', onclick: () => openEditor(it.id, { scene: at }) });
    const n = it.made.files.length;
    const dots = h('div', { class: 'dots' });
    const go = (to) => { at = (to + n) % n; img.src = fileOf(it, it.made.files[at]); dots.replaceChildren(...it.made.files.map((_, i) => h('i', { class: i === at ? 'on' : '' }))); };
    if (n > 1) go(0);
    return h('figure', {}, h('div', { class: 'sl' }, img, h('button', { class: 'ed1 on', onclick: () => openEditor(it.id, { scene: at }) }, icon('edit'), 'Edit'), n > 1 ? [h('button', { class: 'ar lf', 'aria-label': 'Previous', onclick: () => go(at - 1) }, icon('left')), h('button', { class: 'ar rt', 'aria-label': 'Next', onclick: () => go(at + 1) }, icon('right')), dots] : null), under(it, n > 1 ? `${n} pictures` : ''));
  };
  const group = (title, list, draw) => (list.length ? h('section', {}, h('h2', {}, `${title} · ${list.length}`), h('div', { class: 'made' }, list.map(draw))) : null);
  return [top('Gallery', btn('Make more', 'plus', () => makeMore(), 'go')), group('Reels', done.filter((i) => i.kind === 'reel'), reel), group('Posts', done.filter((i) => i.kind === 'post'), pics), group('Stories', done.filter((i) => i.kind === 'story'), pics)];
}

/* ------------------------------ month ------------------------------ */

const month = { from: null, mode: 'cal' };
const monday = (iso) => addDays(iso, -((weekday(iso) + 6) % 7));
function tile(it, w = 130) {
  return h('button', { class: `it ${it.status} ${good(it) ? '' : 'bad'}`, title: `${it.time} ${it.name}`, 'aria-label': `${when(it)} ${it.name}`, draggable: it.status !== 'posted', ondragstart: (e) => e.dataTransfer.setData('text/plain', it.id), onclick: () => openEditor(it.id) },
    face(it, w, ''), h('span', { class: 'st' }), h('span', { class: 'k' }, icon(it.kind)));
}
function monthView() {
  const t = app.state.today;
  // Five weeks from this one, so what's coming is always on top.
  month.from ??= monday(t);
  const items = app.state.items;
  const last = addDays(month.from, 34);
  const inView = items.filter((i) => i.date >= month.from && i.date <= last);
  const head = top(month.from.slice(0, 7) === last.slice(0, 7) ? monthYear(last) : `${monthName(month.from)} – ${monthYear(last)}`,
    btn('', 'left', () => { month.from = addDays(month.from, -28); app.draw(); }, '', { name: 'Earlier' }), btn('', 'right', () => { month.from = addDays(month.from, 28); app.draw(); }, '', { name: 'Later' }),
    seg([['cal', 'Calendar'], ['grid', 'Profile']], month.mode, (v) => { month.mode = v; app.draw(); }),
    btn('Make', 'plus', () => makeMore()), btn('Styles', 'brush', (e) => pop(e.currentTarget, h('div', { class: 'col' }, [['mix', 'Mix them all'], ['brand', 'Winniee'], ...STYLES.map((s) => [s.id, s.name])].map(([k, l]) => h('button', { class: 'fontr', onclick: () => { closePop(); tryIt(async () => { const r = await post('restyle', { mode: k }); toast(`${r.changed} changed`); await app.refresh(); }); } }, l))), { width: 240 })), btn('Fill 30 days', 'spark', fillMonth, 'go'),
    items.some((i) => i.date >= t && i.status === 'idea') ? btn('Clear ideas', 'trash', (e) => confirm('Remove every idea you haven’t approved?') && tryIt(() => post('clear'), e.currentTarget)) : null,
    inView.some((i) => i.status === 'approved') ? btn('Approved', 'down', (e) => tryIt(async () => { toast('Making files…'); save(await post('zip', { ids: inView.filter((i) => i.status === 'approved').map((i) => i.id) })); }, e.currentTarget)) : null);
  if (month.mode === 'grid') return [head, profile()];
  const cells = range(month.from, 35).map((day) => {
    const its = items.filter((i) => i.date === day);
    const name = app.d.days.find((x) => x.date === day)?.name;
    const cell = h('div', { class: `day ${day < t ? 'out' : ''} ${day === t ? 'now' : ''}`,
      ondragover: (e) => { e.preventDefault(); cell.classList.add('drop'); }, ondragleave: () => cell.classList.remove('drop'),
      ondrop: (e) => { e.preventDefault(); cell.classList.remove('drop'); const id = e.dataTransfer.getData('text/plain'); if (id) tryIt(() => post('item', { id, patch: { date: day } })); } },
    h('div', { class: 'n' }, h('span', {}, day === month.from || day.endsWith('-01') ? dayMonth(day) : Number(day.slice(8))), name ? h('em', { title: name }, name) : null), h('div', { class: 'its' }, its.map((i) => tile(i))));
    return cell;
  });
  return [head, h('div', { class: 'cal' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => h('div', { class: 'dow' }, x)), cells)];
}
const bioText = () => S().bio || ['Contemporary resin jewellery.', 'Gifts she’ll keep.', 'Designed in India.'].join('\n');
/** What a visitor would see on Instagram once everything planned is out. */
function profile() {
  const grid = app.state.items.filter((i) => i.kind !== 'story' && i.status !== 'skipped').sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
  const area = h('textarea', { rows: 4, maxLength: 150, value: bioText(), onchange: (e) => tryIt(() => post('settings', { bio: e.target.value })) });
  return h('div', { class: 'row', style: 'align-items:flex-start;gap:28px' },
    h('div', { class: 'phone' }, h('div', { class: 'who' }, h('div', { class: 'av' }, 'W'), h('div', {}, h('b', {}, S().handle || 'winniee'), h('div', { class: 'soft' }, `${grid.length} posts`))), h('div', { class: 'bio' }, bioText()), h('div', { class: 'g' }, grid.map((i) => tile(i, 180)))),
    h('div', { class: 'col', style: 'width:300px' }, h('label', { class: 'f' }, 'Bio', area), btn('Copy bio', 'copy', () => copy(area.value)), grid.length ? null : btn('Make the first nine', 'spark', openingNine, 'go')));
}

/* ------------------------------ studio ------------------------------ */

function studio() {
  const s = shelf(async (n, el) => {
    const slug = app.d.live.find((p) => n.startsWith(`${p.slug}-`))?.slug;
    const it = await tryIt(() => post('new', { format: 'macro', kind: 'post', params: { slug, src: `/shots/${n}` } }), el);
    if (it) { await app.refresh(); openEditor(it.id); }
  });
  return [top('Studio'), studioPanel({ onShot: (src, shots) => s.paint(shots) }), s.el];
}

/* ------------------------------ pieces ------------------------------ */

const WHY = { scene: 'More than the piece: used whole', empty: 'Nothing to cut out: used whole', busy: 'No plain ground: used whole', coloured: 'No plain ground: used whole', pale: 'Too pale for its ground: used whole', dark: 'Too dark: used whole', failed: 'Couldn’t be cut out: used whole' };
/** Each piece: its 3D stand-in, until real photos or clips are dropped on it. */
function pieces() {
  const real = app.d.real ?? {};
  const reload = async () => { await start(); app.draw(); };
  const send = async (slug, files) => {
    const todo = [];
    for (const f of files) {
      toast('Adding…');
      await tryIt(async () => {
        const r = await fetch(`/api/real?slug=${encodeURIComponent(slug)}&name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f });
        const list = await r.json();
        if (!r.ok) throw new Error(list.error);
        todo.push(...(list[slug] ?? []).filter((m) => !m.clip && !m.cut && !m.why).map((m) => m.src));
      });
    }
    await reload();
    if (!todo.length) return;
    toast('Cutting out…');
    await Promise.all([...new Set(todo)].map((src) => cutOut(src).catch(() => null)));
    await reload();
  };
  const card = (p) => {
    const list = real[p.slug] ?? [];
    const pick = h('input', { type: 'file', multiple: true, accept: 'image/*,video/*', hidden: true, onchange: (e) => send(p.slug, [...e.target.files]) });
    const el = h('article', { class: 'card pc',
      ondragover: (e) => { e.preventDefault(); el.classList.add('drop'); }, ondragleave: () => el.classList.remove('drop'),
      ondrop: (e) => { e.preventDefault(); el.classList.remove('drop'); send(p.slug, [...e.dataTransfer.files]); } },
    h('img', { class: 'pic', src: list[0] ? (list[0].clip ? list[0].poster : list[0].cut?.png ?? list[0].src) : photo.thumb(p.slug), alt: p.name, loading: 'lazy' }),
    h('div', { class: 'row' }, h('b', {}, p.name), h('span', { class: list.length ? 'chip ok' : 'chip' }, list.length ? `Real · ${list.length}` : p.design ? (p.pictures === 'reference' ? 'Reference' : 'Design') : 'Placeholder')),
    list.length ? h('div', { class: 'own' }, list.map((m) => h('div', {}, h('img', { src: m.clip ? m.poster : m.src, alt: '' }), m.clip ? h('span', { class: 'k' }, icon('play')) : m.cut ? h('span', { class: 'k', title: 'Background off' }, icon('check')) : m.why ? h('span', { class: 'k no', title: WHY[m.why] ?? WHY.failed }, '!') : h('span', { class: 'k', title: 'Cutting out…' }, '…'), h('button', { 'aria-label': 'Delete', onclick: () => confirm('Delete it?') && tryIt(async () => { await post('real-delete', { slug: p.slug, src: m.src }); await reload(); }) }, icon('x'))))) : null,
    app.state.online ? null : btn('Add photos or clips', 'make', () => pick.click()), pick);
    return el;
  };
  return [top('Pieces'), h('div', { class: 'pcs' }, app.d.live.map(card))];
}

/* ------------------------------ ads ------------------------------ */

const AD = { data: null, at: 0, focus: {} };
/** An ad's picture: as made, or as edited. */
function adPic(a, size) {
  const key = a.keys[size], made = () => AD.data.docs[key] ?? compile({ kind: size, size: SIZES[size], scenes: [{ ...a.scene, i: 0 }] }, app.d);
  return h('button', { class: 'adp', title: 'Edit', 'aria-label': `Edit ${a.name}`, onclick: () => openAd({ key, name: a.name, doc: made(), edited: Boolean(AD.data.docs[key]), fresh: () => compile({ kind: size, size: SIZES[size], scenes: [{ ...a.scene, i: 0 }] }, app.d), done: () => { AD.data = null; if (app.view === 'ads') app.draw(); } }) }, thumb(made, size === 'ad-feed' ? 260 : 200), size === 'ad-feed' ? h('span', { class: 'ed1 on' }, icon('edit'), 'Edit') : null);
}
function adsView() {
  const load = async () => { AD.data = await tryIt(() => post('ads', { focus: AD.focus })); if (app.view === 'ads') app.draw(); };
  if (!AD.data) { load(); return [top('Ads')]; }
  const c = AD.data.campaigns[AD.at];
  const sel = (label, options, key) => h('select', { style: 'width:170px', 'aria-label': label, onchange: (e) => { AD.focus = { ...AD.focus, [key]: e.target.value || undefined }; AD.data = null; app.draw(); } }, h('option', { value: '' }, label), options.map(([v, l]) => h('option', { value: v, selected: AD.focus[key] === v }, l)));
  const pack = (list) => async (e) => tryIt(async () => { toast(`Making ${list.length * 15} pictures…`); save(await post('ads-zip', { campaigns: list })); }, e.currentTarget);
  const count = (v, n) => h('span', { class: `cnt ${v.length > n ? 'over' : ''}` }, `${v.length}/${n}`);
  return [
    top('Ads', sel('Anyone', app.d.gifting.recipients.map((r) => [r.id, r.label]), 'recipient'), sel('Any budget', app.d.gifting.budgets.filter((b) => b.max).map((b) => [b.id, b.label]), 'budget'), sel('Any piece', app.d.live.map((p) => [p.slug, p.name]), 'slug'), btn('All three', 'down', pack(AD.data.campaigns)), btn('This one', 'down', pack([c]), 'go')),
    AD.data.before.length ? h('div', { class: 'row', style: 'margin-bottom:16px' }, AD.data.before.map((x) => h('span', { class: 'chip bad' }, x))) : null,
    h('div', { class: 'row', style: 'margin-bottom:18px' }, seg(AD.data.campaigns.map((x, i) => [i, x.name]), AD.at, (v) => { AD.at = v; app.draw(); }), h('span', { class: 'soft' }, c.audience)),
    h('div', { class: 'adlist' }, c.ads.map((a) => {
      const p = h('div', { class: 'p' }, ['ad-feed', 'ad-square', 'ad-tall'].map((size) => adPic(a, size)));
      const field = (label, key, n, area) => {
        const cnt = h('span', {}, count(a[key], n));
        return h('label', { class: 'f' }, h('span', {}, label, cnt), h(area ? 'textarea' : 'input', { ...(area ? { rows: 2 } : { type: 'text' }), value: a[key], oninput: (e) => { a[key] = e.target.value; cnt.replaceChildren(count(a[key], n)); } }));
      };
      return h('article', { class: 'card ad' }, p, h('div', { class: 't' }, h('div', { class: 'row' }, h('h2', { style: 'margin-right:auto' }, a.name), a.ai ? h('span', { class: 'chip' }, 'AI label') : null, a.problems.map((x) => h('span', { class: x.stop ? 'chip bad' : 'chip' }, x.say))),
        field('Text', 'text', LIMITS.adText, true), field('Headline', 'headline', LIMITS.adHeadline), field('Description', 'description', LIMITS.adDescription),
        h('div', { class: 'row' }, btn('Text', 'copy', () => copy(a.text)), btn('Link', 'link', () => copy(a.link)))));
    })),
    h('div', { class: 'row', style: 'margin-top:22px' }, h('span', { class: 'soft' }, 'Ad Library'), AD.data.library.map((x) => h('a', { class: 'btn', href: x.url, target: '_blank', rel: 'noreferrer' }, x.q))),
  ];
}

/* ------------------------------ replies ------------------------------ */

const RE = { text: '', channel: 'instagram', out: null };
const TRY = ['Need a gift for my wife under 1500', 'jhumka kitne ka hai?', 'Can it reach by 25 December?', 'Is it hypoallergenic?', 'Thoda kam karo na', 'My earring arrived broken'];
function replies() {
  const out = h('div', { class: 'col' });
  const paint = () => {
    const r = RE.out;
    out.replaceChildren(...(r ? [
      h('div', { class: 'row' }, h('span', { class: 'chip' }, r.intent), ...r.pieces.map((s) => h('span', { class: 'chip' }, app.d.piece(s).name)), r.handover ? h('span', { class: 'chip bad' }, r.why ?? 'You answer this') : null, ...r.problems.map((x) => h('span', { class: 'chip bad' }, x))),
      ...r.drafts.map((x) => h('div', {}, h('div', { class: 'bub' }, x), h('div', { class: 'row' }, btn('Copy', 'copy', () => copy(x))))),
    ] : []));
  };
  const go = async () => { RE.out = RE.text.trim() ? await tryIt(() => post('reply', { text: RE.text, channel: RE.channel })) : null; paint(); };
  let t;
  const area = h('textarea', { rows: 5, placeholder: 'Paste a message', value: RE.text, 'aria-label': 'Message', oninput: (e) => { RE.text = e.target.value; clearTimeout(t); t = setTimeout(go, 350); } });
  paint();
  return [
    top('Replies', seg([['instagram', 'Instagram'], ['whatsapp', 'WhatsApp']], RE.channel, (v) => { RE.channel = v; go(); app.draw(); })),
    h('div', { class: 'rep' }, h('div', { class: 'col' }, area, h('div', { class: 'row' }, TRY.map((x) => h('button', { class: 'chip', style: 'height:30px', onclick: () => { RE.text = x; area.value = x; go(); } }, x)))), out),
  ];
}

/* ------------------------------ setup ------------------------------ */

/** The fonts and colours of everything that is made. */
function brandCard() {
  const doc = { style: {} }, look = () => app.d.look ?? {};
  const set = async (p) => {
    const next = { ...look(), ...p };
    await tryIt(async () => { await post('settings', { look: next }); await start(); app.draw(); });
  };
  return h('div', { class: 'card' }, h('h2', {}, 'Brand'),
    fonts('Headings', family(doc, app.d, 'head'), (v) => set({ head: v }), { brand: false, shown: (f) => family(doc, app.d, f) }), fonts('Text', family(doc, app.d, 'body'), (v) => set({ body: v }), { brand: false, shown: (f) => family(doc, app.d, f) }),
    h('div', { class: 'pals' }, Object.keys(PALETTE).map((k) => h('label', { class: 'pal', title: k }, h('input', { type: 'color', value: ink(doc, app.d, k), onchange: (e) => set({ colors: { ...(look().colors ?? {}), [k]: e.target.value } }) }), h('span', {}, k)))),
    Object.keys(look()).length ? btn('Back to Winniee’s', 'auto', () => tryIt(async () => { await post('settings', { look: {} }); await start(); app.draw(); })) : null);
}

function setup() {
  const s = S(), on = app.state.on;
  const set = (patch) => tryIt(async () => { await post('settings', patch); await app.refresh(); });
  const num = (key) => h('input', { class: 'num', type: 'number', min: 0, max: 7, value: s.perWeek[key], 'aria-label': KIND[key], onchange: (e) => set({ perWeek: { ...s.perWeek, [key]: Math.max(0, Math.min(7, Number(e.target.value) || 0)) } }) });
  const time = (key) => h('input', { type: 'time', style: 'width:120px', value: s.times[key], 'aria-label': `${KIND[key]} time`, onchange: (e) => e.target.value && set({ times: { ...s.times, [key]: e.target.value } }) });
  const con = (name, ok, need) => h('div', { class: 'line' }, h('span', { class: `dot ${ok ? 'on' : ''}` }), h('div', { style: 'flex:1' }, name, ok ? null : h('code', {}, need)));
  return [
    top('Setup', btn('Sync', 'sync', (e) => tryIt(async () => { const r = await post('sync'); toast(r.error ?? 'Synced'); app.d = null; await start(); app.draw(); }, e.currentTarget))),
    h('div', { class: 'setup' },
      h('div', { class: 'card' }, h('h2', {}, 'Shop'),
        h('div', { class: 'line' }, 'Orders', seg([['closed', 'Closed'], ['open', 'Open']], s.orders, (v) => set({ orders: v }))),
        h('label', { class: 'f' }, 'Instagram name', h('input', { type: 'text', value: s.handle, onchange: (e) => set({ handle: e.target.value.trim().replace(/^@/, '') }) })),
        h('label', { class: 'f' }, 'Domain', h('input', { type: 'text', value: s.website, placeholder: 'None yet', onchange: (e) => set({ website: e.target.value.trim() }) }))),
      h('div', { class: 'card' }, h('h2', {}, 'Posting'),
        seg([['plan', 'Plan'], ['approve', 'Approve'], ...(on.server && s.mode !== 'auto' ? [] : [['auto', 'Autopilot']])], s.mode, (v) => set({ mode: v })),
        h('div', { class: 'line' }, 'Pause', toggle(s.paused, (v) => set({ paused: v }), 'Pause')),
        ...['reel', 'post', 'story'].map((k) => h('div', { class: 'line' }, h('span', { style: 'flex:1' }, `${{ reel: 'Reels', post: 'Posts', story: 'Stories' }[k]} a week`), num(k), time(k))),
        h('div', { class: 'line' }, 'Hinglish', toggle(s.hinglish, (v) => set({ hinglish: v }), 'Hinglish'))),
      brandCard(),
      h('div', { class: 'card' }, h('h2', {}, 'Styles'), h('div', { class: 'line' }, 'In the plan', toggle(s.designs.on, (v) => set({ designs: { ...s.designs, on: v } }), 'Styles in the plan')), seg([['own', 'Style’s colours'], ['brand', 'Winniee’s colours']], s.designs.tone, (v) => set({ designs: { ...s.designs, tone: v } })), h('div', { class: 'chips' }, STYLES.map((x) => { const on = !s.designs.skip.includes(x.id); return h('button', { class: on ? 'on' : '', 'aria-pressed': String(on), onclick: () => set({ designs: { ...s.designs, skip: on ? [...s.designs.skip, x.id] : s.designs.skip.filter((q) => q !== x.id) } }) }, x.name); }))),
      h('div', { class: 'card' }, h('h2', {}, 'Content'), ...Object.entries(PILLARS).map(([k, l]) => h('div', { class: 'line' }, l, toggle(s.styles[k], (v) => set({ styles: { ...s.styles, [k]: v } }), l)))),
      h('div', { class: 'card' }, h('h2', {}, 'Google Drive'),
        on.drive.connected ? h('div', { class: 'line' }, h('span', { class: 'dot on' }), h('div', { style: 'flex:1' }, on.drive.folder ? on.drive.folder : 'Connected', h('div', { class: 'soft' }, `${on.drive.kept} kept`))) : h('div', { class: 'line' }, h('span', { class: 'dot' }), h('div', { style: 'flex:1' }, 'Not connected', on.drive.keys ? null : h('code', {}, 'GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET'))),
        on.drive.connected ? [h('div', { class: 'line' }, 'Keep what’s made', toggle(s.drive, (v) => set({ drive: v }), 'Keep what’s made')), h('div', { class: 'row' }, btn('Keep everything', 'down', (e) => tryIt(async () => { toast('Keeping…'); const r = await post('drive-all'); toast(`${r.kept} kept`); await app.refresh(); }, e.currentTarget), 'go'), on.drive.link ? h('a', { class: 'btn', href: on.drive.link, target: '_blank', rel: 'noreferrer' }, 'Open') : null, on.drive.folder ? null : btn('Disconnect', 'x', () => confirm('Disconnect Google Drive? What’s there stays there.') && tryIt(async () => { await post('drive-off'); await app.refresh(); })))]
          : on.drive.keys ? btn('Connect', 'link', (e) => tryIt(async () => { const r = await post('drive-connect'); open(r.url, '_blank', 'noreferrer'); }, e.currentTarget), 'go') : h('span', { class: 'soft' }, 'Keys go in .env. How: README, Google Drive')),
      on.server ? h('div', { class: 'card' }, h('h2', {}, 'Instagram'),
        h('div', { class: 'line' }, h('span', { class: `dot ${on.server.error ? '' : 'on'}` }), h('div', { style: 'flex:1' }, on.server.error ?? (on.server.account ? `Posting to @${on.server.account}` : 'Connecting…'), on.server.paused ? h('div', { class: 'soft' }, 'Paused on the server') : on.server.to ? h('div', { class: 'soft' }, `Has approved posts up to ${dayMonth(on.server.to)}`) : null, on.server.reels.error ? h('div', { class: 'soft' }, `Finished reels: ${on.server.reels.error}`) : on.server.reels.waiting ? h('div', { class: 'soft' }, `${on.server.reels.waiting} finished ${on.server.reels.waiting === 1 ? 'reel waits' : 'reels wait'} for your yes on the phone page`) : null)),
        h('div', { class: 'row' }, btn('Send now', 'sync', (e) => tryIt(async () => { await post('hand-over'); toast('The server has it all'); await app.refresh(); }, e.currentTarget)), on.server.reels.page ? h('a', { class: 'btn', href: on.server.reels.page, target: '_blank', rel: 'noreferrer' }, 'Phone page') : null)) : null,
      h('div', { class: 'card con' }, h('h2', {}, 'Connections'),
        con('Winniee site', on.winniee, 'WINNIEE_DIR'), con('Pictures', on.draw, 'Playwright in the site’s node_modules'), con('Reels', on.video, 'pip install imageio-ffmpeg'), con('Music', on.music, 'SOUNDFONT'),
        ...(on.server ? [] : [con('Instagram', on.instagram, 'Run Instagram.cmd')]), con('Telegram', on.telegram, 'TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID'), h('span', { class: 'soft' }, 'Keys go in .env'))),
  ];
}

/* ------------------------------ app ------------------------------ */

const DRAW = { today, gallery, month: monthView, funnel: () => funnel(top), make: () => make(top), studio, pieces, designs: () => designs(top), ads: adsView, replies, setup };
/** The online copy only shows what is made; making stays on the laptop. */
const SHOWN = ['today', 'gallery', 'month', 'funnel', 'pieces', 'designs'];
const views = () => (app.state?.online ? VIEWS.filter(([k]) => SHOWN.includes(k)) : VIEWS);
app.draw = () => {
  document.getElementById('rail').replaceChildren(...views().flatMap(([k, l], i, all) => [i === all.length - 1 && !app.state?.online ? h('div', { class: 'sp' }) : null, h('button', { class: app.view === k ? 'on' : '', 'aria-current': app.view === k ? 'page' : null, onclick: () => app.go(k) }, icon(k), l)]).filter(Boolean));
  main.replaceChildren(...DRAW[app.view]().filter(Boolean));
};
app.go = (v) => {
  closePop();
  app.view = v;
  location.hash = v;
  app.draw();
  scrollTo(0, 0);
};
app.refresh = async () => {
  app.state = await call('GET', 'state');
  if (!document.getElementById('sheet').open && !['studio', 'replies', 'pieces', 'designs'].includes(app.view) && ![...document.querySelectorAll('main video')].some((v) => !v.paused) && !(app.view === 'ads' && document.activeElement?.closest?.('.ad')) && !document.activeElement?.matches?.('main input, main textarea')) {
    const y = scrollY;
    app.draw();
    scrollTo(0, y);
  }
};

main.append(h('p', { class: 'soft' }, '…'));
await start();
const first = location.hash.slice(1);
app.go(DRAW[first] && views().some(([k]) => k === first) ? first : 'today');
let soon;
new EventSource('/api/events').onmessage = (m) => {
  const e = JSON.parse(m.data);
  if (e.type === 'making') {
    const it = app.state.items.find((x) => x.id === e.id);
    if (it && it.making === null) { it.making = e.p; clearTimeout(soon); soon = setTimeout(app.refresh, 200); }
    const b = document.querySelector(`[data-making="${CSS.escape(e.id)}"] i`);
    if (b) b.style.width = `${Math.round(e.p * 100)}%`;
  } else if (e.type === 'phone') app.onPhone?.();
  else {
    clearTimeout(soon);
    soon = setTimeout(app.refresh, 250);
  }
};
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (DRAW[v] && v !== app.view && views().some(([k]) => k === v)) app.go(v); });
void photo;
