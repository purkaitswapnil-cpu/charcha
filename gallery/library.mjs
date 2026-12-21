import fs from 'node:fs';
import path from 'node:path';
import { FLOW_OUT, JOBS_DIR } from '../lib/flow/config.mjs';

const validId = /^(?:flow-\d{8}-[a-f0-9]{6}|cloud-\d{8}-\d{6}-\d{6})$/;
const text = (value) => (typeof value === 'string' ? value.trim() : '');

function approved(job) {
  if (job.previewOnly || job.pausedProvider === 'gemini-board') return false;
  // Older Hybrid renders retained this marker even after final QC.
  if (job.pausedProvider === 'storyboard' && !(job.take > 0 && job.technicalQc?.passed === true))
    return false;
  const rating = job.humanRating;
  if (
    rating != null &&
    (rating.decision !== 'approve' ||
      (rating.source != null && rating.source !== 'human') ||
      (rating.jobId != null && rating.jobId !== job.id) ||
      (!rating.jobId && rating.reelId && rating.reelId !== job.id))
  )
    return false;
  // Legacy Telegram saves set only final_approved. 'posted' alone can be automatic.
  if (job.status === 'final_approved') return true;
  if (job.autoPublished) return false;
  return (
    ['posted', 'check_publish'].includes(job.status) &&
    (rating?.decision === 'approve' || job.finalHumanApproval === true)
  );
}

// Check the container without reading a whole render into memory.
function completeMp4(fd, size) {
  const header = Buffer.alloc(16);
  let offset = 0,
    movie = false,
    data = false;
  for (let boxes = 0; offset < size && boxes < 256; boxes++) {
    if (fs.readSync(fd, header, 0, 8, offset) !== 8) return false;
    const type = header.toString('latin1', 4, 8);
    if (!offset && type !== 'ftyp') return false;
    let length = header.readUInt32BE(0) || size - offset;
    let prefix = 8;
    if (length === 1) {
      if (fs.readSync(fd, header, 8, 8, offset + 8) !== 8) return false;
      length = Number(header.readBigUInt64BE(8));
      prefix = 16;
    }
    if (length < prefix || length > size - offset) return false;
    if (type === 'moov' && length > prefix) movie = true;
    if (type === 'mdat' && length > prefix) data = true;
    offset += length;
  }
  return offset === size && movie && data;
}

// Return an already validated, open descriptor; the caller owns it.
export function openReel(id) {
  if (!validId.test(id)) return null;
  let fd;
  try {
    const record = path.join(JOBS_DIR(), `${id}.json`);
    if (!fs.lstatSync(record).isFile()) return null;
    const job = JSON.parse(fs.readFileSync(record, 'utf8'));
    if (job.id !== id || !approved(job)) return null;
    const dir = path.resolve(FLOW_OUT(), id);
    const file = path.join(dir, 'reel.mp4');
    if (!job.reelPath || path.resolve(job.reelPath) !== file || !fs.lstatSync(dir).isDirectory())
      return null;
    const stat = fs.lstatSync(file);
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      fs.realpathSync(file) !== path.join(fs.realpathSync(FLOW_OUT()), id, 'reel.mp4')
    )
      return null;
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    const { size, ino, dev } = fs.fstatSync(fd);
    if (ino !== stat.ino || dev !== stat.dev || !completeMp4(fd, size)) return null;
    const info = {
      id,
      title: text(job.script?.title) || text(job.title) || 'Winniee',
      product: text(job.script?.jewellery?.name) || text(job.productName),
      caption: text(job.script?.caption) || text(job.caption),
    };
    const result = { info, fd, size, date: text(job.createdAt) };
    fd = undefined;
    return result;
  } catch {
    // Missing media or a job being rewritten: never serve a last-known approval.
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

export function collection() {
  if (!fs.existsSync(JOBS_DIR())) return [];
  const items = [];
  for (const name of fs.readdirSync(JOBS_DIR())) {
    if (!name.endsWith('.json')) continue;
    const reel = openReel(name.slice(0, -5));
    if (!reel) continue;
    fs.closeSync(reel.fd);
    items.push(reel);
  }
  return items.sort((a, b) => b.date.localeCompare(a.date)).map((item) => item.info);
}
