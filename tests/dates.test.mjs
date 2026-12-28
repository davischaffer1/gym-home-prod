// Run with Node 22.18+ using node --test tests/dates.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { localDay, streak } from '../src/dates.ts';

process.env.TZ = 'America/Sao_Paulo';

test('late evening sessions stay on the correct local day', () => {
  assert.equal(localDay(new Date('2026-01-01T02:59:00Z')), '2025-12-31');
});

test('streak counts distinct local days across the year boundary', () => {
  const now = new Date(2026, 0, 1, 23, 30);
  const times = [
    new Date(2025, 11, 30, 22).getTime(),
    new Date(2025, 11, 31, 7).getTime(),
    new Date(2025, 11, 31, 23).getTime(),
  ];
  assert.equal(streak(times, now), 2);
  assert.equal(streak([...times, now.getTime()], now), 3);
  assert.equal(streak(times, new Date(2026, 0, 2)), 0);
  assert.equal(streak([], now), 0);
});
