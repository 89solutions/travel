import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, capabilities, getDepartures } from './lib/service.js';
import { geocode } from './lib/geocode.js';
import { inGreatBritain } from './lib/geo.js';

const PUBLIC_DIR = fileURLToPath(new URL('./public/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
};

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function serveStatic(res, pathname) {
  const rel = normalize(decodeURIComponent(pathname === '/' ? '/index.html' : pathname)).replace(/^([/\\])+/, '');
  if (rel.startsWith('..')) return sendJson(res, 404, { error: 'Not found' });
  try {
    const body = await readFile(join(PUBLIC_DIR, rel));
    res.writeHead(200, { 'content-type': TYPES[extname(rel)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
}

// When a proxy forwards https://example.com/travel/... without removing
// "/travel", set BASE_PATH=/travel so routes still match.
function stripBasePath(pathname, basePath) {
  const base = (basePath ?? '').replace(/\/+$/, '');
  if (base && (pathname === base || pathname.startsWith(`${base}/`))) return pathname.slice(base.length) || '/';
  return pathname;
}

export function createServer(cfg = loadConfig(), { basePath = process.env.BASE_PATH } = {}) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    url.pathname = stripBasePath(url.pathname, basePath);
    try {
      if (url.pathname === '/api/config') {
        return sendJson(res, 200, capabilities(cfg));
      }
      if (url.pathname === '/api/departures') {
        const lat = Number(url.searchParams.get('lat'));
        const lon = Number(url.searchParams.get('lon'));
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return sendJson(res, 400, { error: 'lat and lon are required' });
        const demo = url.searchParams.get('demo') === '1';
        if (!demo && !cfg.demo && !inGreatBritain(lat, lon)) {
          return sendJson(res, 422, { error: 'That location is outside Great Britain, so there are no UK departures to show. Try demo mode.' });
        }
        return sendJson(res, 200, await getDepartures(cfg, lat, lon, { demo }));
      }
      if (url.pathname === '/api/geocode') {
        const place = await geocode(url.searchParams.get('q'));
        return place ? sendJson(res, 200, place) : sendJson(res, 404, { error: 'No matching UK postcode or place' });
      }
      if (url.pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'Not found' });
      return serveStatic(res, url.pathname);
    } catch (err) {
      console.error(err);
      return sendJson(res, 502, { error: err.message ?? 'Something went wrong' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cfg = loadConfig();
  const port = Number(process.env.PORT) || 3000;
  createServer(cfg).listen(port, () => {
    const caps = capabilities(cfg);
    console.log(`Nearby departures running at http://localhost:${port}`);
    console.log(`  demo mode: ${caps.demo ? 'on' : 'off'}  trains: ${caps.trains ?? 'no key'}  buses: ${caps.buses}`);
  });
}
