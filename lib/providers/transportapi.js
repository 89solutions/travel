// TransportAPI (https://developer.transportapi.com): live bus departures for any
// NaPTAN stop in Great Britain, plus live train departures used as a fallback
// when no Rail Data Marketplace key is set. Requires TRANSPORTAPI_APP_ID/KEY.

import { fetchJson } from '../http.js';
import { clockToDate, dateAndClockToDate } from '../time.js';

const BASE = 'https://transportapi.com/v3/uk';

function authParams(u, { appId, appKey }) {
  u.searchParams.set('app_id', appId);
  u.searchParams.set('app_key', appKey);
}

export async function fetchTransportApiBus(stop, creds, { limit = 12 } = {}) {
  const u = new URL(`${BASE}/bus/stop/${encodeURIComponent(stop.atco)}/live.json`);
  authParams(u, creds);
  u.searchParams.set('group', 'no');
  u.searchParams.set('nextbuses', 'yes');
  u.searchParams.set('limit', String(limit));
  const json = await fetchJson('TransportAPI', u);
  return parseTransportApiBus(json, stop);
}

export function parseTransportApiBus(json, stop, now = new Date()) {
  const all = json?.departures?.all ?? Object.values(json?.departures ?? {}).flat();
  const out = [];
  for (const d of all) {
    const scheduled = d.date ? dateAndClockToDate(d.date, d.aimed_departure_time) : clockToDate(d.aimed_departure_time, now);
    if (!scheduled) continue;
    const expected = d.expected_departure_time
      ? d.expected_departure_date
        ? dateAndClockToDate(d.expected_departure_date, d.expected_departure_time)
        : clockToDate(d.expected_departure_time, scheduled)
      : null;
    const late = expected ? Math.round((expected - scheduled) / 60000) : 0;
    out.push({
      mode: 'bus',
      source: 'TransportAPI',
      stopId: stop.id,
      stopName: json?.name ?? stop.name,
      line: d.line_name ?? d.line,
      operator: d.operator_name ?? d.operator,
      destination: d.direction ?? 'Unknown',
      scheduled: scheduled.toISOString(),
      expected: expected?.toISOString() ?? null,
      status: expected ? (late > 1 ? 'late' : 'on-time') : 'scheduled',
      statusText: expected ? (late > 1 ? `Exp ${d.expected_departure_time}` : 'Live') : 'Timetabled',
      callingPoints: [],
    });
  }
  return out;
}

export async function fetchTransportApiTrain(station, creds) {
  const u = new URL(`${BASE}/train/station/${encodeURIComponent(station.crs)}/live.json`);
  authParams(u, creds);
  u.searchParams.set('darwin', 'true');
  u.searchParams.set('train_status', 'passenger');
  const json = await fetchJson('TransportAPI', u);
  return parseTransportApiTrain(json, station);
}

export function parseTransportApiTrain(json, station, now = new Date()) {
  const ref = json?.request_time ? new Date(json.request_time) : now;
  const out = [];
  for (const d of json?.departures?.all ?? []) {
    const scheduled = clockToDate(d.aimed_departure_time, ref);
    if (!scheduled) continue;
    const status = String(d.status ?? '').toUpperCase();
    const expected = d.expected_departure_time ? clockToDate(d.expected_departure_time, scheduled) : null;
    const cancelled = status === 'CANCELLED';
    out.push({
      mode: 'rail',
      source: 'TransportAPI',
      stopId: station.id,
      stopName: json?.station_name ?? station.name,
      operator: d.operator_name,
      platform: d.platform ?? undefined,
      destination: d.destination_name ?? 'Unknown',
      scheduled: scheduled.toISOString(),
      expected: cancelled ? null : expected?.toISOString() ?? null,
      status: cancelled ? 'cancelled' : status === 'LATE' ? 'late' : status === 'ON TIME' || status === 'EARLY' ? 'on-time' : 'unknown',
      statusText: cancelled ? 'Cancelled' : status === 'LATE' && d.expected_departure_time ? `Exp ${d.expected_departure_time}` : titleCase(status) || 'No report',
      callingPoints: [],
    });
  }
  return out;
}

const titleCase = (s) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
