// Keeps what Charcha makes in the owner's Google Drive. Two ways: Google's own sign-in (keys in .env; Charcha can then only
// see files it put there itself), or a folder on this laptop that Google Drive already syncs (DRIVE_DIR).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PORT } from './paths.mjs';
import { load, save } from './store.mjs';

const env = (k) => process.env[k]?.trim() || undefined;
const ACCOUNTS = () => env('GOOGLE_ACCOUNTS') ?? 'https://accounts.google.com', OAUTH = () => env('GOOGLE_OAUTH') ?? 'https://oauth2.googleapis.com', API = () => env('GOOGLE_API') ?? 'https://www.googleapis.com';
const FOLDER = 'application/vnd.google-apps.folder', ROOT_NAME = 'Charcha';
const MIME = { '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.txt': 'text/plain' };

export const folder = () => { const d = env('DRIVE_DIR'); return d && fs.existsSync(d) ? d : null; };
export const hasKeys = () => Boolean(env('GOOGLE_CLIENT_ID') && env('GOOGLE_CLIENT_SECRET'));
export const connected = () => Boolean(folder() || (hasKeys() && load('google', {}).refresh));
/** What the app shows: how it's connected and what has been kept. */
export const status = () => ({ folder: folder(), keys: hasKeys(), connected: connected(), kept: Object.keys(load('drive', {}).items ?? {}).length, link: folder() ? null : load('drive', {}).root ? `https://drive.google.com/drive/folders/${load('drive', {}).root}` : null });

/* ------------------------------ signing in ------------------------------ */

