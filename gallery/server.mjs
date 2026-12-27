import http from 'node:http';
import fs from 'node:fs';
import { pipeline } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { collection, openReel } from './library.mjs';

const assets = new Map();
function asset(route, file, type) {
  assets.set(route, { type, body: fs.readFileSync(new URL(file, import.meta.url)) });
}
asset('/', 'index.html', 'text/html; charset=utf-8');
asset('/gallery.css', 'gallery.css', 'text/css');
asset('/gallery.js', 'gallery.js', 'text/javascript');
asset('/display.woff2', '../web/fonts/cormorant-garamond-latin-wght-normal.woff2', 'font/woff2');
asset('/sans.woff2', '../web/fonts/jost-latin-wght-normal.woff2', 'font/woff2');

function range(value, size) {
  if (value === undefined) return [0, size - 1];
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || !(match[1] || match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start <= end ? [start, end] : null;
}

function serve(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
  const parsedUrl = new URL(req.url, 'http://127.0.0.1');
  const route = parsedUrl.pathname;
  if (route === '/favicon.ico') return res.writeHead(204).end();
  if (assets.has(route)) {
    const { type, body } = assets.get(route);
    return res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length }).end(body);
  }
  if (route === '/reels.json') {
    const body = JSON.stringify(collection());
    return res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(body);
  }
  const match = /^\/media\/([^/]+)\.mp4$/.exec(route);
  const reel = match && openReel(match[1]);
  if (!reel) return res.writeHead(404).end();
  const { size, fd, info } = reel;
  const bounds = range(req.headers.range, size);
  res.setHeader('Accept-Ranges', 'bytes');
  if (!bounds) {
    fs.closeSync(fd);
    return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
  }
  if (parsedUrl.searchParams.get('download') === '1') {
    const slug = String(info?.title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    const filename = slug ? `winniee-${slug}-${info.id}.mp4` : `${info.id}.mp4`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  }
  const [start, end] = bounds;
  if (req.headers.range) res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  res.writeHead(req.headers.range ? 206 : 200, {
    'Content-Type': 'video/mp4',
    'Content-Length': end - start + 1,
  });
  if (req.method === 'HEAD') {
    fs.closeSync(fd);
    return res.end();
  }
  pipeline(fs.createReadStream(null, { fd, start, end }), res, () => {});
}

export function galleryServer() {
  return http.createServer((req, res) => {
    try {
      serve(req, res);
    } catch {
      if (res.headersSent) res.destroy();
      else res.writeHead(503).end();
    }
  });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.GALLERY_PORT || 4850);
  galleryServer().listen(port, '127.0.0.1', () =>
    console.log(`Winniee gallery: http://127.0.0.1:${port}/`),
  );
}
