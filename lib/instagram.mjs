// Publishing with Meta's official Instagram API (Instagram Login). Off until IG_ACCESS_TOKEN and a
// public place for the files (PAGES_DIR, PAGES_URL) are in .env. Nothing here runs by itself except
// autopilot, which the owner switches on. The server that posts at set times (lib/poster) uses it too: it uploads
// early (begin, join), and only makes the post public at its time (release).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const VERSION = 'v27.0';
const GRAPH = () => process.env.IG_GRAPH ?? 'https://graph.instagram.com';
const TOKEN = () => process.env.IG_ACCESS_TOKEN;
export const hasToken = () => Boolean(TOKEN());
export const hasHost = () => Boolean(process.env.PAGES_DIR && process.env.PAGES_URL && fs.existsSync(process.env.PAGES_DIR));
export const canPublish = () => hasToken() && hasHost();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wait = { step: 10000, tries: 90 };
export const setWait = (w) => (wait = w);

/** said: Instagram answered and refused. Without it, the answer never came, so what was asked may have happened. */
const refused = (json, status) => Object.assign(new Error(`Instagram: ${json.error?.message ?? status}`), { said: status < 500, code: json.error?.code });

async function api(endpoint, params = {}, method = 'POST') {
  const body = new URLSearchParams({ ...params, access_token: TOKEN() });
  const url = `${GRAPH()}/${VERSION}/${endpoint}`, signal = AbortSignal.timeout(60000);
  const res = method === 'GET' ? await fetch(`${url}?${body}`, { signal }) : await fetch(url, { method, body, signal });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw refused(json, res.status);
  return json;
}

/** The connected account, or why it isn't. */
export async function account() {
  if (!hasToken()) return null;
  return api('me', { fields: 'user_id,username,account_type,followers_count,media_count' }, 'GET');
}

/** Keeps a token good for another 60 days: { access_token, expires_in }. */
export async function renew() {
  const res = await fetch(`${GRAPH()}/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: TOKEN() })}`, { signal: AbortSignal.timeout(60000) });
  const json = await res.json().catch(() => ({}));
  if (!json.access_token) throw refused(json, res.status);
  return json;
}

/** How an upload is doing: IN_PROGRESS, FINISHED, PUBLISHED, ERROR or EXPIRED (a day after it began). */
export const progress = (id) => api(id, { fields: 'status_code,status' }, 'GET');

