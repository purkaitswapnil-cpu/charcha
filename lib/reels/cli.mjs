#!/usr/bin/env node
// Product reels from the command line.
//
//   node lib/reels/cli.mjs cut [id … | --all]           cut products out (once each; about 12 s each)
//   node lib/reels/cli.mjs photos                       make the phone photos in data/reels/photos ready for 3D
//   node lib/reels/cli.mjs music                        find the beat of your own tracks in data/reels/music
//   node lib/reels/cli.mjs make [options]               make reels (see below)
//   node lib/reels/cli.mjs batch [options]              make many: every photo × styles × seeds
//   node lib/reels/cli.mjs remake <recipe.json …>       make a reel again from its (edited) recipe
//   node lib/reels/cli.mjs list                         styles, takes, templates, grounds, looks, changes, songs
//   node lib/reels/cli.mjs gallery                      out/reels/index.html: every reel made, to watch and compare
//   node lib/reels/cli.mjs study                        study the reels in your screen recordings (data/reels/study/inbox)
//   node lib/reels/cli.mjs clips [slug]                 check the Flow clips in data/reels/flow/clips/<slug>/ (a sheet beside each)
//   node lib/reels/cli.mjs cutclips <slug> [options]    cut the checked clips into a reel on the beat
//
// cutclips options:
//   --song santoor-sunrise   --seed 1   --beats 3 (beats a shot)   --seconds 15 (at most)   --hook "A line at the top"
//   --use a.mp4,b.mp4 (these clips, in this order)   --all (flagged clips too)
//   --shots a.mp4@0.2:4,b.mp4@0.1:8 (exactly these shots: clip@from-second:beats, in this order)
//
//   node lib/reels/cli.mjs settings | formats             the places and the ways a reel can be told
//   node lib/reels/cli.mjs job new --product <id> --setting beach --format world   plan a reel (docs/reel-pipeline.md)
//   node lib/reels/cli.mjs job show|tasks|ingest|review|sheet|preview|go|cut <job> …   take it through its steps
//   node lib/reels/cli.mjs remix <slug> [--count 4]       different reels from the same clips: templates × music × hooks
//   node lib/reels/cli.mjs editclips <recipe.json …>    edit clips from a recipe: on a real track's beats, words on
//                                                       screen, Earshot's sounds on the cuts (see clips.mjs edit())
//
// make / batch options:
//   --photo name|all      shoot on these phone photos (data/reels/photos); without it, studio reels
//   --products a,b,…      product ids (data/new/index.json); --random 3 picks three; --category earrings
//   --style hype|…        motion style (photo reels); --template hero|… (studio reels)
//   --seed 7  --count 5   which variations, and how many
//   --seconds 12          about how long
//   --music composer|none|library|<song>    --look film    --words "Your own line"    --font abril
//   --set path=value      change anything in the recipe, e.g. --set grade.grain=0.06 --set shots.0.beats=3
//   --stills              pictures only (out/reels/…/stills), no video: quick to check
import fs from 'node:fs';
import path from 'node:path';
import { catalog, cut, cutOf, done as cutsDone } from './products.mjs';
import { photos as photoList, prepare, info as sceneInfo, close as scenesDone } from './scene3d.mjs';
import { analyse, library, STYLES as SONGS } from './music.mjs';
import { REELS, close, render, stills } from './render.mjs';
import { direct, STYLES, STYLE_IDS, TAKES, TEMPLATES } from '../../web/reels/director.js';
import { KINDS } from '../../web/reels/grounds.js';
import { LOOKS, PALETTES } from '../../web/reels/library.js';
import { TRANS } from '../../web/reels/engine.js';
import { rng } from '../../web/reels/motion.js';

const args = process.argv.slice(2), cmd = args.shift();
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const flag = (k) => args.includes(`--${k}`);
const many = (k) => { const out = []; args.forEach((a, i) => { if (a === `--${k}`) out.push(args[i + 1]); }); return out; };
const say = (...x) => console.log(...x);
const counts = (o) => Object.entries(o).map(([st, n]) => `${n} ${st}`).join(', ') || 'none';
const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;

