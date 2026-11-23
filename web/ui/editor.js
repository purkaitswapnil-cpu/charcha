// One post, open: its picture or reel, its words, and what to do with it.
import { inr, knownPrices, photo } from '/shared/data.js';
import { dayMonth, weekdayName } from '/shared/dates.js';
import { FORMATS, build, drawnText, format, picksUnder, problemsIn } from '/shared/formats.js';
import { check, stops } from '/shared/rules.js';
import { app, btn, call, copy, drawInto, h, icon, player, post, save, seg, spec, toast, tryIt } from './core.js';

const KIND = { post: 'Post', reel: 'Reel', story: 'Story' };
const sheet = () => document.getElementById('sheet');
let stopPlayer = null;

export const statusChip = (it) => (it.problems.some((p) => p.stop) ? h('span', { class: 'chip bad' }, 'Check') : it.status === 'posted' ? h('span', { class: 'chip dark' }, 'Posted') : it.status === 'approved' ? h('span', { class: 'chip ok' }, 'Approved') : it.status === 'skipped' ? h('span', { class: 'chip' }, 'Skipped') : null);
export const when = (it) => `${weekdayName(it.date)} ${dayMonth(it.date)}, ${it.time}`;
const problemsOf = (it) => {
  const s = spec(it);
  const ctx = { orders: app.state.settings.orders, website: app.state.settings.website || app.d.brand.website, prices: knownPrices(app.d) };
  return problemsIn(s, app.d, ctx);
};

/** A phone hand-off: a QR code for the same Wi-Fi, or Telegram when it's connected. */
export async function toPhone(ids, el) {
  await tryIt(async () => {
    if (app.state.on.telegram) {
      toast('Sending…');
      await post('phone', { ids, by: 'telegram' });
      return toast('Sent to Telegram');
    }
    toast('Getting it ready…');
    const r = await post('phone', { ids });
    const d = sheet();
    const note = h('span', { class: 'soft' }, 'Open for 10 minutes');
    d.style.width = 'min(440px, 94vw)';
    d.style.height = 'auto';
    d.replaceChildren(h('div', { class: 'qr' }, h('h2', {}, 'Scan on the same Wi-Fi'), r.qr ? h('div', { class: 'code', html: r.qr }) : null, h('a', { href: r.url, target: '_blank' }, r.url), note, btn('Close', 'x', () => d.close())));
    clearTimeout(app.phoneTimer);
    app.onPhone = () => { clearTimeout(app.phoneTimer); note.textContent = 'Opened'; };
    app.phoneTimer = setTimeout(() => { note.textContent = 'Not opening? Windows may be blocking it. Use Save file, or connect Telegram.'; }, 25000);
    if (!d.open) d.showModal();
    d.onclose = () => { post('phone-close'); d.onclose = null; app.refresh(); };
  }, el);
}

/** Picks one piece or several. */
function piecePicker(value, many, max, onpick) {
  const chosen = many ? [...value] : [value];
  const one = app.d.piece(chosen[0]);
  const grid = h('div', { class: 'pick' });
  const summary = h('summary');
  const paint = () => {
    summary.replaceChildren(...chosen.map((s) => h('img', { src: photo.thumb(s), alt: app.d.piece(s)?.name ?? '' })), h('span', {}, many ? '' : app.d.piece(chosen[0])?.name ?? ''));
    grid.replaceChildren(...app.d.live.map((p) => {
      const n = chosen.indexOf(p.slug);
      return h('button', { class: n >= 0 ? 'on' : '', title: `${p.name}, ${inr(p.price)}`, 'aria-label': p.name, onclick: () => {
        if (!many) { chosen[0] = p.slug; dt.open = false; }
        else if (n >= 0) { if (chosen.length > 1) chosen.splice(n, 1); }
        else { if (chosen.length >= max) chosen.shift(); chosen.push(p.slug); }
        paint();
        onpick(many ? [...chosen] : chosen[0]);
      } }, h('img', { src: photo.thumb(p.slug), alt: '', loading: 'lazy' }), many && n >= 0 ? h('b', {}, n + 1) : null);
    }));
  };
  const dt = h('details', { class: 'pk' }, summary, grid);
  if (one || many) paint();
  return dt;
}

