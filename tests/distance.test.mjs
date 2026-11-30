import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceKm, formatDistance } from '../lib/places.js';

test('거리 계산: 서울시청 ↔ 강남역 약 8.8km', () => {
  const d = distanceKm(37.5665, 126.978, 37.4979, 127.0276);
  assert.ok(d > 8.5 && d < 9.2, `got ${d}`);
  assert.equal(distanceKm(37.5, 127, 37.5, 127), 0);
  assert.equal(distanceKm(null, 127, 37.5, 127), null);
});

test('거리 표시', () => {
  assert.equal(formatDistance(0.004), '10m');
  assert.equal(formatDistance(0.347), '350m');
  assert.equal(formatDistance(1.234), '1.2km');
  assert.equal(formatDistance(12.6), '13km');
  assert.equal(formatDistance(null), '');
});
