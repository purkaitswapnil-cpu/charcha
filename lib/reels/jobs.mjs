// A reel job: one product, the chosen places and a format, planned into shots. Each shot is made in two steps in
// Flow: a start photo (free, Nano Banana) and then a clip (credits, Veo 3.1 Lite), each checked against the real
// piece. A free preview is cut from the photos (moved in 3D on the laptop) before any credits are spent; the reel
// is cut from the clips, in three versions with different hooks.
//
// Everything lives in data/reels/jobs/<id>/ (job.json, photos/, clips/, sheet.jpg), so a job can be picked up again
// at any step, by anyone. The Flow steps are done in the browser (docs/reel-pipeline.md says how).
import fs from 'node:fs';
import path from 'node:path';
import { DATA, OUT, borrow, ffmpeg } from '../paths.mjs';
import { catalog } from './products.mjs';
import { FORMATS, shotsOf, wordsFor } from './formats.mjs';
import { SETTINGS, kindOf, shotPrompts } from './settings.mjs';
import { compare } from './fidelity.mjs';
import { judge, moment } from './judge.mjs';

export const JOBS = path.join(DATA, 'reels', 'jobs');
export const MODELS = {
  'veo-3.1-lite': { name: 'Veo 3.1 - Lite', credits: 10, seconds: 8, res: '720p', download: '1080p' },
  'omni-1.2-flash-720p': { name: 'Omni 1.2 Flash', credits: 15, seconds: 5, res: '720p', download: '720p' },
};
const STATES = ['todo', 'asked', 'got', 'review', 'ok', 'bad', 'redo'];
// The edit grid: the default track (Openverse, CC BY) gives the beat; the reel can be made without its sound.
export const GRID = { file: 'data/reels/music/bright-inspiration-soundrider-dope.mp3', start: 145.75 };

export const dirOf = (id) => path.join(JOBS, id);
const fileOf = (id) => path.join(dirOf(id), 'job.json');
const now = () => new Date().toISOString();

export function save(job) {
  fs.mkdirSync(dirOf(job.id), { recursive: true });
  job.updated = now();
  fs.writeFileSync(fileOf(job.id), JSON.stringify(job, null, 1));
  return job;
}
export function load(id) {
  try { return JSON.parse(fs.readFileSync(fileOf(id), 'utf8')); } catch { throw new Error(`No job ${id}`); }
}
export function list() {
  if (!fs.existsSync(JOBS)) return [];
  return fs.readdirSync(JOBS).filter((d) => fs.existsSync(fileOf(d))).map((d) => summary(load(d))).sort((a, b) => (a.updated < b.updated ? 1 : -1));
}

/** Plans a job. settings: one or more setting ids; format: a FORMATS id. */
export function create({ productId, settings, format = 'world', model = 'veo-3.1-lite' }) {
  const p = catalog().find((x) => x.id === productId);
  if (!p) throw new Error(`No product ${productId}`);
  for (const s of settings) if (!SETTINGS[s]) throw new Error(`No setting ${s}`);
  if (!MODELS[model]) throw new Error(`No model ${model}; models: ${Object.keys(MODELS).join(', ')}`);
  const plan = shotsOf(format, settings), seen = {};
  const VARY = ['', ' Seen from a slightly lower angle.', ' A tighter close-up.', ' Seen from the side, a little further away.'];
  const shots = plan.map((s, i) => {
    const pr = shotPrompts(p, s.setting, s.kind), key = `${s.setting}:${s.kind}`, n = (seen[key] = (seen[key] ?? -1) + 1);
    const { kind, setting, role, at: _, ...edit } = s;
    return {
      id: `s${String(i + 1).padStart(2, '0')}`, kind, setting, role,
      photoPrompt: n ? pr.photo.replace(' Tall vertical', `${VARY[n % VARY.length]} Tall vertical`) : pr.photo,
      motionPrompt: pr.motion,
      edit: { ...pr.edit, ...edit },
      photo: { state: 'todo' }, clip: { state: 'todo' },
    };
  });
  const id = `${p.id}-${format}-${settings.join('+')}-${Date.now().toString(36)}`.replace(/[^a-z0-9+_-]/gi, '-');
  const job = {
    v: 1, id, created: now(), format, model, settings,
    product: { id: p.id, name: p.name, category: p.category, kind: kindOf(p), text: p.text, photo: p.photo },
    words: wordsFor(p, settings, format),
    flow: { asset: null },
    go: false, // credits are only spent after the preview is approved
    credits: { planned: shots.length * MODELS[model].credits, spent: 0 },
    shots, reels: [],
  };
  return save(job);
}