/** Products for the director: catalogue facts plus their cut-out. Cuts any that aren't yet. */
async function productsFor(ids) {
  const all = new Map(catalog().map((p) => [p.id, p])), out = [];
  for (const id of ids) {
    const p = all.get(id);
    if (!p) throw new Error(`No product ${id}`);
    let c = cutOf(p);
    if (!c) { say(`  cutting out ${id}…`); c = await cut(p); }
    if (c.why) throw new Error(`${id} couldn’t be cut out (${c.why})`);
    out.push({ ...p, cut: c });
  }
  return out;
}

function pickProducts(r) {
  if (opt('products')) return opt('products').split(',');
  const n = +(opt('random') ?? 2), cat = opt('category'), cutOnly = !flag('any');
  let pool = catalog().filter((p) => !cat || p.category === cat);
  if (cutOnly) { const ready = pool.filter((p) => cutOf(p) && !cutOf(p).why); if (ready.length >= n) pool = ready; }
  return r.shuffle(pool).slice(0, n).map((p) => p.id);
}

function options() {
  const set = Object.fromEntries(many('set').map((s) => { const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; }));
  const m = opt('music');
  return {
    style: opt('style'), template: opt('template'), family: opt('family'), look: opt('look'), words: opt('words'), font: opt('font'), palette: opt('palette'), ground: opt('ground'),
    seconds: opt('seconds') ? +opt('seconds') : undefined, subject: opt('subject'),
    music: m && !['composer', 'none', 'library'].includes(m) ? 'composer' : m, song: m && SONGS[m] ? m : undefined, tracks: library(), set,
  };
}

async function makeOne(products, o, seed) {
  const recipe = direct(products, { ...o, seed });
  if (flag('stills')) {
    const dir = path.join(REELS, recipe.products[0], 'stills'), total = recipe.shots.reduce((s, x) => s + (x.beats ?? 4), 0) * (60 / recipe.bpm);
    fs.mkdirSync(dir, { recursive: true });
    const times = Array.from({ length: 8 }, (_, i) => +((total * (i + 0.5)) / 8).toFixed(2));
    const pics = await stills(recipe, times);
    pics.forEach((b, i) => fs.writeFileSync(path.join(dir, `${recipe.id}-${i}.jpg`), b));
    say(`  ${recipe.id}: ${pics.length} stills in ${path.relative(process.cwd(), dir)}`);
    return recipe;
  }
  const t0 = Date.now(), r = await render(recipe);
  say(`  ${path.relative(process.cwd(), r.file)}  ${r.seconds} s of reel in ${secs(Date.now() - t0)}${r.music ? '' : ' (no music)'}`);
  return recipe;
}

async function make(batch = false) {
  const o = options(), seed0 = +(opt('seed') ?? 1), count = +(opt('count') ?? (batch ? 3 : 1));
  const want = opt('photo');
  const scenes = !want ? [null] : want === 'all' ? photoList().map((p) => p.name) : want.split(',');
  for (const name of scenes) {
    let photo = null;
    if (name) {
      photo = sceneInfo(name);
      if (!photo) {
        const p = photoList().find((x) => x.name === name);
        if (!p) throw new Error(`No photo called ${name} in data/reels/photos`);
        say(`Making ${name} ready for 3D…`);
        photo = await prepare(p.file);
      }
    }
    const styles = batch && !o.style && photo ? STYLE_IDS : [o.style];
    for (const style of styles) for (let k = 0; k < count; k++) {
      const seed = seed0 + k, r = rng(`${seed}:${name}:${style}:products`);
      const products = await productsFor(pickProducts(r));
      say(`${name ? `${name} · ` : ''}${style ?? o.template ?? 'studio'} · seed ${seed} · ${products.map((p) => p.id).join(', ')}`);
      await makeOne(products, { ...o, style, photo }, seed);
    }
  }
  await gallery();
}

