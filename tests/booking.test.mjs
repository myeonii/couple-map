import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingStatus, badgeText, formatRange, groupBookings, nextBooking } from '../lib/booking.js';

const T = '2026-12-01'; // 화요일

test('다가오는 / 내일 / 당일 / 진행 중 / 지남', () => {
  assert.equal(badgeText(bookingStatus({ starts_on: '2026-12-04' }, T)), 'D-3');
  assert.equal(badgeText(bookingStatus({ starts_on: '2026-12-02' }, T)), '내일');
  assert.equal(badgeText(bookingStatus({ starts_on: '2026-12-01' }, T)), '오늘');
  assert.equal(badgeText(bookingStatus({ starts_on: '2026-11-30', ends_on: '2026-12-02' }, T)), '진행 중 2/3일');
  assert.equal(badgeText(bookingStatus({ starts_on: '2026-11-28', ends_on: '2026-11-30' }, T)), '지남');
});

test('종료일이 시작일보다 앞이면 하루짜리로', () => {
  const st = bookingStatus({ starts_on: '2026-12-05', ends_on: '2026-12-03' }, T);
  assert.equal(st.totalDays, 1);
  assert.equal(st.dLeft, 4);
});

test('날짜 표시', () => {
  assert.equal(formatRange({ starts_on: '2026-12-24', start_time: '19:30:00' }), '12.24(목) 19:30');
  assert.equal(formatRange({ starts_on: '2026-12-24', ends_on: '2026-12-26' }), '12.24(목) ~ 12.26(토) · 2박');
  assert.equal(formatRange({ starts_on: '2026-12-24', ends_on: '2026-12-24' }), '12.24(목)');
});

test('묶기와 정렬', () => {
  const list = [
    { id: 'far', starts_on: '2026-12-20' },
    { id: 'old', starts_on: '2026-10-01' },
    { id: 'now', starts_on: '2026-11-30', ends_on: '2026-12-02' },
    { id: 'soon', starts_on: '2026-12-03' },
    { id: 'recent', starts_on: '2026-11-25' },
  ];
  const g = groupBookings(list, T);
  assert.deepEqual(g.ongoing.map((b) => b.id), ['now']);
  assert.deepEqual(g.upcoming.map((b) => b.id), ['soon', 'far']);
  assert.deepEqual(g.past.map((b) => b.id), ['recent', 'old']);
});

test('홈에 띄울 예약: 진행 중 우선, 없으면 30일 안의 가장 가까운 것', () => {
  assert.equal(nextBooking([{ id: 'a', starts_on: '2026-12-03' }, { id: 'b', starts_on: '2026-12-01' }], T).id, 'b');
  assert.equal(nextBooking([{ id: 'a', starts_on: '2026-12-10' }], T).id, 'a');
  assert.equal(nextBooking([{ id: 'a', starts_on: '2027-02-01' }], T), null);
  assert.equal(nextBooking([], T), null);
});
