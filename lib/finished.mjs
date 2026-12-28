// Reels that are finished but not on Instagram yet: Flow Studio's, and every one made in Charcha. They are offered to
// the owner on the server's phone page (lib/poster/site.mjs), and each goes out only after a yes there.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { FLOW_OUT, JOBS_DIR } from './flow/config.mjs';
import { publishHold } from './flow/reel-quality.mjs';
import { updateJob } from './flow/store.mjs';

const FLOW_ID = /^(?:flow-\d{8}-[a-f0-9]{6}|cloud-\d{8}-\d{6}-\d{6})$/;
const READY = ['final_approved', 'awaiting_human_review', 'final_review', 'stitched'];
/** Turned down, or on Instagram already (check_publish: perhaps). */
const OVER = ['rejected', 'needs_revision', 'skipped', 'posted', 'check_publish'];
const text = (x) => (typeof x === 'string' ? x.trim() : '');
/** A version of the files, without reading them: a reel made again gets another. */
const version = (files) => crypto.createHash('sha256').update(files.map((f) => { const s = fs.statSync(f); return `${path.basename(f)}:${s.size}:${Math.round(s.mtimeMs)}`; }).join('|')).digest('hex').slice(0, 16);
export const offer = (id, dir, names, more) => ({ id, ver: version(names.map((n) => path.join(dir, n))), dir, names, ...more });

/** Flow Studio's: those already approved there first, then the newest. over: ids that must not go out any more. */
export function flowReels() {
  const reels = [], over = [];
  if (!fs.existsSync(JOBS_DIR())) return { reels, over };
  for (const f of fs.readdirSync(JOBS_DIR())) {
    const id = f.replace(/\.json$/, '');
    if (f === id || !FLOW_ID.test(id)) continue;
    try {
      const j = JSON.parse(fs.readFileSync(path.join(JOBS_DIR(), f), 'utf8')), said = j.humanRating?.decision;
      if (OVER.includes(j.status) || j.instagram?.id || (said && said !== 'approve')) { over.push(id); continue; }
      const yes = j.status === 'final_approved' || said === 'approve';
      if (!READY.includes(j.status) || j.previewOnly || (!yes && publishHold(j))) continue;
      const dir = path.join(FLOW_OUT(), id), names = ['reel.mp4', 'cover.jpg'].filter((n) => fs.statSync(path.join(dir, n), { throwIfNoEntry: false })?.isFile());
      if (names[0] !== 'reel.mp4') continue;
      reels.push(offer(id, dir, names, { title: text(j.script?.title) || text(j.title) || 'Reel', caption: text(j.script?.caption) || text(j.caption), ai: true, yes, made: text(j.createdAt) }));
    } catch { /* being written, or not a job */ }
  }
  reels.sort((a, b) => b.yes - a.yes || b.made.localeCompare(a.made));
  return { reels: reels.map(({ yes, made, ...x }) => x), over };
}
/**
 * Charcha's own: every reel whose files are there, approved or not, except those already approved for a day to come (they go
 * out on it). Approved ones first, then the newest. coming(it): is its time still ahead; look(it): { spec, fresh, held }.
 */
export function planReels(items, { coming, dirOf, look }) {
  const reels = [], over = [];
  for (const it of items) {
    if (it.kind !== 'reel') continue;
    if (['posted', 'skipped'].includes(it.status)) { over.push(it.id); continue; }
    const yes = it.status === 'approved';
    if (yes && coming(it)) continue;
    const dir = dirOf(it), names = ['reel.mp4', 'cover.jpg'].filter((n) => it.made?.files?.includes(n) && fs.existsSync(path.join(dir, n)));
    if (names[0] !== 'reel.mp4') continue;
    try {
      const { spec, fresh, held } = look(it);
      // An older film may still show AI pictures that have been replaced since: it keeps the label.
      if (!held) reels.push({ ...offer(it.id, dir, names, { title: spec.texts.title ?? spec.texts.one ?? 'Reel', caption: spec.caption, ai: Boolean(spec.ai) || !fresh }), yes, date: it.date });
    } catch { /* about a piece that is gone */ }
  }
  reels.sort((a, b) => b.yes - a.yes || b.date.localeCompare(a.date));
  return { reels: reels.map(({ yes, date, ...x }) => x), over };
}
/** Once the server has posted one, Flow Studio knows too, so it can't be posted from there again. */
export function posted(id, { at, post, permalink }) {
  if (FLOW_ID.test(id)) updateJob(id, { status: 'posted', finalHumanApproval: true, instagram: { posted: true, id: post, permalink, at } });
}