async function gallery() {
  if (!fs.existsSync(REELS)) return;
  const reels = [];
  for (const d of fs.readdirSync(REELS)) {
    const dir = path.join(REELS, d);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.mp4'))) {
      let r = {};
      try { r = JSON.parse(fs.readFileSync(path.join(dir, f.replace(/\.mp4$/, '.json')), 'utf8')); } catch { /* none */ }
      reels.push({ src: `${d}/${f}`, poster: `${d}/${f.replace(/\.mp4$/, '.jpg')}`, json: `${d}/${f.replace(/\.mp4$/, '.json')}`, id: r.id ?? f, style: r.style ?? r.template ?? '', photo: r.photo ?? '', products: r.products ?? [], at: fs.statSync(path.join(dir, f)).mtimeMs });
    }
  }
  reels.sort((a, b) => b.at - a.at);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const html = `<!doctype html><meta charset="utf-8"><title>Product reels</title>
<style>body{margin:0;font:14px system-ui;background:#111;color:#eee}header{padding:16px 20px}h1{margin:0;font-size:20px}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px;padding:0 20px 30px}
figure{margin:0;background:#1c1c1c;border-radius:10px;overflow:hidden}video{width:100%;aspect-ratio:9/16;display:block;background:#000}
figcaption{padding:8px 10px;font-size:12px;line-height:1.4}figcaption b{display:block;font-size:13px}a{color:#9cf}</style>
<header><h1>Product reels · ${reels.length}</h1><p>Point at one to play it. Each has its recipe (.json): change anything in it and run <code>node lib/reels/cli.mjs remake &lt;file&gt;</code>.</p></header>
<main>${reels.map((x) => `<figure><video src="${esc(x.src)}" poster="${esc(x.poster)}" preload="none" muted loop playsinline onmouseenter="this.muted=false;this.play()" onmouseleave="this.pause()" controls></video>
<figcaption><b>${esc(x.style)}${x.photo ? ` · ${esc(x.photo)}` : ''}</b>${esc(x.products.join(', '))}<br><a href="${esc(x.json)}">recipe</a></figcaption></figure>`).join('\n')}</main>`;
  fs.writeFileSync(path.join(REELS, 'index.html'), html);
  say(`Gallery: ${path.relative(process.cwd(), path.join(REELS, 'index.html'))} (${reels.length} reels)`);
}

