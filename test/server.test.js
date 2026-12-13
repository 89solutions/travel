import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.js';
import { loadConfig } from '../lib/service.js';

async function withServer(opts, fn) {
  const server = createServer(loadConfig({ DEMO_MODE: '1' }), opts);
  await new Promise((r) => server.listen(0, r));
  try {
    await fn(`http://localhost:${server.address().port}`);
  } finally {
    server.close();
  }
}

test('API answers at the root', () =>
  withServer({ basePath: '' }, async (base) => {
    const res = await fetch(`${base}/api/departures?lat=51.5&lon=-0.1`);
    assert.equal(res.status, 200);
    assert.ok((await res.json()).destinations.length);
  }));

test('API and page answer under BASE_PATH', () =>
  withServer({ basePath: '/travel' }, async (base) => {
    const api = await fetch(`${base}/travel/api/departures?lat=51.5&lon=-0.1`);
    assert.equal(api.status, 200);
    assert.match(api.headers.get('content-type'), /json/);
    const page = await fetch(`${base}/travel/`);
    assert.match(await page.text(), /Where next\?/);
    const css = await fetch(`${base}/travel/styles.css`);
    assert.equal(css.status, 200);
  }));

test('unknown API routes return JSON, not HTML', () =>
  withServer({ basePath: '' }, async (base) => {
    const res = await fetch(`${base}/api/nope`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type'), /json/);
  }));
