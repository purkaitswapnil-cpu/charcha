// The automatic run of a reel job: Charcha decides each next step, and the Charcha extension in Chrome
// (web/reels/extension) does it in Google Flow, one step at a time, then reports back. Nobody has to watch.
//
//   project → upload the product photo → a start photo per shot (free; remade up to 3 times if the piece is wrong)
//   → a clip per shot (credits; remade once if Veo spoils it, never past the credit cap) → the cut, in 3 versions.
//
// What the run knows lives in job.auto (and the job itself), so the page in Flow can reload, Chrome can restart, and
// the run carries on where it was. Anything Flow refuses (unusual activity, out of credits, signed out) pauses the
// run with the reason; nothing is retried around Flow's own checks.
import fs from 'node:fs';
import path from 'node:path';
import * as J from './jobs.mjs';

const PHOTO_TRIES = 3, CLIP_TRIES = 2;
const now = () => new Date().toISOString();
let cutting = null;

/** Starts an automatic job: plans it and lets the extension take it from there. cap: the most credits it may spend. */
export function start({ productId, settings, format = 'world', model = 'veo-3.1-lite', cap }) {
  const job = J.create({ productId, settings, format, model });
  const planned = job.credits.planned;
  job.go = true;
  job.auto = { on: true, state: 'running', cap: Number(cap) > 0 ? Number(cap) : Math.round(planned * 1.25), started: now(), tries: {}, step: null, log: [] };
  note(job, `Started: ${job.shots.length} shots, about ${planned} credits, at most ${job.auto.cap}.`);
  return J.save(job);
}

function note(job, text) {
  job.auto.log.push({ at: now(), text });
  if (job.auto.log.length > 200) job.auto.log.splice(0, job.auto.log.length - 200);
  job.auto.note = text;
}

const label = (job, s, what = 'photo') => `${job.product.id} ${s.id} ${s.kind}${what === 'clip' ? ' clip' : ''}`;
const tries = (job, s, what) => job.auto.tries[s.id]?.[what] ?? 0;
const bump = (job, s, what) => { job.auto.tries[s.id] = { ...job.auto.tries[s.id], [what]: tries(job, s, what) + 1 }; };

/** The job being made automatically, if any (the oldest running one first). */
export function active() {
  return J.list().map((x) => J.load(x.id)).filter((j) => j.auto?.on && ['running', 'cutting'].includes(j.auto.state)).sort((a, b) => (a.auto.started < b.auto.started ? -1 : 1))[0] ?? null;
}

/**
 * What the extension should do now. → { do: 'project'|'upload'|'photo'|'clip'|'idle', task, ... }
 * Each step is handed out once; asking again while it's out means the page lost it (a reload).
 */
