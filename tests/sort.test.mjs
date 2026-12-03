import test from 'node:test';
import assert from 'node:assert/strict';
import { sortPlaces } from '../lib/places.js';

const list = [
  { id: 'a', name: '나무카페', lat: 37.56, lng: 126.92, created_at: '2026-03-01', visited_on: '2026-05-01', rating: 4.5 },
  { id: 'b', name: '가람식당', lat: 37.50, lng: 127.00, created_at: '2026-11-01', visited_on: null, rating: null },
  { id: 'c', name: '다솜바', lat: null, lng: null, created_at: '2026-01-01', visited_on: '2026-10-01', rating: 3 },
];
const ids = (rows) => rows.map((x) => x.p.id);

test('목록 정렬: 가까운순(좌표 없는 곳 맨 뒤)·등록순·이름순', () => {
  const near = sortPlaces(list, 'near', { lat: 37.561, lng: 126.921 });
  assert.deepEqual(ids(near), ['a', 'b', 'c']);
  assert.ok(near[0].d < 1);
  assert.equal(near[2].d, null);
  assert.deepEqual(ids(sortPlaces(list, 'new')), ['b', 'a', 'c']);
  assert.deepEqual(ids(sortPlaces(list, 'old')), ['c', 'a', 'b']);
  assert.deepEqual(ids(sortPlaces(list, 'name')), ['b', 'a', 'c']); // 가 나 다
});

test('목록 정렬: 다녀온 곳은 최근 다녀온 순·별점 높은 순 (없으면 뒤)', () => {
  assert.deepEqual(ids(sortPlaces(list, 'visited')), ['c', 'a', 'b']);
  assert.deepEqual(ids(sortPlaces(list, 'rating')), ['a', 'c', 'b']);
  assert.deepEqual(ids(sortPlaces(list, 'region')), ['a', 'b', 'c']); // 묶기는 화면에서, 순서 그대로
  assert.equal(sortPlaces(list, 'near')[0].d, null); // 위치를 모르면 거리 없음
});