/** Short status of a job. */
export function summary(job) {
  const count = (what, st) => job.shots.filter((s) => s[what].state === st).length;
  return {
    id: job.id, product: job.product.id, format: job.format, settings: job.settings, updated: job.updated, go: job.go,
    shots: job.shots.length, photos: Object.fromEntries(STATES.map((st) => [st, count('photo', st)]).filter(([, n]) => n)),
    clips: Object.fromEntries(STATES.map((st) => [st, count('clip', st)]).filter(([, n]) => n)),
    credits: job.credits, reels: job.reels.length, preview: job.preview ?? null,
  };
}

/**
 * What is next, in order: [{ type, shot, ... }]. Types: upload (the product photo into Flow), photo (make a start
 * photo, free), review (look at the sheet), go (approve the preview before credits), clip (make a clip), cut.
 */
export function tasks(job) {
  const out = [];
  if (!job.flow.asset) out.push({ type: 'upload', file: job.product.photo, as: `${job.product.id}--product${path.extname(job.product.photo)}`, why: 'Flow needs the product photo as an ingredient' });
  for (const s of job.shots) if (['todo', 'redo'].includes(s.photo.state)) out.push({ type: 'photo', shot: s.id, credits: 0, ingredient: job.flow.asset ?? `${job.product.id}--product`, prompt: s.photoPrompt });
  const toReview = job.shots.filter((s) => s.photo.state === 'review').map((s) => s.id);
  if (toReview.length) out.push({ type: 'review', what: 'photo', shots: toReview, sheet: path.join(dirOf(job.id), 'sheet.jpg') });
  const photosDone = job.shots.every((s) => ['ok'].includes(s.photo.state));
  if (photosDone && !job.go) out.push({ type: 'go', why: `the preview is ready to look at; clips cost about ${job.credits.planned} credits` });
  if (job.go) for (const s of job.shots) if (['todo', 'redo'].includes(s.clip.state) && s.photo.state === 'ok') out.push({ type: 'clip', shot: s.id, credits: MODELS[job.model].credits, model: MODELS[job.model].name, start: s.photo.title, prompt: s.motionPrompt, download: MODELS[job.model].download });
  const clipsToReview = job.shots.filter((s) => s.clip.state === 'review').map((s) => s.id);
  if (clipsToReview.length) out.push({ type: 'review', what: 'clip', shots: clipsToReview });
  if (job.shots.every((s) => s.clip.state === 'ok')) out.push({ type: 'cut', why: 'every clip is in: cut the reel' });
  return out;
}

/** Notes something about a shot's photo or clip: { state, flowId, title, credits, note }. */
export function record(job, shotId, what, patch) {
  const s = job.shots.find((x) => x.id === shotId);
  if (!s) throw new Error(`No shot ${shotId} in ${job.id}`);
  if (!['photo', 'clip'].includes(what)) throw new Error('what is photo or clip');
  if (patch.state && !STATES.includes(patch.state)) throw new Error(`state is one of ${STATES.join(', ')}`);
  if (patch.credits) job.credits.spent += patch.credits;
  s[what] = { ...s[what], ...patch, at: now() };
  return save(job);
}

/**
 * The newest finished download (Flow names files after its own titles): a photo (png/jpg/webp) or a clip (mp4),
 * made in the last few minutes, waiting for it if it isn't there yet. Partial downloads are skipped.
 */
export async function newestDownload(what, { waitMs = 180000, since = 10 * 60000, after = 0 } = {}) {
  const os = await import('node:os');
  const dir = path.join(os.homedir(), 'Downloads'), re = what === 'clip' ? /\.mp4$/i : /\.(png|jpe?g|webp)$/i;
  const t0 = Date.now();
  for (;;) {
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => re.test(f)).map((f) => ({ f: path.join(dir, f), m: fs.statSync(path.join(dir, f)).mtimeMs })).filter((x) => Date.now() - x.m < since && x.m >= after).sort((a, b) => b.m - a.m) : [];
    if (files.length) {
      const a = fs.statSync(files[0].f).size;
      await new Promise((r) => setTimeout(r, 1500));
      if (fs.statSync(files[0].f).size === a && a > 0) return files[0].f;
    }
    if (Date.now() - t0 > waitMs) throw new Error(`No new ${what} in ${dir}`);
    await new Promise((r) => setTimeout(r, 3000));
  }
}

