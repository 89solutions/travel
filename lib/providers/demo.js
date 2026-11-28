// Generated sample data so the app can be tried without any API keys
// (DEMO_MODE=1, or ?demo=1 on the API). Times are relative to now; stop
// names are made up and placed around the requested point.

import { walkingMinutes } from '../geo.js';

const RAIL_ROUTES = [
  { dest: 'London Kings Cross', operator: 'Demo Rail', stops: ['Hitchin', 'Stevenage', 'Finsbury Park', 'London Kings Cross'], every: 20, offset: 3 },
  { dest: 'Cambridge', operator: 'Demo Rail', stops: ['Royston', 'Foxton', 'Cambridge'], every: 30, offset: 11 },
  { dest: 'Peterborough', operator: 'Demo Northern', stops: ['Huntingdon', 'Peterborough'], every: 60, offset: 25 },
];
const BUS_ROUTES = [
  { line: '7', dest: 'City Centre', every: 10, offset: 2 },
  { line: '12', dest: 'Hospital', every: 15, offset: 6 },
  { line: 'X5', dest: 'Airport', every: 30, offset: 14 },
  { line: '33', dest: 'Retail Park', every: 20, offset: 9 },
];

export function demoNearby(lat, lon) {
  const at = (dLat, dLon, distance) => ({ lat: lat + dLat, lon: lon + dLon, distance, walkMinutes: walkingMinutes(distance) });
  return {
    stations: [{ type: 'rail', id: 'DMO', crs: 'DMO', name: 'Demo Central', ...at(0.006, 0.004, 820) }],
    busStops: [
      { type: 'bus', id: 'demo-bus-a', atco: 'demo-bus-a', name: 'High Street', indicator: 'Stop A', ...at(0.0008, 0.0006, 110) },
      { type: 'bus', id: 'demo-bus-b', atco: 'demo-bus-b', name: 'High Street', indicator: 'Stop B', ...at(0.0009, -0.0007, 140) },
    ],
  };
}

function upcoming(now, every, offset, count) {
  const mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  const base = new Date(now);
  base.setUTCSeconds(0, 0);
  let first = offset - (mins % every);
  while (first < 0) first += every;
  return Array.from({ length: count }, (_, i) => new Date(base.getTime() + (first + i * every) * 60000));
}

export function demoDepartures(stop, now = new Date()) {
  const out = [];
  if (stop.type === 'rail') {
    RAIL_ROUTES.forEach((r, ri) => {
      upcoming(now, r.every, r.offset, 3).forEach((t, i) => {
        const late = (ri + i) % 4 === 1 ? 4 : 0;
        const cancelled = ri === 2 && i === 1;
        let at = t.getTime() + late * 60000;
        out.push({
          mode: 'rail', source: 'Demo', stopId: stop.id, stopName: stop.name,
          operator: r.operator, platform: String(1 + ri),
          destination: r.dest,
          scheduled: t.toISOString(),
          expected: cancelled ? null : new Date(at).toISOString(),
          status: cancelled ? 'cancelled' : late ? 'late' : 'on-time',
          statusText: cancelled ? 'Cancelled' : late ? `${late} min late` : 'On time',
          callingPoints: r.stops.map((name) => ({ name, time: new Date((at += 9 * 60000)).toISOString() })),
        });
      });
    });
  } else {
    const routes = stop.indicator === 'Stop A' ? BUS_ROUTES.slice(0, 2) : BUS_ROUTES.slice(2);
    for (const r of routes) {
      for (const t of upcoming(now, r.every, r.offset, 3)) {
        out.push({
          mode: 'bus', source: 'Demo', stopId: stop.id, stopName: stop.name, line: r.line, operator: 'Demo Buses',
          destination: r.dest, scheduled: t.toISOString(), expected: t.toISOString(),
          status: 'on-time', statusText: 'Live', callingPoints: [],
        });
      }
    }
  }
  return out.sort((a, b) => Date.parse(a.expected ?? a.scheduled) - Date.parse(b.expected ?? b.scheduled));
}
