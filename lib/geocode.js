// Manual location search for when GPS is unavailable or refused, using
// postcodes.io (free, no key): full postcodes, outcodes, or place names.

import { fetchJson, UpstreamError } from './http.js';

const BASE = 'https://api.postcodes.io';
const FULL_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const OUTCODE = /^[A-Z]{1,2}\d[A-Z\d]?$/i;

export async function geocode(q) {
  const query = String(q ?? '').trim();
  if (!query) return null;
  try {
    if (FULL_POSTCODE.test(query)) {
      const j = await fetchJson('postcodes.io', `${BASE}/postcodes/${encodeURIComponent(query)}`);
      const r = j?.result;
      return r?.latitude != null ? { lat: r.latitude, lon: r.longitude, label: r.postcode } : null;
    }
    if (OUTCODE.test(query)) {
      const j = await fetchJson('postcodes.io', `${BASE}/outcodes/${encodeURIComponent(query)}`);
      const r = j?.result;
      return r?.latitude != null ? { lat: r.latitude, lon: r.longitude, label: r.outcode } : null;
    }
    const j = await fetchJson('postcodes.io', `${BASE}/places?q=${encodeURIComponent(query)}&limit=1`);
    const r = j?.result?.[0];
    return r ? { lat: r.latitude, lon: r.longitude, label: [r.name_1, r.county_unitary ?? r.region].filter(Boolean).join(', ') } : null;
  } catch (err) {
    if (err instanceof UpstreamError && err.status === 404) return null;
    throw err;
  }
}