const back = () => `http://127.0.0.1:${PORT}/google`;
let asked = null;
/** Where the owner says yes to Google, in their own browser. */
export function signIn() {
  if (!hasKeys()) throw new Error('Google’s keys aren’t in .env yet');
  const verifier = crypto.randomBytes(48).toString('base64url');
  asked = { state: crypto.randomBytes(16).toString('hex'), verifier };
  const q = new URLSearchParams({ client_id: env('GOOGLE_CLIENT_ID'), redirect_uri: back(), response_type: 'code', scope: 'https://www.googleapis.com/auth/drive.file', access_type: 'offline', prompt: 'consent', state: asked.state, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
  return `${ACCOUNTS()}/o/oauth2/v2/auth?${q}`;
}
/** Google's answer, brought back by the browser. */
export async function finish({ code, state, error }) {
  if (error) throw new Error(error === 'access_denied' ? 'Not allowed' : error);
  if (!asked || state !== asked.state || !code) throw new Error('That sign-in is out of date. Try again');
  const { verifier } = asked;
  asked = null;
  const r = await fetch(`${OAUTH()}/token`, { method: 'POST', body: new URLSearchParams({ client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET'), code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: back() }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.refresh_token) throw new Error(j.error_description ?? j.error ?? 'Google didn’t answer');
  save('google', { refresh: j.refresh_token });
  access = { token: j.access_token, until: Date.now() + (j.expires_in - 90) * 1000 };
}
export function disconnect() { save('google', {}); save('drive', {}); access = null; }
let access = null;
async function token() {
  if (access && access.until > Date.now()) return access.token;
  const { refresh } = load('google', {});
  if (!refresh) throw new Error('Google Drive isn’t connected');
  const r = await fetch(`${OAUTH()}/token`, { method: 'POST', body: new URLSearchParams({ client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET'), refresh_token: refresh, grant_type: 'refresh_token' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (j.error === 'invalid_grant') { save('google', {}); throw new Error('Google Drive was disconnected. Connect it again'); }
    throw new Error(j.error_description ?? 'Google didn’t answer');
  }
  access = { token: j.access_token, until: Date.now() + (j.expires_in - 90) * 1000 };
  return access.token;
}

/* ------------------------------ Drive ------------------------------ */

async function call(method, at, { body, headers = {}, raw = false } = {}) {
  const r = await fetch(at.startsWith('http') ? at : `${API()}${at}`, { method, headers: { authorization: `Bearer ${await token()}`, ...headers }, body, ...(body && typeof body === 'object' && !(body instanceof Buffer) ? { duplex: 'half' } : {}) });
  if (raw) return r;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error?.message ?? `Google Drive: ${r.status}`), { status: r.status });
  return j;
}
const json = (o) => ({ body: Buffer.from(JSON.stringify(o)), headers: { 'content-type': 'application/json; charset=UTF-8' } });
const makeFolder = async (name, parent) => (await call('POST', '/drive/v3/files?fields=id', json({ name, mimeType: FOLDER, ...(parent ? { parents: [parent] } : {}) }))).id;
/** A folder by its path, made if it isn't there. Remembered, and made again if the owner deleted it. */
async function folderAt(names) {
  const book = load('drive', {});
  book.folders ??= {};
  let parent = null, key = '';
  for (const n of names) {
    key += `/${n}`;
    let id = book.folders[key];
    if (id) { const f = await call('GET', `/drive/v3/files/${id}?fields=id,trashed`).catch((e) => (e.status === 404 ? null : Promise.reject(e))); if (!f || f.trashed) id = null; }
    if (!id) { id = await makeFolder(n, parent); book.folders[key] = id; if (names.length && key === `/${ROOT_NAME}`) book.root = id; save('drive', { ...load('drive', {}), folders: book.folders, root: book.folders[`/${ROOT_NAME}`] }); }
    parent = id;
  }
  return parent;
}
/** Puts a file in a folder, in one go that can carry a reel. Replaces it if it was put there before. */
async function put(file, name, parent, id) {
  const size = fs.statSync(file).size, type = MIME[path.extname(name)] ?? 'application/octet-stream';
  const start = (u, m, meta) => call(m, u, { ...json(meta), headers: { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': type, 'x-upload-content-length': String(size) }, raw: true });
  let r = id ? await start(`/upload/drive/v3/files/${id}?uploadType=resumable&fields=id`, 'PATCH', { name }) : null;
  if (!r || r.status === 404) r = await start('/upload/drive/v3/files?uploadType=resumable&fields=id', 'POST', { name, parents: [parent] });
  const to = r.headers.get('location');
  if (!r.ok || !to) throw new Error(`Google Drive: ${r.status}${r.status === 403 ? ' (is it full?)' : ''}`);
  const done = await fetch(to, { method: 'PUT', headers: { 'content-length': String(size), 'content-type': type }, body: fs.readFileSync(file) });
  const j = await done.json().catch(() => ({}));
  if (!done.ok) throw new Error(j.error?.message ?? `Google Drive: ${done.status}`);
  return j.id ?? id;
}

/* ------------------------------ keeping ------------------------------ */

const safe = (s) => String(s).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
/** Charcha / 2026-11 / 2026-11-24 19.30 reel – Guess the price – Glitch */
export const placeOf = (it) => [ROOT_NAME, it.date.slice(0, 7), safe(`${it.date} ${it.time.replace(':', '.')} ${it.kind} – ${it.name}${it.style ? ` – ${it.style}` : ''}`)];
let line = Promise.resolve();
/** Keeps one item's files. it: { id, date, time, kind, name, style, stamp }; files: paths. Skips what is already there. */
export function keep(it, files) {
  const job = async () => {
    const book = load('drive', {}), had = book.items?.[it.id];
    if (had?.stamp === it.stamp && had.n === files.length) return false;
    const at = placeOf(it);
    if (folder()) {
      const dir = path.join(folder(), ...at);
      fs.mkdirSync(dir, { recursive: true });
      for (const f of files) fs.copyFileSync(f, path.join(dir, path.basename(f)));
      save('drive', { ...load('drive', {}), items: { ...load('drive', {}).items, [it.id]: { stamp: it.stamp, n: files.length } } });
      return true;
    }
    const parent = await folderAt(at), ids = { ...(had?.ids ?? {}) };
    for (const f of files) ids[path.basename(f)] = await put(f, path.basename(f), parent, had?.parent === parent ? ids[path.basename(f)] : undefined);
    const now = load('drive', {});
    save('drive', { ...now, items: { ...now.items, [it.id]: { stamp: it.stamp, n: files.length, parent, ids } } });
    return true;
  };
  const p = line.then(job, job);
  line = p.catch(() => {});
  return p;
}
