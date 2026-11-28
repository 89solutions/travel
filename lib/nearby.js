// Finds rail stations and bus stops near a point using OpenStreetMap data
// via the Overpass API (free, no key). OSM carries the identifiers the live
// feeds need: CRS codes on stations (ref:crs) and NaPTAN ATCO codes on bus
// stops (naptan:AtcoCode).

import { fetchJson } from './http.js';
import { distanceMetres, walkingMinutes } from './geo.js';

export function buildOverpassQuery(lat, lon, stationRadius, busRadius) {
  const s = `around:${stationRadius},${lat},${lon}`;
  const b = `around:${busRadius},${lat},${lon}`;
  return `[out:json][timeout:15];
(
  nwr(${s})["railway"~"^(station|halt)$"]["ref:crs"];
  nwr(${s})["public_transport"="station"]["ref:crs"];
  node(${b})["highway"="bus_stop"]["naptan:AtcoCode"];
  node(${b})["public_transport"="platform"]["bus"="yes"]["naptan:AtcoCode"];
);
out center tags;`;
}

/** Turn an Overpass response into sorted, de-duplicated stations and bus stops. */
export function parseOverpass(json, lat, lon) {
  const stations = new Map();
  const stops = new Map();
  for (const el of json?.elements ?? []) {
    const t = el.tags ?? {};
    const elLat = el.lat ?? el.center?.lat;
    const elLon = el.lon ?? el.center?.lon;
    if (elLat == null || elLon == null) continue;
    const distance = Math.round(distanceMetres(lat, lon, elLat, elLon));
    const base = { lat: elLat, lon: elLon, distance, walkMinutes: walkingMinutes(distance) };

    const crs = t['ref:crs']?.split(';')[0]?.trim().toUpperCase();
    if (crs && /^[A-Z]{3}$/.test(crs)) {
      const prev = stations.get(crs);
      if (!prev || prev.distance > distance) {
        stations.set(crs, { ...base, type: 'rail', id: crs, crs, name: t.name ?? crs });
      }
      continue;
    }

    const atco = t['naptan:AtcoCode']?.trim();
    if (atco) {
      const prev = stops.get(atco);
      if (!prev || prev.distance > distance) {
        const indicator = t['naptan:Indicator'] || t['local_ref'] || '';
        stops.set(atco, {
          ...base,
          type: 'bus',
          id: atco,
          atco,
          name: t.name ?? t['naptan:CommonName'] ?? 'Bus stop',
          indicator,
          towards: t['naptan:Bearing'] ? bearingLabel(t['naptan:Bearing']) : undefined,
        });
      }
    }
  }
  const byDistance = (a, b) => a.distance - b.distance;
  return {
    stations: [...stations.values()].sort(byDistance),
    busStops: [...stops.values()].sort(byDistance),
  };
}

const BEARINGS = { N: 'north', NE: 'north-east', E: 'east', SE: 'south-east', S: 'south', SW: 'south-west', W: 'west', NW: 'north-west' };
function bearingLabel(b) {
  const label = BEARINGS[String(b).toUpperCase()];
  return label ? `heading ${label}` : undefined;
}

export async function findNearby(lat, lon, opts) {
  const {
    overpassUrl = 'https://overpass-api.de/api/interpreter',
    stationRadius = 2000,
    busRadius = 600,
    maxStations = 3,
    maxBusStops = 8,
  } = opts ?? {};
  const query = buildOverpassQuery(lat, lon, stationRadius, busRadius);
  const json = await fetchJson('OpenStreetMap', overpassUrl, {
    method: 'POST',
    body: new URLSearchParams({ data: query }),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    timeoutMs: 20000,
  });
  const { stations, busStops } = parseOverpass(json, lat, lon);
  return { stations: stations.slice(0, maxStations), busStops: busStops.slice(0, maxBusStops) };
}
