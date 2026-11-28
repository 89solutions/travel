// Turns per-stop departures into "places you can get to", ordered by the
// soonest departure you can still walk to in time.

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function departureTime(d) {
  return new Date(d.expected ?? d.scheduled);
}

/**
 * @param stops  stops with { id, name, walkMinutes, departures: [...] }
 * @param now    current time
 * @param maxOptionsPerDestination  how many upcoming options to keep for each place
 */
export function buildDestinations(stops, now = new Date(), { maxOptionsPerDestination = 3 } = {}) {
  const groups = new Map();

  for (const stop of stops) {
    const originNames = new Set([norm(stop.name)]);
    for (const d of stop.departures ?? []) {
      if (d.status === 'cancelled') continue;
      originNames.add(norm(d.stopName));
      const leaves = departureTime(d);
      const minsAway = (leaves - now) / 60000;
      if (minsAway < -1) continue; // already gone

      const base = {
        mode: d.mode,
        line: d.line,
        operator: d.operator,
        platform: d.platform,
        source: d.source,
        status: d.status,
        statusText: d.statusText,
        departs: leaves.toISOString(),
        scheduled: d.scheduled,
        from: { id: stop.id, name: d.stopName ?? stop.name, indicator: stop.indicator, walkMinutes: stop.walkMinutes, distance: stop.distance },
        finalDestination: d.destination,
        canMakeIt: minsAway >= (stop.walkMinutes ?? 0),
      };

      const reachable = [];
      for (const cp of d.callingPoints ?? []) {
        if (!cp.cancelled) reachable.push({ name: cp.name, crs: cp.crs, arrives: cp.time, direct: false });
      }
      const last = reachable.at(-1);
      if (!last || norm(last.name) !== norm(d.destination)) {
        reachable.push({ name: d.destination, arrives: null, direct: true });
      } else {
        last.direct = true;
      }

      for (const place of reachable) {
        const key = norm(place.name);
        if (!key || originNames.has(key)) continue;
        if (!groups.has(key)) groups.set(key, { name: place.name, crs: place.crs, modes: new Set(), options: [] });
        const g = groups.get(key);
        g.modes.add(d.mode);
        g.options.push({ ...base, arrives: place.arrives ?? null, isFinalStop: place.direct });
      }
    }
  }

  const destinations = [];
  for (const g of groups.values()) {
    // One option per stop+departure (a place can appear twice if two stations serve it).
    const seen = new Set();
    const options = g.options
      .sort(compareOptions)
      .filter((o) => {
        const k = `${o.from.id}|${o.departs}|${o.line ?? ''}|${o.finalDestination}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, maxOptionsPerDestination);
    if (!options.length) continue;
    destinations.push({ name: g.name, crs: g.crs, modes: [...g.modes].sort(), next: options[0], options });
  }

  destinations.sort((a, b) => compareOptions(a.next, b.next) || a.name.localeCompare(b.name));
  return destinations;
}

// Departures you can reach on foot come first, then by departure time,
// then by arrival time where known.
function compareOptions(a, b) {
  return (
    Number(!a.canMakeIt) - Number(!b.canMakeIt) ||
    Date.parse(a.departs) - Date.parse(b.departs) ||
    (a.arrives ? Date.parse(a.arrives) : Infinity) - (b.arrives ? Date.parse(b.arrives) : Infinity) ||
    0
  );
}
