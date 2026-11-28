// National Rail live departures (Darwin) via the Rail Data Marketplace
// "Live Departure Board - with details" REST product. Requires RAIL_DATA_API_KEY.

import { fetchJson } from '../http.js';
import { clockToDate } from '../time.js';

export const DEFAULT_RAIL_DATA_URL =
  'https://api1.raildata.org.uk/1010-live-departure-board-dep1_2/LDBWS/api/20220120/GetDepBoardWithDetails/{crs}';

export async function fetchNationalRail(station, { apiKey, url = DEFAULT_RAIL_DATA_URL, numRows = 15, timeWindow = 120 }) {
  const u = new URL(url.replace('{crs}', encodeURIComponent(station.crs)));
  u.searchParams.set('numRows', String(numRows));
  u.searchParams.set('timeWindow', String(timeWindow));
  const json = await fetchJson('National Rail', u, { headers: { 'x-apikey': apiKey } });
  return parseNationalRail(json, station);
}

/** Map an LDBWS GetDepBoardWithDetails response to normalised departures. */
export function parseNationalRail(json, station) {
  const ref = json?.generatedAt ? new Date(json.generatedAt) : new Date();
  const services = [...(json?.trainServices ?? []), ...(json?.busServices ?? [])];
  const out = [];
  for (const s of services) {
    const scheduled = clockToDate(s.std, ref);
    if (!scheduled) continue;
    const { expected, status, statusText } = interpretEtd(s.etd, s.isCancelled, scheduled, ref);
    const destinations = (s.destination ?? []).map((d) => d.locationName).filter(Boolean);
    const callingPoints = [];
    for (const list of s.subsequentCallingPoints ?? []) {
      for (const cp of list.callingPoint ?? []) {
        const st = clockToDate(cp.st, scheduled);
        if (!cp.locationName || !st) continue;
        const et = /^\d{1,2}:\d{2}$/.test(cp.et ?? '') ? clockToDate(cp.et, scheduled) : null;
        callingPoints.push({
          name: cp.locationName,
          crs: cp.crs,
          time: (et ?? st).toISOString(),
          cancelled: Boolean(cp.isCancelled) || /cancel/i.test(cp.et ?? ''),
        });
      }
    }
    out.push({
      mode: s.serviceType === 'bus' ? 'bus' : 'rail',
      source: 'National Rail',
      stopId: station.id,
      stopName: json?.locationName ?? station.name,
      operator: s.operator,
      platform: s.platform,
      destination: destinations.join(' & ') || 'Unknown',
      via: (s.destination ?? []).map((d) => d.via).filter(Boolean).join(', ') || undefined,
      scheduled: scheduled.toISOString(),
      expected: expected?.toISOString() ?? null,
      status,
      statusText,
      callingPoints,
    });
  }
  return out;
}

function interpretEtd(etd, isCancelled, scheduled, ref) {
  const text = String(etd ?? '').trim();
  if (isCancelled || /cancel/i.test(text)) return { expected: null, status: 'cancelled', statusText: 'Cancelled' };
  if (/on time/i.test(text)) return { expected: scheduled, status: 'on-time', statusText: 'On time' };
  if (/^\d{1,2}:\d{2}$/.test(text)) {
    const expected = clockToDate(text, ref);
    const late = Math.round((expected - scheduled) / 60000);
    return { expected, status: late > 0 ? 'late' : 'on-time', statusText: late > 0 ? `Exp ${text}` : 'On time' };
  }
  if (/delay/i.test(text)) return { expected: null, status: 'delayed', statusText: 'Delayed' };
  return { expected: null, status: 'unknown', statusText: text || 'No report' };
}
