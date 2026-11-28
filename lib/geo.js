const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function distanceMetres(lat1, lon1, lat2, lon2) {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Straight-line distance understates walking, so pad it a little.
const WALK_METRES_PER_MIN = 80;
const ROUTE_FACTOR = 1.3;

export function walkingMinutes(metres) {
  return Math.max(1, Math.round((metres * ROUTE_FACTOR) / WALK_METRES_PER_MIN));
}

/** True if the point is roughly within Great Britain. */
export function inGreatBritain(lat, lon) {
  return lat > 49.8 && lat < 60.95 && lon > -8.7 && lon < 1.9;
}