export function next({ tab } = {}) {
  const job = active();
  if (!job) return { do: 'idle', why: 'No reel is being made. Start one in the Reel studio.' };
  if (job.auto.state === 'cutting') return { do: 'idle', job: job.id, why: 'Cutting the reel on the laptop.' };
  const step = job.auto.step;
  // One Flow tab makes a reel: another tab waits while that one is busy or was heard from lately.
  if (tab) {
    const quiet = job.auto.tabSeen ? Date.now() - Date.parse(job.auto.tabSeen) : Infinity;
    const busy = step && Date.now() - Date.parse(step.at) < 25 * 60000;
    if (job.auto.tab && job.auto.tab !== tab && (busy || quiet < 2 * 60000)) return { do: 'idle', job: job.id, why: 'Another Flow tab is making this reel.' };
    job.auto.tab = tab;
    job.auto.tabSeen = now();
  }
  if (step) {
    if (step.do === 'clip' && step.started) {
      // A clip was started (credits spent) and the page lost it: don't pay twice; let a person look.
      return pause(job, `${step.shot}'s clip was started in Flow but the page lost track of it. It may be in the Flow project: send it from there, or press Resume to make it again.`);
    }
    job.auto.step = null; // a photo, or a step that never started: hand it out again
  }
  const T = (rest) => {
    const task = { ...rest, task: `${job.id}:${rest.do}:${rest.shot ?? '-'}:${Date.now().toString(36)}`, job: job.id, project: job.flow.project?.id ?? null };
    job.auto.step = { id: task.task, do: rest.do, shot: rest.shot ?? null, at: now() };
    J.save(job);
    return task;
  };

  if (!job.flow.project?.id) return T({ do: 'project', name: `Charcha · ${job.product.id} · ${job.format} · ${job.settings.join(' + ')}` });
  if (!job.flow.asset) {
    const ext = path.extname(job.product.photo).slice(1) || 'webp';
    return T({ do: 'upload', file: `/api/reels/agent/file?job=${encodeURIComponent(job.id)}&what=product`, filename: `${job.product.id}-product.${ext}`, name: `${job.product.id} product` });
  }
  const asset = typeof job.flow.asset === 'string' ? job.flow.asset : job.flow.asset.title;

  // Photos first (free): a shot whose photo keeps coming back wrong is left out before any credits are spent.
  for (const s of job.shots) {
    if (s.photo.state === 'skip' || s.photo.state === 'ok') continue;
    if (['bad', 'redo'].includes(s.photo.state) && tries(job, s, 'photo') >= PHOTO_TRIES) {
      s.photo.state = 'skip'; s.clip.state = 'skip';
      note(job, `${s.id} (${s.kind}) left out: its photo came back wrong ${PHOTO_TRIES} times.`);
      continue;
    }
    bump(job, s, 'photo');
    return T({ do: 'photo', shot: s.id, ingredient: asset, prompt: s.photoPrompt, name: label(job, s), try: tries(job, s, 'photo') });
  }

  // Then clips (credits), within the cap.
  const cost = J.MODELS[job.model].credits;
  for (const s of job.shots) {
    if (s.photo.state !== 'ok' || ['ok', 'skip'].includes(s.clip.state)) continue;
    if (['bad', 'redo'].includes(s.clip.state) && tries(job, s, 'clip') >= CLIP_TRIES) {
      s.clip.state = 'skip';
      note(job, `${s.id} (${s.kind}) left out: its clip came back spoiled twice (${(s.clip.judge?.flaws ?? []).map((f) => f.why).join('; ') || 'flawed'}).`);
      continue;
    }
    if (job.credits.spent + cost > job.auto.cap) {
      s.clip.state = 'skip';
      note(job, `${s.id} left out: one more clip would pass the cap of ${job.auto.cap} credits.`);
      continue;
    }
    bump(job, s, 'clip');
    return T({ do: 'clip', shot: s.id, start: s.photo.title ?? label(job, s), prompt: s.motionPrompt, name: label(job, s, 'clip'), model: J.MODELS[job.model].name, credits: cost, download: J.MODELS[job.model].download, try: tries(job, s, 'clip') });
  }

  // Everything is in: cut (on the laptop, a few minutes).
  const used = job.shots.filter((s) => s.clip.state === 'ok');
  if (used.length < 3) return pause(job, `Only ${used.length} clips came out right: too few for a reel. Look at the job in the Reel studio.`);
  job.auto.state = 'cutting';
  job.auto.step = null;
  note(job, `All clips in (${used.length} used). Cutting 3 versions.`);
  J.save(job);
  cutReels(job.id);
  return { do: 'idle', job: job.id, why: 'Cutting the reel on the laptop.' };
}

function cutReels(id) {
  if (cutting) return;
  cutting = J.cut(J.load(id), { mute: true }).then(
    (made) => { const job = J.load(id); job.auto.state = 'done'; job.auto.finished = now(); note(job, `Done: ${made.length} reels, ${made[0]?.seconds ?? '?'} s each, ${job.credits.spent} credits.`); J.save(job); },
    (e) => { const job = J.load(id); job.auto.state = 'paused'; note(job, `The cut failed: ${e.message}`); J.save(job); },
  ).finally(() => { cutting = null; });
}