async function finished(id) {
  for (let i = 0; i < wait.tries; i++) {
    const s = await progress(id);
    if (s.status_code === 'FINISHED') return;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram: ${s.status ?? s.status_code}`);
    await sleep(wait.step);
  }
  throw new Error('Instagram took too long to process it');
}

/* ------------------------------ hosting ------------------------------ */

const git = (args) => new Promise((ok, no) => {
  const c = spawn('git', args, { cwd: process.env.PAGES_DIR, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let out = '';
  c.stdout.on('data', (d) => (out += d));
  c.stderr.on('data', (d) => (out += d));
  c.on('close', (code) => (code === 0 ? ok(out.trim()) : no(new Error(`git ${args[0]}: ${out.trim().split('\n').pop()}`))));
});

/** Puts files where Meta can fetch them (social/charcha/<id>/ in the public site repo) and waits until they're up. */
export async function host(id, dir, files) {
  const rel = `social/charcha/${id}`;
  const to = path.join(process.env.PAGES_DIR, rel);
  fs.mkdirSync(to, { recursive: true });
  for (const f of files) fs.copyFileSync(path.join(dir, f), path.join(to, f));
  await git(['add', '--', rel]);
  const changed = await git(['status', '--porcelain', '--', rel]);
  if (changed) await git(['commit', '-m', `Social media: ${id}`, '--', rel]);
  await git(['push']);
  const base = `${process.env.PAGES_URL.replace(/\/$/, '')}/${rel}`;
  for (const f of files) {
    for (let i = 0; ; i++) {
      const res = await fetch(`${base}/${f}`, { method: 'HEAD' }).catch(() => null);
      if (res?.ok) break;
      if (i >= wait.tries) throw new Error('The public files didn’t appear');
      await sleep(wait.step);
    }
  }
  return Object.fromEntries(files.map((f) => [f, `${base}/${f}`]));
}

/** Removes older social/charcha/<id> folders from PAGES_DIR so GitHub Pages does not bloat over time. */
export async function pruneHosted(keepCount = 5) {
  if (!hasHost()) return 0;
  const root = path.join(process.env.PAGES_DIR, 'social/charcha');
  if (!fs.existsSync(root)) return 0;
  const dirs = fs
    .readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const full = path.join(root, d.name);
      return { name: d.name, full, mtime: fs.statSync(full).mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);

  const stale = dirs.slice(Math.max(1, Number(keepCount) || 5));
  if (!stale.length) return 0;
  for (const d of stale) fs.rmSync(d.full, { recursive: true, force: true });
  const rels = stale.map((d) => `social/charcha/${d.name}`);
  await git(['add', '-A', '--', ...rels]);
  const changed = await git(['status', '--porcelain', '--', 'social/charcha']);
  if (changed) {
    await git(['commit', '-m', `Prune ${stale.length} older hosted social reel(s)`, '--', 'social/charcha']);
    await git(['push']);
  }
  return stale.length;
}

/* ------------------------------ publishing ------------------------------ */

const label = (spec) => (spec.ai ? { is_ai_generated: 'true' } : {});
const create = (user, params) => api(`${user}/media`, params).then((r) => r.id);

/** Uploads an item. Nothing is public yet. Returns { container }, or { children } when several pictures have to be joined. */
export async function begin({ user, spec, files, urls }) {
  if (spec.kind === 'reel') return { container: await create(user, { media_type: 'REELS', video_url: urls['reel.mp4'], ...(urls['cover.jpg'] ? { cover_url: urls['cover.jpg'] } : {}), caption: spec.caption, share_to_feed: 'true', ...label(spec) }) };
  if (spec.kind === 'story') return { container: await create(user, { media_type: 'STORIES', image_url: urls[files[0]], ...label(spec) }) };
  if (files.length === 1) return { container: await create(user, { image_url: urls[files[0]], caption: spec.caption, alt_text: spec.alt[0].slice(0, 1000), ...label(spec) }) };
  const children = [];
  for (const [i, f] of files.entries()) children.push(await create(user, { image_url: urls[f], is_carousel_item: 'true', alt_text: (spec.alt[i] ?? '').slice(0, 1000) }));
  return { children };
}
/** Joins uploaded pictures into one post. Still not public. Returns the container. */
export const join = ({ user, spec, children }) => create(user, { media_type: 'CAROUSEL', children: children.join(','), caption: spec.caption, ...label(spec) });

/** Makes a finished upload public. Returns the post's id. */
export const release = (user, container) => api(`${user}/media_publish`, { creation_id: container }).then((r) => r.id);
export const link = (id) => api(id, { fields: 'permalink' }, 'GET').then((r) => r.permalink ?? null, () => null);
/** The newest posts, to find one whose answer got lost. */
export const newest = (user) => api(`${user}/media`, { fields: 'id,caption,permalink,timestamp', limit: 5 }, 'GET').then((r) => r.data ?? []);

/** Publishes a made item now. spec: from formats.build; urls: public addresses by file name. Returns { id, permalink }. */
export async function publish({ spec, files, urls }) {
  const me = await account();
  const user = process.env.IG_USER_ID || me.user_id;
  let { container, children } = await begin({ user, spec, files, urls });
  if (children) {
    for (const c of children) await finished(c);
    container = await join({ user, spec, children });
  }
  await finished(container);
  const id = await release(user, container);
  return { id, permalink: await link(id) };
}
