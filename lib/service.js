import { TtlCache } from './cache.js';
import { findNearby } from './nearby.js';
import { buildDestinations, departureTime } from './aggregate.js';
import { fetchNationalRail, DEFAULT_RAIL_DATA_URL } from './providers/nationalrail.js';
import { fetchTransportApiBus, fetchTransportApiTrain } from './providers/transportapi.js';
import { fetchTflArrivals, isLondonStop } from './providers/tfl.js';
import { demoNearby, demoDepartures } from './providers/demo.js';

export function loadConfig(env = process.env) {
  const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
  return {
    railDataKey: env.RAIL_DATA_API_KEY || '',
    railDataUrl: env.RAIL_DATA_DEPARTURES_URL || DEFAULT_RAIL_DATA_URL,
    transportApi: env.TRANSPORTAPI_APP_ID && env.TRANSPORTAPI_APP_KEY ? { appId: env.TRANSPORTAPI_APP_ID, appKey: env.TRANSPORTAPI_APP_KEY } : null,
    tflKey: env.TFL_APP_KEY || '',
    overpassUrl: env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter',
    busRadius: num(env.SEARCH_RADIUS_METRES, 600),
    stationRadius: num(env.STATION_RADIUS_METRES, 2000),
    demo: env.DEMO_MODE === '1' || env.DEMO_MODE === 'true',
  };
}

/** What the server can do with the keys it has, for the UI's status line. */
export function capabilities(cfg) {
  return {
    demo: cfg.demo,
    trains: cfg.railDataKey ? 'National Rail' : cfg.transportApi ? 'TransportAPI' : null,
    buses: cfg.transportApi ? 'TransportAPI (+ TfL in London)' : 'TfL (London only)',
  };
}

const nearbyCache = new TtlCache();
const boardCache = new TtlCache();

export async function getDepartures(cfg, lat, lon, { demo = false, now = new Date() } = {}) {
  const useDemo = demo || cfg.demo;
  const warnings = [];

  let nearby;
  if (useDemo) {
    nearby = demoNearby(lat, lon);
  } else {
    // Round to ~100 m so people walking around reuse the same lookup.
    const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    nearby = await nearbyCache.getOrSet(key, 15 * 60000, () =>
      findNearby(lat, lon, { overpassUrl: cfg.overpassUrl, busRadius: cfg.busRadius, stationRadius: cfg.stationRadius }),
    );
  }

  const stops = [...nearby.stations, ...nearby.busStops];
  if (!useDemo) {
    if (nearby.stations.length && !cfg.railDataKey && !cfg.transportApi) {
      warnings.push('Train times need RAIL_DATA_API_KEY (or TransportAPI keys). See the README.');
    }
    if (nearby.busStops.some((s) => !isLondonStop(s.atco)) && !cfg.transportApi) {
      warnings.push('Bus times outside London need TRANSPORTAPI_APP_ID and TRANSPORTAPI_APP_KEY. See the README.');
    }
  }

  const results = await Promise.allSettled(
    stops.map((stop) => {
      if (useDemo) return Promise.resolve(demoDepartures(stop, now));
      const loader = pickLoader(cfg, stop);
      if (!loader) return Promise.resolve(null);
      return boardCache.getOrSet(`${stop.type}:${stop.id}`, 45000, loader);
    }),
  );

  const withDepartures = stops.map((stop, i) => {
    const r = results[i];
    if (r.status === 'rejected') return { ...stop, departures: [], error: String(r.reason?.message ?? r.reason) };
    if (r.value == null) return { ...stop, departures: [], unsupported: true };
    const departures = r.value
      .filter((d) => departureTime(d) >= new Date(now.getTime() - 60000) || d.status === 'cancelled')
      .sort((a, b) => departureTime(a) - departureTime(b));
    return { ...stop, departures };
  });

  const failures = withDepartures.filter((s) => s.error);
  if (failures.length) warnings.push(`Couldn't load live times for ${failures.map((s) => s.name).join(', ')}.`);

  return {
    generatedAt: now.toISOString(),
    location: { lat, lon },
    demo: useDemo,
    stops: withDepartures,
    destinations: buildDestinations(withDepartures, now),
    warnings,
  };
}

function pickLoader(cfg, stop) {
  if (stop.type === 'rail') {
    if (cfg.railDataKey) return () => fetchNationalRail(stop, { apiKey: cfg.railDataKey, url: cfg.railDataUrl });
    if (cfg.transportApi) return () => fetchTransportApiTrain(stop, cfg.transportApi);
    return null;
  }
  if (isLondonStop(stop.atco)) return () => fetchTflArrivals(stop, { appKey: cfg.tflKey });
  if (cfg.transportApi) return () => fetchTransportApiBus(stop, cfg.transportApi);
  return null;
}
