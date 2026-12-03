import test from 'node:test';
import assert from 'node:assert/strict';
import { searchPlaces } from '../lib/places.js';

const list = [
  { id: 'a', name: '블루보틀 성수', address: '서울 성동구 아차산로 7', region_sido: '서울', region_sigungu: '성동구', memo: '' },
  { id: 'b', name: '성수 감자탕', address: '서울 성동구 성수이로 1', region_sido: '서울', region_sigungu: '성동구', memo: '24시간' },
  { id: 'c', name: '카페 온화', address: '부산 해운대구', region_sido: '부산', region_sigungu: '해운대구', memo: '블루베리 케이크' },
  { id: 'd', name: 'Blue Moon', address: null, region_sido: null, region_sigungu: null, memo: null },
];
const ids = (r) => r.map((p) => p.id);

test('빈 검색어면 아무것도 안 돌려줌', () => {
  assert.deepEqual(searchPlaces(list, ''), []);
  assert.deepEqual(searchPlaces(list, '   '), []);
});

test('이름으로 시작하는 곳 → 이름에 든 곳 → 주소·메모에만 든 곳 순', () => {
  // 성수: b는 이름이 '성수'로 시작, a는 이름에 들어 있음, 나머지는 없음
  assert.deepEqual(ids(searchPlaces(list, '성수')), ['b', 'a']);
  // 블루: a 이름 시작, c는 메모에만
  assert.deepEqual(ids(searchPlaces(list, '블루')), ['a', 'c']);
});

test('띄어쓰기·대소문자 무시', () => {
  assert.deepEqual(ids(searchPlaces(list, 'bluemoon')), ['d']);
  assert.deepEqual(ids(searchPlaces(list, '블루보틀성수')), ['a']);
});

test('여러 낱말은 모두 들어 있어야 함 (지역 + 이름)', () => {
  assert.deepEqual(ids(searchPlaces(list, '부산 카페')), ['c']);
  assert.deepEqual(ids(searchPlaces(list, '부산 감자탕')), []);
});

test('주소·메모가 비어 있어도 괜찮음', () => {
  assert.deepEqual(ids(searchPlaces(list, '24시간')), ['b']);
});