/** Takes a downloaded file into the job and screens it. Photos are compared with the product; clips are probed. */
export async function ingest(job, shotId, what, file, { after = 0, waitMs } = {}) {
  const s = job.shots.find((x) => x.id === shotId);
  if (!s) throw new Error(`No shot ${shotId}`);
  if (!file || file === 'newest') file = await newestDownload(what, { after, ...(waitMs ? { waitMs } : {}) });
  const ext = path.extname(file).toLowerCase(), dir = path.join(dirOf(job.id), what === 'photo' ? 'photos' : 'clips');
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, `${s.id}-${s.setting}-${s.kind}${ext}`);
  try { fs.renameSync(file, dest); } catch { fs.copyFileSync(file, dest); }
  // Made automatically (job.auto), what passes the checks is taken as it is; otherwise it waits for a look.
  const passed = job.auto?.on ? 'ok' : 'review';
  if (what === 'photo') {
    const c = await compare(job.product.photo, dest).catch((e) => ({ verdict: 'review', why: e.message }));
    s.photo = { ...s.photo, state: c.verdict === 'bad' ? 'bad' : passed, file: path.relative(dirOf(job.id), dest), screen: c, at: now() };
  } else {
    const j = await judge(dest, { product: job.product.photo });
    fs.writeFileSync(`${dest}.judge.json`, JSON.stringify(j));
    s.clip = { ...s.clip, state: j.ok ? passed : 'bad', file: path.relative(dirOf(job.id), dest), seconds: j.seconds, judge: { ok: j.ok, flaws: j.flaws, peak: j.peak, motion: j.motionLevel }, at: now() };
  }
  return save(job);
}

/** Your (or my) say on a photo or clip after looking: ok, or redo with a note (the prompt can be changed too). */
export function review(job, shotId, what, ok, { note, prompt } = {}) {
  const s = job.shots.find((x) => x.id === shotId);
  if (!s) throw new Error(`No shot ${shotId}`);
  s[what] = { ...s[what], state: ok ? 'ok' : 'redo', note: note ?? s[what].note, at: now() };
  if (prompt) s[what === 'photo' ? 'photoPrompt' : 'motionPrompt'] = prompt;
  return save(job);
}

/** The review sheet: the real piece, then every shot's photo with its shot, place and screen result. */
export async function sheet(job) {
  const sharp = borrow('sharp');
  const TW = 260, TH = 462, L = 58, items = [{ file: job.product.photo, label: 'The real piece', sub: job.product.id }];
  for (const s of job.shots) if (s.photo.file) items.push({ file: path.join(dirOf(job.id), s.photo.file), label: `${s.id} ${s.kind} · ${SETTINGS[s.setting]?.name ?? s.setting}`, sub: `${s.photo.state}${s.photo.screen ? ` · ${s.photo.screen.verdict} ${s.photo.screen.score ?? ''}` : ''}` });
  const cols = Math.min(5, items.length), rows = Math.ceil(items.length / cols), W = cols * (TW + 10) + 10, H = rows * (TH + L + 10) + 10;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const layers = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i], x = 10 + (i % cols) * (TW + 10), y = 10 + Math.floor(i / cols) * (TH + L + 10);
    layers.push({ input: Buffer.from(`<svg width="${TW}" height="${L}" xmlns="http://www.w3.org/2000/svg"><text x="4" y="22" style="font:600 17px Segoe UI, Arial;fill:#eee">${esc(it.label)}</text><text x="4" y="46" style="font:14px Segoe UI, Arial;fill:#aaa">${esc(it.sub)}</text></svg>`), left: x, top: y });
    layers.push({ input: await sharp(it.file).resize(TW, TH, { fit: 'contain', background: '#1a1a1a' }).removeAlpha().jpeg().toBuffer(), left: x, top: y + L });
  }
  const out = path.join(dirOf(job.id), 'sheet.jpg');
  await sharp({ create: { width: W, height: H, channels: 3, background: '#111' } }).composite(layers).jpeg({ quality: 85 }).toFile(out);
  return out;
}

