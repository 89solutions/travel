// UK feeds give clock times like "14:05" in UK local time (GMT or BST).
// These helpers turn them into real instants so departures from different
// feeds can be sorted together.

const TZ = 'Europe/London';

const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** London calendar date and time for an instant. */
export function londonParts(date) {
  const out = {};
  for (const p of partsFormatter.formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out; // { year, month, day, hour, minute }
}

/** Offset of London from UTC in minutes at a given instant (0 or 60). */
export function londonOffsetMinutes(date) {
  const p = londonParts(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  const truncated = Math.floor(date.getTime() / 60000) * 60000;
  return Math.round((asUtc - truncated) / 60000);
}

/** Instant for a London wall-clock date and time. */
export function londonWallTime(year, month, day, hour, minute) {
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute));
  const offset = londonOffsetMinutes(guess);
  const candidate = new Date(guess.getTime() - offset * 60000);
  // Re-check the offset at the candidate in case we crossed a clock change.
  const offset2 = londonOffsetMinutes(candidate);
  return offset2 === offset ? candidate : new Date(guess.getTime() - offset2 * 60000);
}

/**
 * Turn "HH:MM" into an instant near `ref`. A time more than 6 hours before
 * `ref` is taken to be tomorrow (e.g. a 00:10 service seen at 23:50), and a
 * time more than 18 hours after is taken to be yesterday.
 */
export function clockToDate(hhmm, ref = new Date()) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm ?? '').trim());
  if (!m) return null;
  const p = londonParts(ref);
  let d = londonWallTime(p.year, p.month, p.day, Number(m[1]), Number(m[2]));
  const diff = d.getTime() - ref.getTime();
  const H = 3600000;
  if (diff < -6 * H) d = new Date(d.getTime() + 24 * H);
  else if (diff > 18 * H) d = new Date(d.getTime() - 24 * H);
  return d;
}

/** Instant from a "YYYY-MM-DD" date and "HH:MM" London time. */
export function dateAndClockToDate(ymd, hhmm) {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd ?? ''));
  const tm = /^(\d{1,2}):(\d{2})/.exec(String(hhmm ?? ''));
  if (!dm || !tm) return null;
  return londonWallTime(Number(dm[1]), Number(dm[2]), Number(dm[3]), Number(tm[1]), Number(tm[2]));
}
