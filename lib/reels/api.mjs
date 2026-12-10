// The reel pipeline for Charcha's server: the Studio page (web/reels/studio.html) calls these.
// Job files are served at /reeljobs/<job>/... (photos, clips, sheet.jpg).
import path from 'node:path';
import * as J from './jobs.mjs';
import * as A from './agent.mjs';
import { catalog } from './products.mjs';
import { kindOf } from './settings.mjs';
import { factsFrom } from './formats.mjs';

const url = (job, rel) => (rel ? `/reeljobs/${encodeURIComponent(job.id)}/${rel.split(path.sep).join('/')}` : null);
const outUrl = (rel) => (rel ? `/out/${rel.replace(/^out[\\/]/, '').split(path.sep).join('/')}` : null);

/** A job as the page shows it: with file URLs and its next steps. */
function view(job) {
  return {
    ...job,
    summary: J.summary(job),
    tasks: J.tasks(job),
    photoUrl: `/new/${path.basename(job.product.photo)}`,
    sheet: url(job, 'sheet.jpg'),
    preview: job.preview ? { ...job.preview, url: outUrl(job.preview.file) } : null,
    reels: job.reels.map((r) => ({ ...r, url: outUrl(r.file) })),
    shots: job.shots.map((s) => ({ ...s, photo: { ...s.photo, url: url(job, s.photo.file) }, clip: { ...s.clip, url: url(job, s.clip.file) } })),
  };
}

/**
 * POST /api/reels/receive?job=&shot=&what=photo|clip&ext=png|mp4&title=&flowId= with the file as the body:
 * the bridge page (web/reels/bridge.html) sends a finished Flow result straight into its job.
 */
export async function receive(req, res, url) {
  const fs = await import('node:fs'), os = await import('node:os');
  const q = Object.fromEntries(url.searchParams), say = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  try {
    if (!['photo', 'clip'].includes(q.what)) throw new Error('what is photo or clip');
    const ext = /^(png|jpe?g|webp|mp4)$/i.test(q.ext) ? q.ext.toLowerCase() : q.what === 'clip' ? 'mp4' : 'png';
    const job = J.load(q.job);
    if (!job.shots.some((s) => s.id === q.shot)) throw new Error(`No shot ${q.shot}`);
    // from=downloads: Flow's own Download saved the file (clips can't be read from the page); take the first one that
    // lands in Downloads after this request, so two shots in a row never swap files.
    const fromDownloads = q.from === 'downloads', t0 = Number(q.since) || Date.now() - 3000;
    const parts = [];
    let n = 0;
    for await (const c of req) { if ((n += c.length) > 300e6) throw new Error('Too big'); parts.push(c); }
    if (!fromDownloads && n < 1000) throw new Error('Nothing came');
    let tmp = 'newest';
    if (!fromDownloads) { tmp = path.join(os.tmpdir(), `charcha-${Date.now()}-${q.shot}.${ext}`); fs.writeFileSync(tmp, Buffer.concat(parts)); }
    if (q.title || q.flowId) J.record(job, q.shot, q.what, { title: q.title || undefined, flowId: q.flowId || undefined });
    const done = await J.ingest(J.load(q.job), q.shot, q.what, tmp, { after: t0, waitMs: fromDownloads ? 15 * 60000 : undefined });
    if (fromDownloads) n = fs.statSync(path.join(J.dirOf(q.job), done.shots.find((x) => x.id === q.shot)[q.what].file)).size;
    const s = done.shots.find((x) => x.id === q.shot);
    say(200, { shot: s.id, what: q.what, state: s[q.what].state, screen: s[q.what].screen ?? null, file: s[q.what].file, bytes: n });
  } catch (e) {
    say(400, { error: e.message });
  }
}

/**
 * The Charcha extension's addresses, called from the Flow page:
 *   GET  /api/reels/agent/next                 what to do now
 *   POST /api/reels/agent/progress?task=…      { started, text }
 *   POST /api/reels/agent/done?task=…          { project, title, flowId }
 *   POST /api/reels/agent/fail?task=…          { error, stop }
 *   GET  /api/reels/agent/file?job=…&what=product   the product photo, for the upload
 */