/* ------------------------------ cutting ------------------------------ */

// A free stand-in for a clip: the start photo, moved in 3D on the laptop.
const MOVE = { held: 'push', lying: 'push', ambient: 'slide', macro: 'slide', worn: 'rise', pickup: 'push', reveal: 'push', wide: 'push', gift: 'rise' };

async function insertFor(job, s) {
  const { prepare } = await import('./scene3d.mjs');
  const { insert } = await import('./clips.mjs');
  const photo = path.join(dirOf(job.id), s.photo.file), scene = `job-${job.id}-${s.id}`.slice(0, 120);
  await prepare(photo, { name: scene, cutout: false });
  const dir = path.join(dirOf(job.id), 'inserts');
  fs.mkdirSync(dir, { recursive: true });
  const name = `${s.id}-${s.kind}-${MOVE[s.kind] ?? 'push'}`;
  const r = await insert({ slug: job.product.id, scene, look: [0.5, 0.5], move: MOVE[s.kind] ?? 'push', seconds: 3, name });
  const dest = path.join(dir, `${name}.mp4`);
  fs.renameSync(r.file, dest);
  return dest;
}

// A real 8-second clip earns a longer hold than a 3D stand-in: long enough to see the motion (a wave arriving, a hand
// lifting the piece), short enough to keep cutting on the beat. In beats of the music grid (145.75 bpm: 4 beats ≈ 1.6 s).
const CLIP_BEATS = { hook: 4, montage: 4, hero: 8, end: 8 };

/** Seconds a beat lasts on the edit grid. */
export function beatSeconds() {
  try { return 60 / JSON.parse(fs.readFileSync(`${GRID.file}.beats.json`, 'utf8')).bpm; } catch { return 60 / 129.2; }
}

/**
 * The order the shots are cut in: as planned, except that the reel opens on the strongest clip (a wave crashing in,
 * a hand lifting the piece into the light): the first second has to stop the scroll. The closing shot stays last.
 */
export function orderFor(job, files) {
  const used = job.shots.filter((s) => files[s.id]);
  const strong = used.filter((s) => s.role !== 'end' && files[s.id].peak != null).sort((a, b) => files[b.id].peak - files[a.id].peak)[0];
  if (!strong || strong === used[0] || used[0]?.role === 'end') return used.map((s) => ({ ...s }));
  const first = used[0];
  return [
    { ...strong, role: 'hook', edit: { ...strong.edit, whip: undefined } },
    ...used.filter((s) => s !== strong).map((s) => (s === first ? { ...s, role: 'montage', edit: { ...s.edit, whip: s.edit?.whip ?? 'left' } } : { ...s })),
  ];
}

/** The edit recipe for this job: one shot per planned shot, from its clip (or a stand-in), and the words. */
export function recipeFor(job, files, { hook = 0, mute = false, name, order } = {}) {
  const w = job.words, shots = [], texts = [];
  let at = 0, hero = null, end = null;
  for (const s of order ?? job.shots) {
    const f = files[s.id];
    if (!f) continue;
    const e = s.edit ?? {};
    // e.clip: choices for the real clip made by a person ({ beats, from: seconds, speed }); f.pick: the judge's.
    const c = f.stand ? {} : e.clip ?? {};
    const beats = f.stand ? e.beats ?? 2 : c.beats ?? CLIP_BEATS[s.role] ?? 4;
    const pick = f.stand || e.clip ? null : f.pick?.(beats * beatSeconds(), s.kind);
    // A reversed shot (the gift box opening) plays from its end back to its reveal: fast enough to reach it.
    const back = e.reverse && !f.stand && !e.clip && f.seconds ? Math.min(1.6, Math.max(1, (f.seconds * 0.72) / (beats * beatSeconds()))) : null;
    const speed = f.stand ? null : c.speed ?? (back ? +back.toFixed(2) : pick?.speed) ?? e.speed;
    const from = e.reverse ? 'end' : f.stand ? 0.1 : c.from ?? pick?.from ?? (s.kind === 'pickup' ? 0.6 : 0.4);
    shots.push({ file: f.file, from, beats, ...(speed ? { speed } : {}), ...(e.whip ? { whip: e.whip } : {}), ...(e.punch ? { punch: e.punch } : {}), ...(e.reverse && !f.stand ? { reverse: true } : {}), ...(e.cue && !f.stand ? { riser: true, cue: { at: 2.4, sound: 'shimmer' } } : {}) });
    if (s.role === 'hero' && hero === null) hero = at;
    if (s.role === 'end' && end === null) end = at;
    at += beats;
  }
  const total = at;
  texts.push({ text: w.hooks[hook % w.hooks.length], style: 'hook', at: 0, beats: Math.min(6, total) });
  if (hero !== null) texts.push({ text: w.note, style: 'note', at: hero, beats: 4 });
  const ctaAt = end ?? Math.max(0, total - 4);
  texts.push({ text: w.cta, style: 'cta', at: ctaAt, beats: total - ctaAt });
  texts.push({ text: w.sub, style: 'tag', at: ctaAt + 1, beats: Math.max(1, total - ctaAt - 1), y: 0.19 });
  return { name: name ?? `${job.id}-hook${hook + 1}`, slug: job.product.id, music: { ...GRID, mute }, shots, texts, sfx: 'auto' };
}

