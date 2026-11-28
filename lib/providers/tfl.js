// Transport for London Unified API: live bus arrivals for London stops
// (NaPTAN ATCO codes starting 490). Works without a key; TFL_APP_KEY is optional.

import { fetchJson } from '../http.js';

export const isLondonStop = (atco) => /^490/.test(atco ?? '');

export async function fetchTflArrivals(stop, { appKey } = {}) {
  const u = new URL(`https://api.tfl.gov.uk/StopPoint/${encodeURIComponent(stop.atco)}/Arrivals`);
  if (appKey) u.searchParams.set('app_key', appKey);
  const json = await fetchJson('TfL', u);
  return parseTflArrivals(json, stop);
}

export function parseTflArrivals(json, stop) {
  if (!Array.isArray(json)) return [];
  return json
    .filter((a) => a.expectedArrival && (a.modeName ?? 'bus') === 'bus')
    .map((a) => ({
      mode: 'bus',
      source: 'TfL',
      stopId: stop.id,
      stopName: a.stationName ?? stop.name,
      line: a.lineName,
      operator: 'TfL',
      platform: a.platformName && a.platformName !== 'null' ? a.platformName : undefined,
      destination: a.destinationName ?? a.towards ?? 'Unknown',
      scheduled: new Date(a.expectedArrival).toISOString(),
      expected: new Date(a.expectedArrival).toISOString(),
      status: 'on-time',
      statusText: 'Live',
      callingPoints: [],
    }));
}
