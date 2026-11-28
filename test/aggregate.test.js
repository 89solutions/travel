import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildDestinations } from '../lib/aggregate.js';
import { parseNationalRail } from '../lib/providers/nationalrail.js';
import { getDepartures, loadConfig } from '../lib/service.js';

const ldbws = JSON.parse(readFileSync(new URL('./fixtures/ldbws.json', import.meta.url)));

test('destinations include calling points, skip cancellations and sort by departure', () => {
  const station = { id: 'SVG', crs: 'SVG', name: 'Stevenage', type: 'rail', walkMinutes: 5, distance: 300 };
  const now = new Date('2026-07-14T22:40:00Z'); // 23:40 BST
  const stops = [{ ...station, departures: parseNationalRail(ldbws, station) }];
  const dests = buildDestinations(stops, now);
  const names = dests.map((d) => d.name);
  assert.deepEqual(names, ['Knebworth', 'Finsbury Park', 'London Kings Cross', 'Peterborough', 'Hitchin']);
  assert.ok(!names.includes('Cambridge'), 'cancelled service is not offered');
  assert.equal(dests.find((d) => d.name === 'Finsbury Park').next.finalDestination, 'London Kings Cross');
  assert.equal(dests.find((d) => d.name === 'London Kings Cross').next.isFinalStop, true);
});

test('departures you cannot walk to in time sort after ones you can', () => {
  const now = new Date('2026-01-10T09:00:00Z');
  const mk = (stopWalk, mins, dest) => ({
    id: `s${stopWalk}`, name: `Stop ${stopWalk}`, walkMinutes: stopWalk,
    departures: [{ mode: 'bus', destination: dest, scheduled: new Date(now.getTime() + mins * 60000).toISOString(), expected: null, status: 'scheduled', callingPoints: [] }],
  });
  const dests = buildDestinations([mk(10, 3, 'Town'), mk(2, 6, 'Town')], now);
  assert.equal(dests.length, 1);
  assert.equal(dests[0].next.from.id, 's2');
  assert.equal(dests[0].options[1].canMakeIt, false);
});

test('demo mode returns destinations without any keys', async () => {
  const cfg = loadConfig({ DEMO_MODE: '1' });
  const out = await getDepartures(cfg, 51.5, -0.12);
  assert.ok(out.demo);
  assert.ok(out.destinations.length > 5);
  const times = out.destinations.map((d) => Date.parse(d.next.departs));
  const reachable = out.destinations.filter((d) => d.next.canMakeIt).map((d) => Date.parse(d.next.departs));
  assert.deepEqual(reachable, [...reachable].sort((a, b) => a - b));
  assert.equal(times.length, out.destinations.length);
});
