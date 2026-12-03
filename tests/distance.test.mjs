import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceKm, formatDistance, nearbyPlaces } from '../lib/places.js';

const me = { lat: 37.5665, lng: 126.978 }; // 서울시청
const P = (id, lat, lng) => ({ id, lat, lng });

test('내 근처: 반경 안이 충분하면 반경 안만 가까운 순', () => {
  const list = [
    P('far', 35.1796, 129.0756),     // 부산
    P('b', 37.5700, 126.9830),       // 약 0.6km
    P('a', 37.5670, 126.9785),       // 약 0.07km
    P('c', 37.5600, 126.9900),       // 약 1.3km
    P('nocoord', null, null),
  ];
  assert.deepEqual(nearbyPlaces(me, list).map((p) => p.id), ['a', 'b', 'c']);
});

test('내 근처: 반경 안이 모자라면 가장 가까운 min곳', () => {
  const list = [P('busan', 35.1796, 129.0756), P('near', 37.567, 126.9785), P('gangnam', 37.4979, 127.0276), P('jeju', 33.4996, 126.5312)];
  assert.deepEqual(nearbyPlaces(me, list).map((p) => p.id), ['near', 'gangnam', 'busan']);
});

test('내 근처: 최대 개수, 위치·장소 없음', () => {
  const many = Array.from({ length: 15 }, (_, i) => P(`p${i}`, 37.5665 + i * 0.001, 126.978));
  assert.equal(nearbyPlaces(me, many).length, 10);
  assert.deepEqual(nearbyPlaces(null, many), []);
  assert.deepEqual(nearbyPlaces(me, []), []);
});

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

test('내 근처 가고싶은 곳: 다녀온 곳·좌표 없는 곳 빼고 가까운 순', async () => {
  const { nearestWant } = await import('../lib/places.js');
  const me = { lat: 37.55, lng: 126.92 };
  const list = [
    { id: 'far', status: 'want', lat: 37.60, lng: 126.92 },
    { id: 'near', status: 'want', lat: 37.551, lng: 126.92 },
    { id: 'visited', status: 'visited', lat: 37.5501, lng: 126.92 },
    { id: 'nocoord', status: 'want', lat: null, lng: null },
  ];
  assert.deepEqual(nearestWant(me, list).map((x) => x.p.id), ['near']); // far는 약 5.6km라 3km 밖
  assert.deepEqual(nearestWant(me, list, 10, 10).map((x) => x.p.id), ['near', 'far']);
  assert.equal(nearestWant(me, list, 1, 10).length, 1);
  assert.deepEqual(nearestWant(null, list), []);
  // 타지: 3km 안에 3곳이 안 되면 멀어도 가까운 순으로
  assert.deepEqual(nearestWant(me, list, 10, 3, 3).map((x) => x.p.id), ['near', 'far']);
  assert.deepEqual(nearestWant(me, list, 10, 3, 1).map((x) => x.p.id), ['near']); // 1곳이면 충분
});

test('고른 것을 맨 앞으로: 나머지 순서는 그대로', async () => {
  const { pinFirst } = await import('../lib/places.js');
  const list = ['a', 'b', 'c', 'd'];
  assert.deepEqual(pinFirst(list, (x) => x === 'c'), ['c', 'a', 'b', 'd']);
  assert.deepEqual(pinFirst(list, (x) => x === 'a'), list); // 이미 맨 앞
  assert.deepEqual(pinFirst(list, (x) => x === 'z'), list); // 없으면 그대로
  assert.deepEqual(list, ['a', 'b', 'c', 'd']);             // 원래 배열은 안 바뀜
});