/** A free preview: every approved (or waiting) photo moved in 3D, cut like the reel will be. */
export async function preview(job, { states = ['ok', 'review'] } = {}) {
  const { edit } = await import('./clips.mjs');
  const files = {};
  for (const s of job.shots) {
    if (!s.photo.file || !states.includes(s.photo.state)) continue;
    files[s.id] = { file: s.photo.stand && fs.existsSync(s.photo.stand) ? s.photo.stand : await insertFor(job, s), stand: true };
    s.photo.stand = files[s.id].file;
  }
  if (!Object.keys(files).length) throw new Error('No photos to preview yet');
  const r = await edit(recipeFor(job, files, { name: `${job.id}-preview` }), { file: path.join(OUT, 'reels', job.product.id, `${job.id}-preview.mp4`) });
  job.preview = { file: path.relative(process.cwd(), r.file), seconds: r.seconds, at: now(), shots: Object.keys(files).length };
  save(job);
  return r;
}

/** The reels: from approved clips (stand-ins where a clip is missing, if allowed), one per hook. */
export async function cut(job, { stand = false, mute = false } = {}) {
  const { edit } = await import('./clips.mjs');
  const files = {};
  for (const s of job.shots) {
    if (s.clip.state === 'ok' && s.clip.file) {
      const file = path.join(dirOf(job.id), s.clip.file), jf = `${file}.judge.json`;
      let j = null;
      try { j = JSON.parse(fs.readFileSync(jf, 'utf8')); } catch { j = await judge(file, { product: job.product.photo }).catch(() => null); if (j) fs.writeFileSync(jf, JSON.stringify(j)); }
      files[s.id] = { file, seconds: j?.seconds ?? null, peak: j?.peak ?? null, pick: j ? (seconds, kind) => moment(j, seconds, { kind }) : null };
    } else if (stand && s.photo.file && ['ok', 'review'].includes(s.photo.state)) files[s.id] = { file: s.photo.stand && fs.existsSync(s.photo.stand) ? s.photo.stand : await insertFor(job, s), stand: true };
  }
  if (!Object.keys(files).length) throw new Error('No clips are approved yet');
  const order = orderFor(job, files);
  const made = [];
  for (let h = 0; h < Math.min(3, job.words.hooks.length); h++) {
    const r = await edit(recipeFor(job, files, { hook: h, mute, order }), { file: path.join(OUT, 'reels', job.product.id, `${job.id}-hook${h + 1}${mute ? '-nomusic' : ''}.mp4`) });
    made.push({ file: path.relative(process.cwd(), r.file), hook: job.words.hooks[h], seconds: r.seconds, at: now() });
  }
  job.reels = made;
  job.order = order.map((s) => s.id);
  save(job);
  return made;
}

export const settingsList = () => Object.entries(SETTINGS).map(([id, s]) => ({ id, name: s.name, place: s.place, tags: s.tags }));
export const formatsList = () => Object.entries(FORMATS).map(([id, f]) => ({ id, name: f.name, about: f.about, settings: f.settings, shots: f.shots.length }));
void ffmpeg;
