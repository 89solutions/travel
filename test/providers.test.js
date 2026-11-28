import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseNationalRail } from '../lib/providers/nationalrail.js';
import { parseTransportApiBus } from '../lib/providers/transportapi.js';
import { parseTflArrivals, isLondonStop } from '../lib/providers/tfl.js';
import { parseOverpass } from '../lib/nearby.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

test('National Rail board maps statuses, platforms and calling points', () => {
  const deps = parseNationalRail(fixture('ldbws.json'), { id: 'SVG', crs: 'SVG', name: 'Stevenage' });
  assert.equal(deps.length, 4);
  const [kgx, pbo, cbg, hit] = deps;
  assert.equal(kgx.destination, 'London Kings Cross');
  assert.equal(kgx.status, 'on-time');
  assert.equal(kgx.platform, '4');
  assert.equal(kgx.scheduled, '2026-07-14T22:52:00.000Z');
  assert.deepEqual(kgx.callingPoints.map((c) => c.name), ['Knebworth', 'Finsbury Park', 'London Kings Cross']);
  // Finsbury Park is after midnight and running 2 min late.
  assert.equal(kgx.callingPoints[1].time, '2026-07-14T23:22:00.000Z');
  assert.equal(pbo.status, 'late');
  assert.equal(pbo.expected, '2026-07-14T22:58:00.000Z');
  assert.equal(cbg.status, 'cancelled');
  assert.equal(cbg.scheduled, '2026-07-14T23:05:00.000Z');
  assert.equal(hit.status, 'delayed');
  assert.equal(hit.expected, null);
});

test('TransportAPI bus departures use live estimates when present', () => {
  const deps = parseTransportApiBus(fixture('transportapi-bus.json'), { id: '1000000001', atco: '1000000001', name: 'Bus Station' });
  assert.equal(deps[0].line, '100');
  assert.equal(deps[0].status, 'late');
  assert.equal(deps[0].expected, '2026-01-10T09:19:00.000Z');
  assert.equal(deps[1].status, 'scheduled');
  assert.equal(deps[1].expected, null);
});

test('TfL arrivals', () => {
  assert.ok(isLondonStop('490000254W'));
  assert.ok(!isLondonStop('1000000001'));
  const deps = parseTflArrivals(fixture('tfl.json'), { id: '490000254W', atco: '490000254W', name: "King's Cross" });
  assert.equal(deps.length, 2);
  assert.equal(deps[0].platform, 'W');
  assert.equal(deps[1].platform, undefined);
});

test('Overpass results are de-duplicated and need codes', () => {
  const { stations, busStops } = parseOverpass(fixture('overpass.json'), 51.902, -0.205);
  assert.equal(stations.length, 1);
  assert.equal(stations[0].crs, 'SVG');
  assert.equal(busStops.length, 1);
  assert.equal(busStops[0].indicator, 'Stand 3');
  assert.equal(busStops[0].towards, 'heading north');
  assert.ok(busStops[0].walkMinutes >= 1);
});