const select = (options, value, onpick) => h('select', { onchange: (e) => onpick(e.target.value) }, options.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
const field = (label, el) => h('label', { class: 'f' }, label, el);

/** The controls a format asks for. */
function fieldsFor(it, change) {
  const d = app.d, f = format(it.format);
  const set = (k, v) => change({ params: { ...it.params, [k]: v } });
  return f.fields.map((x) => {
    const v = it.params[x.key];
    if (x.type === 'piece') return field(x.key === 'a' ? 'A' : x.key === 'b' ? 'B' : 'Piece', piecePicker(v, false, 1, (n) => {
      const p = { ...it.params, [x.key]: n };
      if ('hook' in p) p.hook = undefined;
      change({ params: p }, true);
    }));
    if (x.type === 'pieces') return field('Pieces', piecePicker(v, true, x.max, (n) => set(x.key, n)));
    if (x.type === 'recipient' || x.type === 'occasion' || x.type === 'budget') {
      const list = { recipient: d.gifting.recipients, occasion: d.gifting.occasions, budget: d.gifting.budgets }[x.type];
      return field({ recipient: 'For', occasion: 'Occasion', budget: 'Budget' }[x.type], select(list.map((o) => [o.id, o.label]), v, (n) => {
        const p = { ...it.params, [x.key]: n };
        if ('recipient' in p) p.slugs = picksUnder(d, p.recipient, p.occasion, p.budget).slice(0, 3);
        else if (x.type === 'budget') { const max = d.gifting.budgets.find((b) => b.id === n)?.max ?? Infinity; p.slugs = d.live.filter((q) => q.price < max).sort((a, b) => b.price - a.price).filter((q, i, a) => a.findIndex((z) => z.category === q.category) === i).slice(0, 4).map((q) => q.slug); }
        change({ params: p }, true);
      }));
    }
    if (x.type === 'look') return field('Look', select(d.looks.map((l) => [l.slug, l.name]), v, (n) => set('look', n)));
    if (x.type === 'note') return field('Note', select(d.gifting.notes.map((n, i) => [String(i), `${n.occasion}: ${n.lines[0]}`]), String(v), (n) => { change({ params: { ...it.params, note: Number(n) }, texts: {} }, true); }));
    if (x.type === 'day') return field('Date', select(d.days.filter((y) => y.date >= it.date).slice(0, 8).map((y) => [y.date, `${y.name}, ${dayMonth(y.date)}`]), v, (n) => set('day', n)));
    if (x.type === 'hook') {
      const ctx = { orders: app.state.settings.orders, website: app.state.settings.website, prices: null };
      const pool = d.hooks.filter((k) => k.screen && k.fits === 'any' && (k.product === it.params.slug || k.product === null) && k.template !== 'price-guess' && (app.state.settings.hinglish || k.lang === 'en') && !stops(check(k.text, 'caption', ctx)).length);
      const at = pool.findIndex((k) => k.id === v);
      const go = (n) => change({ params: { ...it.params, hook: pool[(at + n + pool.length) % pool.length]?.id }, texts: {} }, true);
      return field(`Hook · ${pool.length}`, h('div', { class: 'row', style: 'flex-wrap:nowrap' }, btn('', 'left', () => go(-1), '', { name: 'Previous hook' }), h('span', { style: 'flex:1' }, pool[at]?.text ?? spec(it).texts.title), btn('', 'right', () => go(1), '', { name: 'Next hook' })));
    }
    return null;
  });
}
const TEXT = { title: 'Title', sub: 'Line', line: 'Line', note: 'Card', note2: 'Card 2', one: 'He', two: 'Us', three: 'He', four: 'Us', five: 'He', six: 'Us' };

export function openEditor(id) {
  let it = structuredClone(app.state.items.find((x) => x.id === id));
  if (!it) return;
  const d = sheet();
  d.removeAttribute('style');
  let at = 0, timer = null, dirty = {}, mute = true;
  const stage = h('div', { class: 'stage' });
  const under = h('div', { class: 'row' });
  const body = h('div', { class: 'body' });
  const foot = h('div', { class: 'foot' });
  d.replaceChildren(h('div', { class: 'ed' }, h('div', { class: 'l' }, stage, under), h('div', { class: 'r' }, body, foot)));

  const send = async () => {
    clearTimeout(timer);
    timer = null;
    if (!Object.keys(dirty).length) return;
    const patch = dirty;
    dirty = {};
    const saved = await tryIt(() => post('item', { id, patch }));
    if (saved) it = { ...saved, ...dirty };
  };
  /** Changes the post: drawn at once, saved a moment later. redraw: the fields themselves change too. */
  const change = (patch, redraw) => {
    it = { ...it, ...patch, ready: false };
    Object.assign(dirty, patch);
    clearTimeout(timer);
    timer = setTimeout(send, 500);
    paintStage();
    paintProblems();
    if (redraw) paintBody();
    paintFoot();
  };

  const paintStage = async () => {
    stopPlayer?.();
    stopPlayer = null;
    const s = spec(it);
    under.replaceChildren();
    if (it.kind === 'reel') {
      if (it.ready && it.made) {
        const v = h('video', { src: `/out/${it.id.replace(/[^a-z0-9-]/gi, '_')}/reel.mp4?${it.made.stamp}`, poster: `/out/${it.id.replace(/[^a-z0-9-]/gi, '_')}/cover.jpg?${it.made.stamp}`, loop: true, autoplay: true, playsInline: true, muted: mute, controls: true });
        v.addEventListener('volumechange', () => (mute = v.muted));
        stage.replaceChildren(v);
        under.append(h('span', { class: 'soft' }, `${it.made.seconds} s${it.made.music ? ` · ${it.made.music.replace(/-/g, ' ')}` : ''}`));
      } else {
        const p = player(s, 104);
        stopPlayer = p.stop;
        stage.replaceChildren(p.el);
        const b = btn('', 'pause', () => { const on = p.toggle(); b.replaceChildren(icon(on ? 'pause' : 'play')); }, '', { name: 'Play or pause' });
        under.append(b, h('span', { class: 'soft' }, `${p.total.toFixed(0)} s`));
      }
      return;
    }
    at = Math.min(at, s.scenes.length - 1);
    const c = h('canvas');
    await drawInto(c, s, at, 720);
    stage.replaceChildren(c);
    if (s.scenes.length > 1) {
      const go = (n) => { at = (at + n + s.scenes.length) % s.scenes.length; paintStage(); };
      under.append(btn('', 'left', () => go(-1), '', { name: 'Previous' }), h('div', { class: 'dots' }, s.scenes.map((_, i) => h('i', { class: i === at ? 'on' : '', onclick: () => { at = i; paintStage(); } }))), btn('', 'right', () => go(1), '', { name: 'Next' }));
    }
  };

  const probs = h('div', { class: 'probs' });
  const paintProblems = () => {
    const list = problemsOf(it);
    it.problems = list;
    const s = spec(it);
    probs.replaceChildren(...list.map((p) => h('div', { class: p.stop ? '' : 'w' }, p.say)), ...(it.error ? [h('div', {}, it.error)] : []), ...(s.ai ? [h('div', { class: 'w' }, 'AI label: on')] : []), ...(s.sticker ? [h('div', { class: 'w' }, `Add a ${s.sticker.type.toLowerCase()} sticker: ${s.sticker.text}`)] : []));
  };

  const paintBody = () => {
    const s = spec(it);
    const f = format(it.format);
    const kinds = f.kinds;
    // Only words this kind of post really shows.
    const shown = `${drawnText(s)}\n${s.caption}`;
    const words = Object.entries(s.texts).filter(([k, v]) => TEXT[k] && typeof v === 'string' && (it.texts[k] !== undefined || (v && shown.includes(v))));
    const cap = it.kind === 'story' ? null : h('textarea', { rows: 8, value: s.caption, oninput: (e) => change({ caption: e.target.value }) });
    body.replaceChildren(...[
      h('div', { class: 'row' }, h('h2', { style: 'margin-right:auto' }, f.name), statusChip(it), btn('', 'x', () => d.close(), '', { name: 'Close' })),
      probs,
      kinds.length > 1 ? seg(kinds.map((k) => [k, KIND[k]]), it.kind, (k) => { at = 0; change({ kind: k }, true); }) : null,
      ...fieldsFor(it, change),
      ...words.map(([k, v]) => field(TEXT[k], h('input', { type: 'text', value: v, oninput: (e) => change({ texts: { ...it.texts, [k]: e.target.value } }) }))),
      words.length ? h('div', { class: 'row' }, btn('New words', 'shuffle', () => change({ v: (it.v ?? 0) + 1, texts: {}, caption: null }, true))) : null,
      s.scenes.some((x) => x.scene === 'photo' && x.photo === 'detail') ? shotField() : null,
      it.kind === 'reel' ? field('Music', select([['', 'Best match'], ['none', 'None'], ...Object.entries(app.d.music).map(([k]) => [k, k.replace(/-/g, ' ')])], it.music === 'none' ? 'none' : it.music?.style ?? '', (v) => change({ music: v === 'none' ? 'none' : v ? { style: v, seed: Math.floor(Math.random() * 99999) } : null }))) : null,
      cap ? field('Caption', cap) : null,
      h('div', { class: 'two' }, field('Date', h('input', { type: 'date', value: it.date, onchange: (e) => e.target.value && change({ date: e.target.value }) })), field('Time', h('input', { type: 'time', value: it.time, onchange: (e) => e.target.value && change({ time: e.target.value }) }))),
      h('div', { class: 'row' },
        it.kind === 'story' ? null : btn('Caption', 'copy', () => copy(spec(it).caption)),
        btn('Save file', 'down', async (e) => { await send(); await tryIt(async () => { toast('Making it…'); save(await post('zip', { ids: [id] })); }, e.currentTarget); }),
        btn('', 'trash', async () => { if (!confirm('Delete this post?')) return; dirty = {}; await post('delete', { id }); d.close(); }, 'warn', { name: 'Delete' })),
    ].filter(Boolean));
  };
  const shotField = () => {
    const wrap = h('div', { class: 'pick' });
    call('GET', 'shots').then((list) => {
      const own = list.filter((n) => n.startsWith(`${it.params.slug}-`));
      if (!own.length) return wrap.parentElement?.remove();
      wrap.replaceChildren(...[null, ...own].map((n) => h('button', { class: (it.params.src ?? null) === (n && `/shots/${n}`) ? 'on' : '', 'aria-label': n ?? 'Studio', onclick: () => change({ params: { ...it.params, src: n ? `/shots/${n}` : undefined } }, true) }, h('img', { src: n ? `/shots/${n}` : photo.detail(it.params.slug), alt: '' }))));
    });
    return field('Photo', wrap);
  };

  const paintFoot = () => {
    const bad = it.problems.some((p) => p.stop);
    const on = app.state.on;
    const setStatus = async (status) => { await send(); change({ status }); await send(); paintFoot(); app.refresh(); };
    const make = btn('Make', 'spark', async (e) => {
      const el = e.currentTarget;
      await send();
      const r = await tryIt(async () => { el.replaceChildren(icon('spark'), 'Making…'); return post('make', { id }); }, el);
      if (r) { it = r; paintStage(); paintProblems(); }
      paintFoot();
    });
    foot.replaceChildren(...[
      it.status === 'posted'
        ? btn('Not posted', null, () => setStatus('approved'))
        : it.status === 'approved'
          ? btn('Approved', 'check', () => setStatus('idea'), 'go')
          : btn('Approve', 'check', () => setStatus('approved'), 'go', { disabled: bad }),
      it.kind === 'reel' && !it.ready ? make : null,
      btn('Phone', 'phone', async (e) => { const el = e.currentTarget; await send(); toPhone([id], el); }, '', { disabled: bad }),
      on.publish && it.status !== 'posted' ? btn('Post now', 'send', async (e) => { const el = e.currentTarget; await send(); if (confirm('Post this to Instagram now?')) { const r = await tryIt(() => post('publish', { id }), el); if (r) { it = r; toast('Posted'); paintFoot(); paintBody(); } } }, '', { disabled: bad || it.dummy, title: it.dummy ? 'Placeholder pieces can’t be posted' : null }) : null,
      it.status !== 'posted' ? btn('Posted', null, () => setStatus('posted'), '', { title: 'I posted it myself' }) : null,
    ].filter(Boolean));
  };

  paintProblems();
  paintBody();
  paintFoot();
  paintStage();
  d.onclose = async () => {
    stopPlayer?.();
    stopPlayer = null;
    await send();
    d.replaceChildren();
    d.onclose = null;
    app.refresh();
  };
  if (!d.open) d.showModal();
}
export { FORMATS, KIND, build };
