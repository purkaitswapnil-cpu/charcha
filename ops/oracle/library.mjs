import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { collection } from '../../gallery/library.mjs';
import { FLOW_DATA, FLOW_OUT, JOBS_DIR } from '../../lib/flow/config.mjs';

const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data), { flag: 'wx', mode: 0o600 });
function digest(file) {
  const hash = createHash('sha256'),
    chunk = Buffer.alloc(1024 * 1024);
  const fd = fs.openSync(file, 'r');
  try {
    let n;
    while ((n = fs.readSync(fd, chunk)) > 0) hash.update(chunk.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}
const history = ['shortlist.json', 'credit-attempts.jsonl', 'ratings.jsonl'];
// Keep the public-approved set only. Never include browser data, private working
// folders, raw provider responses, cookies, machine paths or the full job tree.
export function snapshot(dest) {
  fs.mkdirSync(dest, { mode: 0o700 });
  const items = [];
  for (const { id, title, product, caption } of collection()) {
    const job = json(path.join(JOBS_DIR(), id + '.json'));
    const source = path.resolve(FLOW_OUT(), id, 'reel.mp4');
    const file = path.join(dest, id + '.mp4');
    fs.copyFileSync(source, file, fs.constants.COPYFILE_EXCL);
    if (digest(source) !== digest(file))
      throw Error('Source changed during backup. Stop the local worker.');
    const review = job.humanRating;
    const record = {
      id,
      createdAt: job.createdAt,
      kind: job.kind || 'faceless',
      status: job.status,
      finalHumanApproval: job.finalHumanApproval,
      script: { title, caption, jewellery: { id: job.script?.jewellery?.id, name: product } },
      humanRating: review && {
        decision: review.decision,
        score: review.score,
        source: review.source,
        jobId: id,
        ratedAt: review.ratedAt,
      },
    };
    items.push({ record, sha256: digest(file) });
  }
  const state = path.join(FLOW_DATA(), 'state.json');
  const { telegramOffset = 0, lastDailyDate = null } = fs.existsSync(state) ? json(state) : {};
  write(path.join(dest, 'state.json'), { dailyPaused: true, telegramOffset, lastDailyDate });
  for (const name of history) {
    const file = path.join(FLOW_DATA(), name);
    if (!fs.existsSync(file)) continue;
    if (!fs.lstatSync(file).isFile()) throw Error('Unexpected history file type');
    if (name.endsWith('.jsonl'))
      fs.readFileSync(file, 'utf8')
        .split(/\r?\n/)
        .filter(Boolean)
        .forEach((row) => JSON.parse(row));
    else json(file);
    fs.copyFileSync(file, path.join(dest, name), fs.constants.COPYFILE_EXCL);
  }
  write(path.join(dest, 'manifest.json'), items);
  return items.length;
}

function verifyImport(dir) {
  const items = json(path.join(dir, 'manifest.json'));
  const checked = new Set(collection().map((r) => r.id));
  if (
    checked.size !== items.length ||
    items.some(
      ({ record: { id }, sha256 }) => !checked.has(id) || digest(path.join(dir, id + '.mp4')) !== sha256,
    )
  )
    throw Error('Backup verification failed');
  return items.length;
}

export function migrate(dir) {
  const items = json(path.join(dir, 'manifest.json'));
  const ids = new Set();
  for (const {
    record: { id },
    sha256,
  } of items) {
    if (!/^(flow-\d{8}-[a-f0-9]{6}|cloud-\d{8}-\d{6}-\d{6})$/.test(id) || ids.has(id))
      throw Error('Invalid or duplicate job');
    ids.add(id);
    if (digest(path.join(dir, id + '.mp4')) !== sha256) throw Error('Transfer checksum mismatch');
  }
  for (const root of [FLOW_DATA(), FLOW_OUT()]) {
    if (fs.existsSync(root) && fs.readdirSync(root).length)
      throw Error('Destination contains work. Import into an empty installation only.');
  }
  fs.mkdirSync(JOBS_DIR(), { recursive: true });
  fs.mkdirSync(FLOW_OUT(), { recursive: true });
  for (const name of [...history, 'state.json']) {
    const file = path.join(dir, name);
    if (fs.existsSync(file))
      fs.copyFileSync(file, path.join(FLOW_DATA(), name), fs.constants.COPYFILE_EXCL);
  }
  for (const { record, sha256 } of items) {
    const outDir = path.resolve(FLOW_OUT(), record.id),
      reelPath = path.join(outDir, 'reel.mp4');
    fs.mkdirSync(outDir);
    fs.copyFileSync(path.join(dir, record.id + '.mp4'), reelPath, fs.constants.COPYFILE_EXCL);
    write(path.join(JOBS_DIR(), record.id + '.json'), { ...record, outDir, reelPath, imported: true });
    if (digest(reelPath) !== sha256) throw Error('Restored reel mismatch');
  }
  return verifyImport(dir);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  console.log('Verified approved reels:', migrate(process.argv[2]));
