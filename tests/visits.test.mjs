import test from 'node:test';
import assert from 'node:assert/strict';
import { sortVisits, roundHalf, summarizeVisits, placePatchFrom, groupVisits } from '../lib/visits.js';

const v = (id, visited_on, rating, review, created_at = '2026-01-01T00:00:00Z', place_id = 'p1') =>
  ({ id, place_id, visited_on, rating, review, created_at });

test('최근 방문 먼저, 날짜 없는 건 뒤로', () => {
  const list = [v('a', '2026-05-01'), v('b', null), v('c', '2026-11-20'), v('d', '2026-11-20', null, null, '2026-11-21T00:00:00Z')];
  assert.deepEqual(sortVisits(list).map((x) => x.id), ['d', 'c', 'a', 'b']);
  assert.deepEqual(sortVisits(null), []);
});

test('0.5 단위 반올림', () => {
  assert.equal(roundHalf(4.25), 4.5);
  assert.equal(roundHalf(4.2), 4);
  assert.equal(roundHalf(3.75), 4);
});

test('방문 요약: 횟수·평균·최근 날짜·최근 한줄평', () => {
  const list = [v('a', '2026-05-01', 4, '좋았어'), v('b', '2026-11-20', '5.0', null), v('c', null, null, '날짜 없음')];
  assert.deepEqual(summarizeVisits(list), { count: 3, avg: 4.5, lastOn: '2026-11-20', lastReview: '좋았어' });
  assert.deepEqual(summarizeVisits([]), { count: 0, avg: null, lastOn: null, lastReview: null });
  assert.equal(summarizeVisits([v('a', null, 4), v('b', null, 4.5), v('c', null, 4.5)]).avg, 4.3);
});

test('places 요약 칸: 별점은 평균을 0.1 단위로', () => {
  assert.deepEqual(placePatchFrom([v('a', '2026-05-01', 4), v('b', '2026-06-01', 4.5), v('c', '2026-07-01', 4.5)]),
    { visited_on: '2026-07-01', rating: 4.3, review: null });
  assert.equal(placePatchFrom([v('a', '2026-05-01', 3.8)]).rating, 3.8);
  assert.deepEqual(placePatchFrom([]), { visited_on: null, rating: null, review: null });
});

test('장소별로 묶기', () => {
  const m = groupVisits([v('a', '2026-01-01', null, null, '', 'p1'), v('b', '2026-02-01', null, null, '', 'p2'), v('c', '2026-03-01', null, null, '', 'p1')]);
  assert.deepEqual(m.get('p1').map((x) => x.id), ['c', 'a']);
  assert.deepEqual(m.get('p2').map((x) => x.id), ['b']);
});
