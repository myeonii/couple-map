import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingStatus, badgeText, formatRange, groupBookings, nextBooking } from '../lib/booking.js';

const T = '2026-12-01'; // 화요일
const badge = (b) => badgeText(bookingStatus(b, T));

test('유효기간 티켓: 만료까지 남은 날', () => {
  assert.equal(badge({ mode: 'until', ends_on: '2026-12-31' }), '만료 D-30');
  assert.equal(badge({ mode: 'until', ends_on: '2026-12-01' }), '오늘 만료');
  assert.equal(badge({ mode: 'until', ends_on: '2026-11-30' }), '만료됨');
  assert.equal(badge({ mode: 'until', starts_on: '2026-12-05', ends_on: '2026-12-31' }), 'D-4 부터');
  assert.equal(badge({ mode: 'until', ends_on: '2026-12-31', used: true }), '사용함');
  assert.equal(bookingStatus({ mode: 'until', ends_on: '2026-12-03' }, T).urgent, true);
  assert.equal(bookingStatus({ mode: 'until', ends_on: '2026-12-10' }, T).urgent, false);
});

test('mode 없으면 유효기간으로 봄 (만료일 없으면 만료 없음)', () => {
  assert.equal(bookingStatus({ starts_on: '2026-12-04' }, T).reason, 'notyet');
  assert.equal(bookingStatus({ mode: 'date' }, T), null); // 정해진 날인데 날짜가 없으면 무시
});

test('날짜 지정 티켓', () => {
  assert.equal(badge({ mode: 'date', starts_on: '2026-12-04' }), 'D-3');
  assert.equal(badge({ mode: 'date', starts_on: '2026-12-02' }), '내일');
  assert.equal(badge({ mode: 'date', starts_on: '2026-12-01' }), '오늘');
  assert.equal(badge({ mode: 'date', starts_on: '2026-11-30', ends_on: '2026-12-02' }), '진행 중 2/3일');
  assert.equal(badge({ mode: 'date', starts_on: '2026-11-28' }), '지남');
});

test('날짜 표시 (몇 박 표시 없음)', () => {
  assert.equal(formatRange({ mode: 'until', ends_on: '2026-12-31' }), '12.31(목)까지');
  assert.equal(formatRange({ mode: 'until', starts_on: '2026-12-01', ends_on: '2026-12-31' }), '12.1(화) ~ 12.31(목)까지');
  assert.equal(formatRange({ mode: 'date', starts_on: '2026-12-24', start_time: '19:30:00' }), '12.24(목) 19:30');
  assert.equal(formatRange({ mode: 'date', starts_on: '2026-12-24', ends_on: '2026-12-26' }), '12.24(목) ~ 12.26(토)');
});

test('묶기: 쓸 수 있는 건 만료 급한 순, 지난 건 뒤로', () => {
  const list = [
    { id: 'far', mode: 'until', ends_on: '2027-03-01' },
    { id: 'urgent', mode: 'until', ends_on: '2026-12-02' },
    { id: 'show', mode: 'date', starts_on: '2026-12-01' },
    { id: 'later', mode: 'date', starts_on: '2026-12-20' },
    { id: 'used', mode: 'until', ends_on: '2026-12-31', used: true },
    { id: 'expired', mode: 'until', ends_on: '2026-11-01' },
  ];
  const g = groupBookings(list, T);
  assert.deepEqual(g.ongoing.map((b) => b.id), ['show', 'urgent', 'far']);
  assert.deepEqual(g.upcoming.map((b) => b.id), ['later']);
  assert.deepEqual(g.past.map((b) => b.id).sort(), ['expired', 'used']);
});

test('홈에 띄울 하나: 30일 안에서 가장 급한 것, 사용함·만료는 제외', () => {
  assert.equal(nextBooking([
    { id: 'a', mode: 'until', ends_on: '2026-12-20' },
    { id: 'b', mode: 'date', starts_on: '2026-12-05' },
  ], T).id, 'b');
  assert.equal(nextBooking([{ id: 'a', mode: 'until', ends_on: '2027-06-01' }], T), null);
  assert.equal(nextBooking([{ id: 'a', mode: 'until', ends_on: '2026-12-05', used: true }], T), null);
  assert.equal(nextBooking([], T), null);
});

test('유효기간 티켓: 만료 없음', async () => {
  const { defaultModeOf } = await import('../lib/booking.js');
  const b = { mode: 'until', starts_on: '2026-11-01', ends_on: null };
  assert.equal(bookingStatus(b, T).phase, 'ongoing');
  assert.equal(badgeText(bookingStatus(b, T)), '만료 없음');
  assert.equal(formatRange(b), '11.1(일)부터 · 만료 없음');
  assert.equal(formatRange({ mode: 'until' }), '만료 없음');
  assert.equal(bookingStatus({ mode: 'until', starts_on: '2027-01-01' }, T).phase, 'upcoming');
  assert.equal(nextBooking([b], T), null); // 홈에 띄울 만큼 급하지 않음
  assert.equal(defaultModeOf('voucher'), 'until');
  assert.equal(defaultModeOf('show'), 'date');
});
