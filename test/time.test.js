import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockToDate, dateAndClockToDate, londonOffsetMinutes } from '../lib/time.js';

test('London offset is 0 in winter and 60 in summer', () => {
  assert.equal(londonOffsetMinutes(new Date('2026-01-15T12:00:00Z')), 0);
  assert.equal(londonOffsetMinutes(new Date('2026-07-15T12:00:00Z')), 60);
});

test('clock times are read as UK local time', () => {
  const ref = new Date('2026-07-15T08:00:00Z'); // 09:00 BST
  assert.equal(clockToDate('09:30', ref).toISOString(), '2026-07-15T08:30:00.000Z');
  const winter = new Date('2026-01-15T09:00:00Z');
  assert.equal(clockToDate('09:30', winter).toISOString(), '2026-01-15T09:30:00.000Z');
});

test('times just after midnight roll over to the next day', () => {
  const ref = new Date('2026-01-15T23:50:00Z');
  assert.equal(clockToDate('00:10', ref).toISOString(), '2026-01-16T00:10:00.000Z');
  // A time a little in the past stays today.
  assert.equal(clockToDate('23:45', ref).toISOString(), '2026-01-15T23:45:00.000Z');
});

test('date + clock across a clock change', () => {
  assert.equal(dateAndClockToDate('2026-03-28', '12:00').toISOString(), '2026-03-28T12:00:00.000Z');
  assert.equal(dateAndClockToDate('2026-03-30', '12:00').toISOString(), '2026-03-30T11:00:00.000Z');
});

test('bad input returns null', () => {
  assert.equal(clockToDate('Delayed'), null);
  assert.equal(dateAndClockToDate('', '10:00'), null);
});
