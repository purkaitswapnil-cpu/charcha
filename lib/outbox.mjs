// The laptop's end of the hand-over: approved reels and posts go to the server that posts them (lib/poster), so the laptop
// can be shut at posting time. The whole list is sent each time; the server keeps exactly that. Over SSH, with the key the
// other Oracle scripts use. On when POSTER_SSH is in .env (Instagram.cmd puts it there).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

export const on = () => Boolean(process.env.POSTER_SSH);
/** How far ahead approved posts are handed over. */
export const AHEAD = 14;
const REMOTE = 'sudo -n /opt/winniee-poster/run';

export function sshArgs(target = process.env.POSTER_SSH, more = []) {
  const key = process.env.FLOW_SSH_KEY || path.join(os.homedir(), '.ssh', 'avid_oracle');
  return ['-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=15', ...(fs.existsSync(key) ? ['-i', key] : []), ...more, target];
}

const sums = new Map();
/** A file's size and checksum; read again only when it changed. */
function sizeOf(file) {
  const st = fs.statSync(file), k = `${st.size}:${st.mtimeMs}`, had = sums.get(file);
  if (had?.k === k) return had.v;
  const v = { size: st.size, sha: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') };
  sums.set(file, { k, v });
  return v;
}
/** An approved, finished item as the server wants it. dir is only for sending. */
export function parcel(it, spec, dir) {
  const files = it.made.files.map((name) => ({ name, ...sizeOf(path.join(dir, name)) }));
  const what = { kind: it.kind, caption: spec.caption, alt: (spec.alt ?? []).map((x) => String(x ?? '')), ai: Boolean(spec.ai), files };
  return { id: it.id, date: it.date, time: it.time, ...what, stamp: crypto.createHash('sha256').update(JSON.stringify(what)).digest('hex').slice(0, 16), dir };
}

/** One exchange with the server: the list, and the files of `sending`. */
async function exchange(what, head, bodies) {
  const c = spawn('ssh', [...sshArgs(undefined, ['-o', 'BatchMode=yes']), `${REMOTE} ${what}`], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let out = '', err = '';
  c.stdout.setEncoding('utf8').on('data', (x) => (out += x));
  c.stderr.setEncoding('utf8').on('data', (x) => (err += x));
  // The server may stop listening halfway: what it said counts, not the broken pipe.
  c.stdin.on('error', () => {});
  const ended = new Promise((ok, no) => { c.on('error', no); c.on('close', ok); });
  const stuck = setTimeout(() => c.kill(), 15 * 60e3);
  try {
    c.stdin.write(`${JSON.stringify(head)}\n`);
    for (const f of bodies) for await (const chunk of fs.createReadStream(f)) if (!c.stdin.write(chunk)) await Promise.race([once(c.stdin, 'drain').catch(() => {}), ended.catch(() => {})]);
    c.stdin.end();
    const code = await ended;
    if (code !== 0) throw new Error(err.trim().split('\n').pop() || 'no answer');
    return JSON.parse(out);
  } catch (e) {
    throw new Error(e.code === 'ENOENT' ? 'OpenSSH isn’t on this laptop' : `The server didn’t take it: ${e.message}`);
  } finally { clearTimeout(stuck); }
}

/** Hands over the list, then the files it says it lacks, one post at a time. Returns what the server knows of each. */
export async function hand(parcels, about = {}) {
  const items = parcels.map(({ dir, ...x }) => x), call = (sending) => {
    const files = sending.flatMap((id) => { const p = parcels.find((x) => x.id === id); return p.files.map((f) => path.join(p.dir, f.name)); });
    return exchange('sync', { ...about, items, sending }, files);
  };
  let r = await call([]);
  for (const id of r.need) r = await call([id]);
  if (r.need.length) throw new Error('The server is still missing files');
  return r;
}

/** Offers finished reels for the phone page, then sends the ones the server asks for, one at a time. going: false to stop between two. */
export async function offer(reels, over, going = () => true) {
  const offers = reels.map(({ dir, names, ...x }) => x), call = (sending, files = []) => exchange('offer', { offers, over, sending }, files);
  let r = await call(null);
  while (r.need.length && going()) {
    const x = reels.find((q) => q.id === r.need[0]), files = x.names.map((name) => ({ name, ...sizeOf(path.join(x.dir, name)) })), left = r.need.length;
    r = await call({ id: x.id, ver: x.ver, files }, x.names.map((name) => path.join(x.dir, name)));
    if (r.need.length >= left && r.need[0] === x.id) throw new Error(`The server didn’t keep ${x.id}`);
  }
  return r;
}