async function main() {
  switch (cmd) {
    case 'cut': {
      const ids = flag('all') ? catalog().map((p) => p.id) : args.filter((a) => !a.startsWith('--'));
      const all = new Map(catalog().map((p) => [p.id, p]));
      let n = 0, t0 = Date.now();
      for (const id of ids) {
        const p = all.get(id);
        if (!p) { say(`no product ${id}`); continue; }
        if (cutOf(p)) continue;
        const c = await cut(p);
        n++;
        const each = (Date.now() - t0) / n;
        say(`${id}: ${c.why ? `couldn’t (${c.why})` : `${c.w}×${c.h}`}  · ${n} done, about ${Math.round((each * (ids.length - n)) / 60000)} min left`);
      }
      cutsDone();
      say(`Cut-outs: ${catalog().filter((p) => cutOf(p) && !cutOf(p).why).length} of ${catalog().length} ready`);
      break;
    }
    case 'photos': {
      for (const p of photoList()) {
        if (p.ready && !flag('again')) { say(`${p.name}: ready`); continue; }
        const i = await prepare(p.file, { force: true });
        say(`${p.name}: ready in ${secs(i.ms)} · spots: ${i.spots.map((s) => s.name).join(', ')}${i.subject ? '' : ' · no clear subject: products go in the middle'}`);
      }
      await scenesDone();
      break;
    }
    case 'music': {
      const t = await analyse((x) => say(`${x.name}: ${x.bpm} bpm`));
      say(`${t.length} tracks ready`);
      break;
    }
    case 'make': await make(false); break;
    case 'batch': await make(true); break;
    case 'remake': {
      for (const f of args.filter((a) => a.endsWith('.json'))) {
        const recipe = JSON.parse(fs.readFileSync(f, 'utf8')), t0 = Date.now();
        const r = await render(recipe, { file: f.replace(/\.json$/, '.mp4') });
        say(`${path.relative(process.cwd(), r.file)} in ${secs(Date.now() - t0)}`);
      }
      await gallery();
      break;
    }
    case 'list': {
      say(`Motion styles (photo reels): ${STYLE_IDS.map((s) => `${s} (${STYLES[s].name})`).join('; ')}`);
      say(`Camera takes: ${Object.keys(TAKES).join(', ')}`);
      say(`Studio templates: ${Object.keys(TEMPLATES).join(', ')}`);
      say(`Changes between shots (${Object.keys(TRANS).length}): ${Object.keys(TRANS).join(', ')}`);
      say(`Grounds (${KINDS.length}): ${KINDS.join(', ')}`);
      say(`Palettes (${PALETTES.length}): ${PALETTES.map((p) => p.id).join(', ')}`);
      say(`Looks: ${Object.keys(LOOKS).join(', ')}`);
      say(`Songs (composer): ${Object.keys(SONGS).join(', ')}`);
      say(`Your tracks: ${library().map((t) => `${t.name}${t.bpm ? ` ${t.bpm} bpm` : ' (run music)'}`).join(', ') || 'none in data/reels/music'}`);
      say(`Photos: ${photoList().map((p) => `${p.name}${p.ready ? '' : ' (run photos)'}`).join(', ') || 'none in data/reels/photos'}`);
      break;
    }
    case 'gallery': await gallery(); break;
    case 'study': {
      const { study, summary, INBOX, STUDY } = await import('./study.mjs');
      let n = 0;
      const all = await study({ again: flag('again'), onReel: (r) => { n++; if (n % 25 === 0) say(`  ${n} reels so far…`); } });
      if (!all.length) { say(`No recordings yet. Put screen recordings of reels in ${path.relative(process.cwd(), INBOX)}`); break; }
      say(`${n} new reels; ${all.length} studied in all`);
      say(JSON.stringify(summary(all), null, 1));
      say(`Frame sheets: ${path.relative(process.cwd(), path.join(STUDY, 'sheets'))}`);
      break;
    }
    case 'clips': {
      const { list, check, CLIPS } = await import('./clips.mjs');
      const want = args.find((a) => !a.startsWith('--'));
      const all = list(want);
      if (!all.length) { say(`No clips yet. Put the clips you download from Flow in ${path.relative(process.cwd(), CLIPS)}${path.sep}<product slug>${path.sep}`); break; }
      for (const c of all) {
        const r = await check(c);
        say(`${c.slug}/${c.name}: ${r.size.join('×')}, ${r.seconds} s · first frame: ${r.source ? `${r.source.photo} photo, ${r.source.kept} (gap ${r.source.gap})` : 'no photo matched'} · ${r.ok ? 'nothing flagged' : `${r.flags.length} to look at`}`);
        for (const f of r.flags) say(`    ${f}`);
        say(`    sheet: ${path.relative(process.cwd(), r.sheet)}`);
      }
      break;
    }
    case 'cutclips': {
      const { list, check, plan, cut, designOf } = await import('./clips.mjs');
      const slug = args.find((a) => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--'));
      if (!slug) throw new Error('Which product? node lib/reels/cli.mjs cutclips <slug>');
      const song = opt('song', 'santoor-sunrise'), bpm = SONGS[song]?.bpm;
      if (!bpm) throw new Error(`No song ${song}; songs: ${Object.keys(SONGS).join(', ')}`);
      let clips = list(slug);
      if (opt('use')) { const names = opt('use').split(','); clips = names.map((n) => clips.find((c) => c.name === n) ?? (() => { throw new Error(`No clip ${n} for ${slug}`); })()); }
      const checked = [];
      for (const c of clips) {
        let r = null;
        try { r = JSON.parse(fs.readFileSync(`${c.file}.check.json`, 'utf8')); } catch { /* not yet */ }
        if (!r || r.at < new Date(fs.statSync(c.file).mtimeMs).toISOString()) r = await check(c);
        if (r.ok || flag('all') || opt('use')) checked.push({ ...c, seconds: r.seconds });
        else if (!opt('shots')) say(`  leaving out ${c.name}: ${r.flags[0]}`);
      }
      if (!checked.length) throw new Error(`No clips to use for ${slug} (run clips to see why, or --all)`);
      // --shots a.mp4@0.2:4,b.mp4@0.1:8 → each clip from that second for that many beats, in this order.
      const shots = opt('shots')
        ? opt('shots').split(',').map((s) => {
          const m = s.match(/^(.+?)@([\d.]+):(\d+)$/), c = m && clips.find((x) => x.name === m[1]);
          if (!c) throw new Error(`--shots wants clip.mp4@from:beats; ${s} isn't one of ${clips.map((x) => x.name).join(', ')}`);
          return { file: c.file, from: +m[2], beats: +m[3] };
        })
        : plan(checked, { bpm, beats: +(opt('beats') ?? 3), seconds: +(opt('seconds') ?? 15) });
      const design = designOf(slug), hook = opt('hook') ?? design?.facts?.lines?.find((l) => l[0] === 'visual')?.[2] ?? '';
      const r = await cut({ slug, shots, song, seed: +(opt('seed') ?? 1), hook });
      say(`${path.relative(process.cwd(), r.file)}: ${r.seconds} s, ${r.cuts} shots on ${song} (${r.bpm} bpm)${r.music ? '' : ', no music'}${r.hook ? `, "${hook}" at the top` : ''}`);
      if (design?.ref?.note) say(`  note: ${design.ref.note}`);
      break;
    }
    case 'settings': {
      const { settingsList } = await import('./jobs.mjs');
      for (const s of settingsList()) say(`${s.id.padEnd(10)} ${s.name.padEnd(18)} ${s.place}`);
      break;
    }
    case 'formats': {
      const { formatsList } = await import('./jobs.mjs');
      for (const f of formatsList()) say(`${f.id.padEnd(9)} ${f.name.padEnd(22)} ${f.settings === 'many' ? 'many places' : 'one place  '}  ${f.about}`);
      break;
    }
    case 'job': {
      const J = await import('./jobs.mjs');
      const sub = args.shift(), id = args.find((a) => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--'));
      const show = (job) => {
        const s = J.summary(job);
        say(`${job.id}\n  ${job.product.id} (${job.product.kind}) · ${job.format} · ${job.settings.join(', ')} · ${job.shots.length} shots · credits ${job.credits.spent}/${job.credits.planned}${job.go ? ' · clips approved' : ''}`);
        say(`  hooks: ${job.words.hooks.map((h) => `"${h}"`).join(' | ')} · cta: ${job.words.cta}`);
        for (const x of job.shots) say(`  ${x.id} ${x.kind.padEnd(7)} ${x.setting.padEnd(9)} ${x.role.padEnd(7)} photo ${x.photo.state.padEnd(6)} clip ${x.clip.state}`);
        say(`  photos ${counts(s.photos)} · clips ${counts(s.clips)}${job.preview ? ` · preview ${job.preview.file}` : ''}`);
        const t = J.tasks(job);
        if (t.length) say(`  next: ${t.slice(0, 3).map((x) => `${x.type}${x.shot ? ` ${x.shot}` : ''}`).join(', ')}${t.length > 3 ? ` (+${t.length - 3})` : ''}`);
      };
      if (sub === 'new') {
        const job = J.create({ productId: opt('product'), settings: (opt('setting') ?? opt('settings') ?? 'beach').split(','), format: opt('format') ?? 'world', model: opt('model') ?? 'veo-3.1-lite' });
        show(job);
      } else if (sub === 'list') {
        for (const s of J.list()) say(`${s.id}  ${s.format}  ${s.shots} shots  photos ${counts(s.photos)}  clips ${counts(s.clips)}`);
      } else if (sub === 'show') show(J.load(id));
      else if (sub === 'tasks') say(JSON.stringify(J.tasks(J.load(id)), null, 1));
      else if (sub === 'asset') { const job = J.load(id); job.flow.asset = opt('name'); J.save(job); say(`Flow asset: ${job.flow.asset}`); }
      else if (sub === 'record') { const job = J.record(J.load(id), opt('shot'), opt('what'), JSON.parse(opt('data') ?? '{}')); show(job); }
      else if (sub === 'ingest') { const job = await J.ingest(J.load(id), opt('shot'), opt('what'), opt('file')); const x = job.shots.find((s) => s.id === opt('shot')); say(`${x.id} ${opt('what')}: ${x[opt('what')].state}${x[opt('what')].screen ? ` (screen: ${x[opt('what')].screen.verdict}, ${x[opt('what')].screen.why})` : ''}`); }
      else if (sub === 'review') { const job = J.review(J.load(id), opt('shot'), opt('what') ?? 'photo', !flag('redo'), { note: opt('note'), prompt: opt('prompt') }); show(job); }
      else if (sub === 'sheet') say(path.relative(process.cwd(), await J.sheet(J.load(id))));
      else if (sub === 'preview') { const r = await J.preview(J.load(id)); say(`${path.relative(process.cwd(), r.file)}: ${r.seconds} s preview, 0 credits`); }
      else if (sub === 'go') { const job = J.load(id); job.go = true; J.save(job); say(`Clips approved for ${job.id}: about ${job.credits.planned} credits`); }
      else if (sub === 'cut') { for (const r of await J.cut(J.load(id), { stand: flag('stand'), mute: flag('mute') })) say(`${r.file}: ${r.seconds} s · "${r.hook}"`); }
      else say('job new --product <id> --setting beach[,diwali,…] --format world|anywhere|tryon|gift|detail | list | show <id> | tasks <id> | asset <id> --name <flow name> | record <id> --shot s01 --what photo --data {...} | ingest <id> --shot s01 --what photo --file <path> | review <id> --shot s01 --what photo [--redo --note …] | sheet <id> | preview <id> | go <id> | cut <id> [--stand] [--mute]');
      break;
    }
    case 'remix': {
      const { remix } = await import('./remix.mjs');
      const { edit } = await import('./clips.mjs');
      const slug = args.find((a) => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--'));
      if (!slug) throw new Error('Which product? node lib/reels/cli.mjs remix <slug> [--count 4]');
      for (const { recipe } of remix(slug, { count: +(opt('count') ?? 4), seed: +(opt('seed') ?? 1) })) {
        const t0 = Date.now(), r = await edit(recipe);
        say(`${path.relative(process.cwd(), r.file)}: ${recipe.template}, ${r.seconds} s, ${r.cuts} shots, ${r.bpm} bpm, in ${secs(Date.now() - t0)} · "${recipe.texts[0].text}"`);
      }
      break;
    }
    case 'editclips': {
      const { edit } = await import('./clips.mjs');
      for (const f of args.filter((a) => a.endsWith('.json'))) {
        const recipe = JSON.parse(fs.readFileSync(f, 'utf8')), t0 = Date.now();
        const r = await edit(recipe);
        say(`${path.relative(process.cwd(), r.file)}: ${r.seconds} s, ${r.cuts} shots on ${r.bpm} bpm, ${r.sounds} sounds, in ${secs(Date.now() - t0)}${r.credit ? ` · caption credit: ${r.credit}` : ''}`);
      }
      break;
    }
    default:
      say(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
  }
}

try { await main(); } finally { await close(); }
