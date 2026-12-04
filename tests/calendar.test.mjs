import test from 'node:test';
import assert from 'node:assert/strict';
import {
  monthGrid, shiftMonth, addDays, weekday, holidayName, isRestDay, cycleKind, weekdayKind, fillPattern, personSlot, planLinks, nextBothOff, bothOffDays, dayRuns,
} from '../lib/calendar.js';

test('달력 칸: 2026년 12월은 11/29(일)부터 5주', () => {
  const g = monthGrid(2026, 12);
  assert.equal(g.length, 35);
  assert.equal(g[0].ymd, '2026-11-29');
  assert.equal(g[0].inMonth, false);
  assert.equal(g[2].ymd, '2026-12-01');
  assert.equal(g[2].inMonth, true);
  assert.equal(g[34].ymd, '2027-01-02');
});

test('달력 칸: 6주가 필요한 달 (2026년 8월: 1일이 토요일)', () => {
  assert.equal(monthGrid(2026, 8).length, 42);
});

test('달 이동과 날짜 더하기', () => {
  assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth(2026, 1, -1), { year: 2025, month: 12 });
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(weekday('2026-12-25'), 5); // 금
});

test('공휴일과 쉬는 날', () => {
  assert.equal(holidayName('2026-12-25'), '성탄절');
  assert.equal(holidayName('2026-10-05'), '대체공휴일');
  assert.equal(holidayName('2026-12-24'), null);
  assert.equal(isRestDay('2026-12-26'), true);  // 토
  assert.equal(isRestDay('2026-12-25'), true);  // 공휴일
  assert.equal(isRestDay('2026-12-24'), false); // 평일
  assert.equal(weekdayKind('2026-12-27'), 'off');
  assert.equal(weekdayKind('2026-12-28'), 'work');
});

test('3일씩 모닝·비·야간·비: 보내 준 2026년 12월 근무표와 같음', () => {
  const anchor = '2026-12-09'; // 모닝 첫날
  const expect = {
    '2026-11-29': 'morning', '2026-11-30': 'off', '2026-12-02': 'off',
    '2026-12-03': 'night', '2026-12-05': 'night', '2026-12-06': 'off', '2026-12-08': 'off',
    '2026-12-09': 'morning', '2026-12-11': 'morning', '2026-12-12': 'off',
    '2026-12-15': 'night', '2026-12-17': 'night', '2026-12-18': 'off', '2026-12-20': 'off',
    '2026-12-21': 'morning', '2026-12-23': 'morning', '2026-12-24': 'off', '2026-12-26': 'off',
    '2026-12-27': 'night', '2026-12-29': 'night', '2026-12-30': 'off', '2027-01-01': 'off', '2027-01-02': 'morning',
  };
  for (const [d, k] of Object.entries(expect)) assert.equal(cycleKind(anchor, d), k, d);
});

test('패턴으로 채우기', () => {
  const rows = fillPattern('cycle', '2026-12-01', 5, '2026-12-09');
  assert.deepEqual(rows.map((r) => r.kind), ['off', 'off', 'night', 'night', 'night']);
  assert.equal(fillPattern('weekday', '2026-12-25', 4, null).map((r) => r.kind).join(), 'off,off,off,work');
});

test('휴가도 쉬는 날로 침', async () => {
  const { isOffKind, SHIFT_KINDS } = await import('../lib/calendar.js');
  assert.equal(SHIFT_KINDS.vacation.label, '휴가');
  assert.equal(isOffKind('vacation'), true);
  assert.equal(isOffKind('off'), true);
  assert.equal(isOffKind('morning'), false);
  assert.equal(isOffKind(undefined), false);
});

test('근무표에서 원래 패턴(기준일) 찾기: 대근·휴가가 섞여 있어도', async () => {
  const { inferCycleAnchor, fillPattern, cycleKind } = await import('../lib/calendar.js');
  const rows = fillPattern('cycle', '2026-11-29', 35, '2026-12-09');
  rows[1].kind = 'sub_morning';  // 11/30 원래 비인데 대근
  rows[6].kind = 'vacation';     // 12/5 야간인데 휴가
  const a = inferCycleAnchor(rows);
  assert.equal(cycleKind(a, '2026-11-30'), 'off');
  assert.equal(cycleKind(a, '2026-12-05'), 'night');
  assert.equal(cycleKind(a, '2026-12-09'), 'morning');
  assert.equal(inferCycleAnchor(rows.slice(0, 3)), null); // 너무 적으면 모름
  // 평일 근무 패턴은 주기가 아니라서 못 찾음
  assert.equal(inferCycleAnchor(fillPattern('weekday', '2026-12-01', 31).map((r) => ({ ...r, kind: r.kind === 'work' ? 'morning' : r.kind }))), null);
});

test('personSlot: 누가 보든 같은 사람은 같은 색 번호', () => {
  assert.equal(personSlot(['b', 'a'], 'a'), 0);
  assert.equal(personSlot(['a', 'b'], 'b'), 1);
  assert.equal(personSlot(['b', 'a'], 'b'), 1);
  assert.equal(personSlot(['a', 'b'], 'zz'), 0); // 모르는 사람은 0
});

