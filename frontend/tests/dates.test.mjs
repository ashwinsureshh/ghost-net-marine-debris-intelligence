import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, formatDateShort } from '../src/lib/utils.ts';

// Run under a zone far from UTC so a local-time reading cannot pass by accident.
process.env.TZ = 'Asia/Kolkata';

test('zone-less and +00:00 observation times are both shown in UTC', () => {
  // A Sentinel-2 acquisition (exported without a zone) and a GFW SAR hour
  // (exported with +00:00) from the same Gonave day, 5 h 36 min apart.
  const optical = formatDate('2021-01-06T15:36:21.024000');
  const radar = formatDate('2021-01-06T10:00:00+00:00');
  // Locale decides 12/24 h and "PM"/"pm"; the clock reading must be UTC.
  assert.match(optical, /15:36|03:36\s?pm/i);
  assert.match(radar, /10:00/);
  assert.doesNotMatch(radar, /03:30|15:30/); // what IST rendering produced
  assert.ok(optical.endsWith(' UTC') && radar.endsWith(' UTC'));
});

test('a zone-less midnight window bound stays on its UTC calendar day', () => {
  assert.match(formatDateShort('2020-10-01T00:00:00'), /Oct.*01.*2020|01.*Oct.*2020/);
  assert.match(formatDateShort('2021-02-01'), /Feb.*01.*2021|01.*Feb.*2021/);
});

test('missing or unparseable times render as a dash', () => {
  assert.equal(formatDate(null), '—');
  assert.equal(formatDate('not a date'), '—');
  assert.equal(formatDateShort(undefined), '—');
});