function pause(job, why) {
  job.auto.state = 'paused';
  job.auto.step = null;
  note(job, `Paused: ${why}`);
  J.save(job);
  return { do: 'idle', job: job.id, paused: true, why };
}

function stepOf(taskId) {
  const id = String(taskId ?? '').split(':')[0];
  const job = J.load(id);
  if (!job.auto?.step || job.auto.step.id !== taskId) throw new Error('That step is no longer current');
  return job;
}

/** Something happened during a step: { started: true } when a generation began (credits are counted then). */
export function progress(taskId, info = {}) {
  const job = stepOf(taskId), st = job.auto.step;
  if (info.started && !st.started) {
    st.started = now();
    if (st.do === 'clip') {
      const cost = J.MODELS[job.model].credits;
      job.credits.spent += cost;
      job.credits.log = [...(job.credits.log ?? []), { at: now(), what: `${st.shot} clip (try ${tries(job, { id: st.shot }, 'clip')})`, credits: cost }];
    }
  }
  if (info.text) note(job, info.text);
  return J.save(job).auto;
}

/** A step is finished; the photo or clip itself came in through /api/reels/receive. */
export function done(taskId, result = {}) {
  const job = stepOf(taskId), st = job.auto.step;
  if (st.do === 'project') job.flow.project = { id: result.project, at: now() };
  if (st.do === 'upload') job.flow.asset = { title: result.title, flowId: result.flowId ?? null };
  const s = job.shots.find((x) => x.id === st.shot);
  if (s && st.do === 'photo') note(job, `${s.id} photo: ${s.photo.state === 'ok' ? 'good' : `wrong (${s.photo.screen?.why ?? 'the piece changed'}), making it again`}.`);
  if (s && st.do === 'clip') note(job, `${s.id} clip: ${s.clip.state === 'ok' ? 'good' : `spoiled (${(s.clip.judge?.flaws ?? []).map((f) => f.why).join('; ')})`}.`);
  job.auto.step = null;
  job.auto.fails = 0;
  return J.save(job).auto;
}

/**
 * A step failed. stop: Flow refused (unusual activity, no credits, signed out): pause with the reason. Otherwise
 * the step is tried again, and after 3 failures in a row the run pauses.
 */
export function fail(taskId, { error = 'failed', stop = false } = {}) {
  const job = stepOf(taskId);
  job.auto.step = null;
  job.auto.fails = (job.auto.fails ?? 0) + 1;
  if (stop || job.auto.fails >= 3) return pause(job, stop ? error : `3 steps in a row failed; the last: ${error}`);
  note(job, `A step failed, trying again: ${error}`);
  J.save(job);
  return { do: 'retry' };
}

export function resume(id) {
  const job = J.load(id);
  if (!job.auto) throw new Error('Not an automatic job');
  job.auto.state = 'running'; job.auto.fails = 0; job.auto.step = null;
  // Shots left out for the cap can come back if the cap was raised.
  note(job, 'Resumed.');
  return J.save(job);
}
export function setCap(id, cap) {
  const job = J.load(id);
  job.auto.cap = Number(cap);
  for (const s of job.shots) if (s.clip.state === 'skip' && s.photo.state === 'ok' && tries(job, s, 'clip') < CLIP_TRIES) s.clip.state = 'todo';
  note(job, `Credit cap set to ${job.auto.cap}.`);
  return J.save(job);
}
export function stop(id) {
  const job = J.load(id);
  job.auto.state = 'stopped'; job.auto.step = null;
  note(job, 'Stopped by hand.');
  return J.save(job);
}

/** The product photo, for the upload step. */
export function productFile(id) {
  const job = J.load(id);
  if (!fs.existsSync(job.product.photo)) throw new Error('The product photo is missing');
  return job.product.photo;
}
