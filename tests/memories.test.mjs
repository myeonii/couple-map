import test from 'node:test';
import assert from 'node:assert/strict';
import { visitsOrLegacy, buildTimeline, timelineYears, inYear, groupByMonth, summarize, monthLabel } from '../lib/memories.js';

const places = [
  { id: 'p1', name: '성수 감자탕', theme: 'food', region_sido: '서울', region_sigungu: '성동구', status: 'visited', visited_on: '2026-11-02', rating: 4.5, review: '맛있다', created_at: '2026-01-01T00:00:00Z' },
  { id: 'p2', name: '블루보틀', theme: 'cafe', region_sido: '서울', region_sigungu: '성동구', status: 'visited', created_at: '2026-01-01T00:00:00Z' },
  { id: 'p3', name: '해운대', theme: 'fun', region_sido: '부산', region_sigungu: '해운대구', status: 'want', created_at: '2026-01-01T00:00:00Z' },
];
const visits = [
  { id: 'v1', place_id: 'p1', visited_on: '2026-11-02', rating: '4.5', review: '맛있다', created_at: '2026-11-02T10:00:00Z' },
  { id: 'v2', place_id: 'p1', visited_on: '2025-12-24', rating: '3.0', review: null, created_at: '2025-12-24T10:00:00Z' },
  { id: 'v3', place_id: 'p2', visited_on: '2026-11-20', rating: null, review: null, created_at: '2026-11-20T10:00:00Z' },
  { id: 'v4', place_id: 'gone', visited_on: '2026-10-01', rating: '5', created_at: '2026-10-01T10:00:00Z' }, // 지운 장소
  { id: 'v5', place_id: 'p2', visited_on: null, rating: null, created_at: '2026-06-01T10:00:00Z' },
];
const wishes = [
  { id: 'w1', content: '한강 피크닉', done: true, done_on: '2026-11-10', updated_at: '2026-11-10T00:00:00Z' },
  { id: 'w2', content: '스카이다이빙', done: false, done_on: null, updated_at: '2026-11-10T00:00:00Z' },
  { id: 'w3', content: '등산', done: true, done_on: null, updated_at: '2026-09-03T05:00:00Z' }, // 날짜 없으면 고친 날
];
const bookings = [
  { id: 'b1', title: '뮤지컬', used: true, starts_on: '2026-11-15', ends_on: null, created_at: '2026-10-01T00:00:00Z' },
  { id: 'b2', title: '콘서트', used: false, starts_on: '2026-12-25', created_at: '2026-10-01T00:00:00Z' },
];

test('타임라인: 세 종류를 최근 순으로, 지운 장소·안 한 위시·안 쓴 티켓은 빼고, 날짜 없는 건 맨 뒤', () => {
  const t = buildTimeline({ visits, places, wishes, bookings });
  assert.deepEqual(t.map((i) => i.key), ['v-v3', 'b-b1', 'w-w1', 'v-v1', 'w-w3', 'v-v2', 'v-v5']);
  assert.equal(t.find((i) => i.key === 'v-v1').rating, 4.5); // 문자열 별점을 숫자로
  assert.equal(t.find((i) => i.key === 'w-w3').date, '2026-09-03');
});

test('visits 테이블이 없으면 다녀온 장소 요약 칸을 한 번 방문으로', () => {
  const v = visitsOrLegacy(null, places);
  assert.deepEqual(v.map((x) => x.place_id), ['p1', 'p2']);
  assert.equal(visitsOrLegacy(visits, places), visits);
});

test('연도 고르기·월별 묶기', () => {
  const t = buildTimeline({ visits, places, wishes, bookings });
  assert.deepEqual(timelineYears(t), ['2026', '2025']);
  assert.equal(inYear(t, '2025').length, 1);
  assert.equal(inYear(t, 'all').length, t.length);
  const g = groupByMonth(inYear(t, 'all'));
  assert.deepEqual(g.map((x) => [x.month, x.items.length]), [['2026-11', 4], ['2026-09', 1], ['2025-12', 1], [null, 1]]);
});

test('요약: 곳·번·테마·동네·별점 최고', () => {
  const s = summarize(inYear(buildTimeline({ visits, places, wishes, bookings }), '2026'));
  assert.equal(s.places, 2);
  assert.equal(s.visits, 2);
  assert.equal(s.wishes, 2);
  assert.equal(s.tickets, 1);
  assert.equal(s.topArea.name, '서울 성동구');
  assert.equal(s.best.place.id, 'p1');
  assert.equal(s.best.rating, 4.5);
});

test('요약: 한 번 간 동네는 자주 간 동네로 안 침, 아무것도 없으면 비어 있음', () => {
  const s = summarize(inYear(buildTimeline({ visits, places, wishes, bookings }), '2025'));
  assert.equal(s.topArea, null);
  assert.equal(s.topTheme.theme, 'food');
  const e = summarize([]);
  assert.equal(e.places, 0);
  assert.equal(e.best, null);
  assert.equal(e.topTheme, null);
});

test('월 이름: 올해면 월만', () => {
  assert.equal(monthLabel('2026-11', '2026'), '11월');
  assert.equal(monthLabel('2025-03', '2026'), '2025년 3월');
  assert.equal(monthLabel(null, '2026'), '날짜 없음');
});
