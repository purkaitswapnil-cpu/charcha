// File-backed job store and scheduler state for Google Flow reels (zero database required).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { FLOW_OUT, JOBS_DIR, STATE_FILE, ensureDirs } from './config.mjs';

const DEFAULT_STATE = {
  lastDailyDate: null,
  dailyCount: 0,
  dailyPaused: false,
  recentProductIds: [],
  recentTitles: [],
  telegramOffset: 0,
  awaitingEditJobId: null,
};

export function readState() {
  ensureDirs();
  const file = STATE_FILE();
  if (!fs.existsSync(file)) return { ...DEFAULT_STATE };
  try {
    return { ...DEFAULT_STATE, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function writeState(patch) {
  ensureDirs();
  const next = { ...readState(), ...patch };
  fs.writeFileSync(STATE_FILE(), JSON.stringify(next, null, 2));
  return next;
}

export function jobPath(id) {
  return path.join(JOBS_DIR(), `${id}.json`);
}

export function jobOutDir(id) {
  const dir = path.join(FLOW_OUT(), id);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function createJob({ kind = 'daily', canon = true, scriptSource = 'ai', hookClipId = null, topic = '', script, review = null, productImagePath = null }) {
  ensureDirs();
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const id = `flow-${stamp}-${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  const job = {
    id,
    kind,
    canon: Boolean(canon),
    scriptSource,
    hookClipId: hookClipId || null,
    topic,
    status: 'awaiting_approval',
    createdAt: now,
    updatedAt: now,
    script,
    review,
    videoQc: null,
    productImagePath,
    outDir: jobOutDir(id),
    clips: [],
    reelPath: null,
    coverPath: null,
    instagram: null,
    error: null,
    revisions: 0,
  };
  fs.writeFileSync(jobPath(id), JSON.stringify(job, null, 2));

  const state = readState();
  const recentTitles = [...state.recentTitles, script.title].slice(-20);
  const recentProductIds = script.jewellery?.id
    ? [...state.recentProductIds, script.jewellery.id].slice(-200)
    : state.recentProductIds;
  writeState({ recentTitles, recentProductIds });
  return job;
}

export function getJob(id) {
  const file = jobPath(id);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function updateJob(id, patch) {
  const current = getJob(id);
  if (!current) throw new Error(`Job not found: ${id}`);
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  // Preserve a Telegram final decision across Instagram publishing, but never
  // carry it into another render or restore it after a concurrent rejection.
  if (['posted', 'check_publish'].includes(patch.status) && ['needs_revision', 'rejected'].includes(current.status)) next.status = current.status;
  if (patch.status && !['posted', 'check_publish'].includes(patch.status)) {
    delete next.finalHumanApproval;
  } else if (patch.status && current.status === 'final_approved' && !patch.autoPublished) {
    next.finalHumanApproval = true;
  }
  fs.writeFileSync(jobPath(id), JSON.stringify(next, null, 2));
  return next;
}

export const VALID_JOB_ID = /^(?:flow-\d{8}-[a-f0-9]{6}|cloud-\d{8}-\d{6}-\d{6})$/;

export function deleteJob(id) {
  const cleanId = String(id || '').trim();
  if (!VALID_JOB_ID.test(cleanId)) {
    throw Object.assign(new Error(`Invalid job id: ${cleanId || '(empty)'}`), { status: 400 });
  }
  ensureDirs();
  const file = path.resolve(jobPath(cleanId));
  const jobsRoot = path.resolve(JOBS_DIR());
  const outRoot = path.resolve(FLOW_OUT());
  const outDir = path.resolve(outRoot, cleanId);
  if (!file.startsWith(jobsRoot + path.sep) || !outDir.startsWith(outRoot + path.sep)) {
    throw Object.assign(new Error(`Invalid job path for ${cleanId}`), { status: 400 });
  }
  const hasFile = fs.existsSync(file);
  const hasOut = fs.existsSync(outDir);
  if (!hasFile && !hasOut) {
    throw Object.assign(new Error(`Job not found: ${cleanId}`), { status: 404 });
  }
  if (hasFile) fs.rmSync(file, { force: true });
  if (hasOut) fs.rmSync(outDir, { recursive: true, force: true });
  const state = readState();
  if (state.awaitingEditJobId === cleanId) {
    writeState({ awaitingEditJobId: null });
  }
  return { deleted: true, id: cleanId };
}

export function listJobs(limit = 20) {
  ensureDirs();
  const files = fs.readdirSync(JOBS_DIR()).filter((f) => f.endsWith('.json'));
  const jobs = files.map((f) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(JOBS_DIR(), f), 'utf8'));
    } catch {
      return null;
    }
  }).filter(Boolean);
  return jobs.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, limit);
}

/** Returns { date: 'YYYY-MM-DD', hhmm: 'HH:MM' } in the configured timezone. */
export function localClock(timezone = 'Asia/Kolkata', now = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hhmm: `${parts.hour}:${parts.minute}`,
  };
}

/** True once per day when local time has reached dailyTime and today's daily job hasn't been created yet. */
export function isDailyDue({ dailyTime = '09:00', timezone = 'Asia/Kolkata', now = new Date() } = {}) {
  const { date, hhmm } = localClock(timezone, now);
  const state = readState();
  if (state.lastDailyDate === date) return false;
  return hhmm >= dailyTime;
}
