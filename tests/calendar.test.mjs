import test from 'node:test';
import assert from 'node:assert/strict';
import {
  monthGrid, shiftMonth, addDays, weekday, holidayName, isRestDay, cycleKind, weekdayKind, fillPattern, vacationSlots,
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

test('vacationSlots: 이어진 휴가는 첫날·끝날, 주 경계에서 끊김, 줄 맞춤 빈 자리', () => {
  // 2026-12-03(목)~12-07(월) A 휴가, 12-04(금) B 휴가
  const vac = { A: ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'], B: ['2026-12-04'] };
  const isVac = (d, id) => (vac[id] || []).includes(d);
  assert.deepEqual(vacationSlots('2026-12-02', ['A', 'B'], isVac), []);
  assert.deepEqual(vacationSlots('2026-12-03', ['A', 'B'], isVac), [{ id: 'A', start: true, end: false }]);
  assert.deepEqual(vacationSlots('2026-12-04', ['A', 'B'], isVac),
    [{ id: 'A', start: false, end: false }, { id: 'B', start: true, end: true }]);
  assert.deepEqual(vacationSlots('2026-12-05', ['A', 'B'], isVac), [{ id: 'A', start: false, end: true }]); // 토요일
  assert.deepEqual(vacationSlots('2026-12-06', ['A', 'B'], isVac), [{ id: 'A', start: true, end: false }]); // 일요일
  // B만 휴가인 날: A 자리는 비워 둠
  assert.deepEqual(vacationSlots('2026-12-04', ['B', 'A'], (d, id) => id === 'A' && d === '2026-12-04'),
    [{ id: 'B', gap: true }, { id: 'A', start: true, end: true }]);
});