test('planLinks: 예전 한 개 칸과 여러 개 칸을 합쳐 중복 없이', () => {
  assert.deepEqual(planLinks({ place_id: 'p1', wish_id: null }), { placeIds: ['p1'], wishIds: [] });
  assert.deepEqual(planLinks({ place_id: 'p1', place_ids: ['p1', 'p2'], wish_ids: ['w1', 'w2'] }),
    { placeIds: ['p1', 'p2'], wishIds: ['w1', 'w2'] });
  assert.deepEqual(planLinks({}), { placeIds: [], wishIds: [] });
});

test('nextBothOff: 둘 다 쉬는 가장 가까운 날', () => {
  // 2026-12-01(화)부터. A는 교대(근무표), B는 평일 근무
  const shifts = [
    { day: '2026-12-01', user_id: 'A', kind: 'off' },      // B는 화요일 근무
    { day: '2026-12-05', user_id: 'A', kind: 'morning' },  // 토요일인데 A 근무
    { day: '2026-12-06', user_id: 'A', kind: 'vacation' }, // 일요일, A 휴가 → 둘 다 쉼
  ];
  assert.equal(nextBothOff(shifts, ['A', 'B'], ['A'], '2026-12-01'), '2026-12-06');
  // B가 화요일에 휴가면 첫날
  assert.equal(nextBothOff([...shifts, { day: '2026-12-01', user_id: 'B', kind: 'vacation' }], ['A', 'B'], ['A'], '2026-12-01'), '2026-12-01');
  // 교대 근무 기록이 없으면 못 찾음
  assert.equal(nextBothOff([], ['A', 'B'], ['A'], '2026-12-01', 10), null);
});

test('dayRuns: 이어지는 날짜끼리 묶음 (달 넘어가도)', () => {
  assert.deepEqual(dayRuns(['2027-02-03', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-01']).map((r) => [r.from, r.to]),
    [['2026-12-31', '2027-01-02'], ['2027-02-03', '2027-02-03']]);
  assert.deepEqual(dayRuns([]), []);
});

test('bothOffDays: 기간 안 둘 다 쉬는 날 모두 (교대 근무 칸이 없는 날은 안 셈)', () => {
  const shifts = [
    { day: '2026-12-01', user_id: 'A', kind: 'off' },      // 화: B 근무
    { day: '2026-12-05', user_id: 'A', kind: 'off' },      // 토: 둘 다 쉼
    { day: '2026-12-06', user_id: 'A', kind: 'vacation' }, // 일: 둘 다 쉼
  ];
  assert.deepEqual(bothOffDays(shifts, ['A', 'B'], ['A'], '2026-12-01', '2026-12-07'), ['2026-12-05', '2026-12-06']);
  assert.deepEqual(bothOffDays(shifts, ['A'], ['A'], '2026-12-01', '2026-12-07'), []); // 혼자면 없음
});

test('rangeDays: 기간 날짜 목록', async () => {
  const { rangeDays } = await import('../lib/calendar.js');
  assert.deepEqual(rangeDays('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(rangeDays('2026-12-05', ''), ['2026-12-05']);
  assert.deepEqual(rangeDays('2026-12-05', '2026-12-01'), ['2026-12-05']);
  assert.equal(rangeDays('2026-01-01', '2026-12-31', 14).length, 14);
});

test('groupProposals: 한 번에 보낸 날짜들을 한 제안으로', async () => {
  const { groupProposals } = await import('../lib/calendar.js');
  const at = '2026-12-04T10:00:00Z';
  const g = groupProposals([
    { id: 'b', day: '2026-12-06', title: '공주여행', created_by: 'u1', created_at: at },
    { id: 'a', day: '2026-12-05', title: '공주여행', created_by: 'u1', created_at: at },
    { id: 'c', day: '2026-12-01', title: '피크닉', created_by: 'u2', created_at: at },
    { id: 'd', day: '2026-12-07', title: '공주여행', created_by: 'u1', created_at: '2026-12-04T11:00:00Z' },
  ]);
  assert.equal(g.length, 3);
  assert.deepEqual([g[0].title, g[0].from, g[0].to], ['피크닉', '2026-12-01', '2026-12-01']);
  assert.deepEqual([g[1].from, g[1].to, g[1].ids.sort(), g[1].first.id], ['2026-12-05', '2026-12-06', ['a', 'b'], 'a']);
  assert.equal(g[2].from, '2026-12-07');
});

test('해본 위시: 해본 날·기간 안에만 캘린더에', async () => {
  const { doneWishOn } = await import('../lib/calendar.js');
  const one = { done: true, done_on: '2026-12-05' };
  assert.equal(doneWishOn(one, '2026-12-05'), true);
  assert.equal(doneWishOn(one, '2026-12-06'), false);
  const trip = { done: true, done_on: '2026-12-05', done_until: '2026-12-07' };
  assert.equal(doneWishOn(trip, '2026-12-04'), false);
  assert.equal(doneWishOn(trip, '2026-12-06'), true);
  assert.equal(doneWishOn(trip, '2026-12-07'), true);
  assert.equal(doneWishOn(trip, '2026-12-08'), false);
  assert.equal(doneWishOn({ done: false, done_on: '2026-12-05' }, '2026-12-05'), false); // 아직 안 한 건 없음
  assert.equal(doneWishOn({ done: true, done_on: null }, '2026-12-05'), false); // 날짜 없이 해본 건 안 띄움
  assert.equal(doneWishOn({ done: true, done_on: '2026-12-05', done_until: '2026-12-01' }, '2026-12-05'), true); // 끝이 앞이면 하루로
});