export async function agent(req, res, url) {
  const fs = await import('node:fs');
  const say = (code, body) => res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
  const route = `${req.method} ${url.pathname.replace('/api/reels/agent/', '')}`, q = Object.fromEntries(url.searchParams);
  try {
    if (route === 'GET file') {
      const f = A.productFile(q.job), ext = path.extname(f).slice(1).toLowerCase();
      res.writeHead(200, { 'content-type': ext === 'webp' ? 'image/webp' : ext === 'png' ? 'image/png' : 'image/jpeg', 'cache-control': 'no-store' });
      return void fs.createReadStream(f).pipe(res);
    }
    if (route === 'GET next') return say(200, A.next({ tab: q.tab }));
    let body = {};
    if (req.method === 'POST') {
      const parts = [];
      for await (const c of req) parts.push(c);
      const raw = Buffer.concat(parts).toString('utf8');
      body = raw ? JSON.parse(raw) : {};
    }
    if (route === 'POST progress') return say(200, A.progress(q.task, body));
    if (route === 'POST done') return say(200, A.done(q.task, body));
    if (route === 'POST fail') return say(200, A.fail(q.task, body));
    say(404, { error: 'No such step' });
  } catch (e) {
    say(400, { error: e.message });
  }
}

export const reelsApi = {
  // Automatic: plan and make a reel with nobody watching (the Charcha extension does the Flow steps).
  'POST reels/auto': (b) => view(A.start({ productId: b.product, settings: [].concat(b.settings ?? []), format: b.format, cap: b.cap })),
  'GET reels/auto': () => { const j = A.active(); return j ? view(j) : null; },
  'POST reels/auto/resume': (b) => view(A.resume(b.id)),
  'POST reels/auto/stop': (b) => view(A.stop(b.id)),
  'POST reels/auto/cap': (b) => view(A.setCap(b.id, b.cap)),
  'GET reels/settings': () => J.settingsList(),
  'GET reels/formats': () => J.formatsList(),
  'GET reels/models': () => J.MODELS,
  // Products to choose from: search by id, kind or words in the description.
  'GET reels/products': (q) => {
    const words = String(q.q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const all = catalog().filter((p) => p.group === 'new');
    const hits = all.filter((p) => words.every((w) => `${p.id} ${p.name} ${p.category} ${p.text}`.toLowerCase().includes(w)));
    return hits.slice(0, Math.min(60, Number(q.n) || 40)).map((p) => ({ id: p.id, name: p.name, category: p.category, kind: kindOf(p), text: p.text, facts: factsFrom(p), thumb: `/new/${p.id}-s.webp`, photo: `/new/${p.id}.webp` }));
  },
  'GET reels/jobs': () => J.list(),
  'GET reels/job': (q) => view(J.load(q.id)),
  'POST reels/job': (b) => view(J.create({ productId: b.product, settings: [].concat(b.settings ?? []), format: b.format, model: b.model })),
  'POST reels/review': (b) => view(J.review(J.load(b.id), b.shot, b.what ?? 'photo', Boolean(b.ok), { note: b.note, prompt: b.prompt })),
  'POST reels/asset': (b) => { const job = J.load(b.id); job.flow.asset = b.name; return view(J.save(job)); },
  'POST reels/go': (b) => { const job = J.load(b.id); job.go = Boolean(b.go ?? true); return view(J.save(job)); },
  'POST reels/sheet': async (b) => { const job = J.load(b.id); await J.sheet(job); return view(J.load(b.id)); },
  'POST reels/preview': async (b) => { await J.preview(J.load(b.id)); return view(J.load(b.id)); },
  'POST reels/cut': async (b) => { await J.cut(J.load(b.id), { stand: Boolean(b.stand), mute: Boolean(b.mute) }); return view(J.load(b.id)); },
};
