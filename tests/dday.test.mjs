import test from 'node:test';
import assert from 'node:assert/strict';
import { dayCount, nextAnniversary, todayYmd, formatYmd, nextDateLabel, specialDays, dayHeading } from '../lib/dday.js';

test('시작한 날이 1일', () => {
  assert.equal(dayCount('2026-01-01', '2026-01-01'), 1);
  assert.equal(dayCount('2026-01-01', '2026-04-10'), 100);
  assert.equal(dayCount('2026-03-01', '2026-03-31'), 31); // 월 경계
  assert.equal(dayCount('2026-12-01', '2026-11-30'), 0);   // 미래 시작
  assert.equal(dayCount('', '2026-11-30'), null);
});

test('다음 100일 단위', () => {
  const r = nextAnniversary('2026-01-01', '2026-03-01'); // 60일째
  assert.deepEqual(r, { label: '100일', date: '2026.4.10', dLeft: 40 });
});

test('기념일 당일은 D-0', () => {
  assert.equal(nextAnniversary('2026-01-01', '2026-04-10').dLeft, 0);
});

test('주년이 100일 단위보다 가까우면 주년', () => {
  // 2025-01-01 시작, 2025-12-20 = 354일째 → 400일(2026.2.4)보다 1주년(2026.1.1)이 가까움
  assert.deepEqual(nextAnniversary('2025-01-01', '2025-12-20'), { label: '1주년', date: '2026.1.1', dLeft: 12 });
});

test('시작 전이면 기념일 없음, 날짜 포맷', () => {
  assert.equal(nextAnniversary('2027-01-01', '2026-11-30'), null);
  assert.equal(formatYmd('2026-03-05'), '2026.3.5');
  assert.equal(todayYmd(new Date(2026, 10, 30)), '2026-11-30');
});

test('다음 데이트 표시', () => {
  assert.deepEqual(nextDateLabel('2026-12-06', '2026-11-30'), { date: '12.6(일)', when: 'D-6' });
  assert.equal(nextDateLabel('2026-12-01', '2026-11-30').when, '내일');
  assert.equal(nextDateLabel('2026-11-30', '2026-11-30').when, '오늘');
  assert.equal(nextDateLabel('2026-11-29', '2026-11-30'), null); // 지나면 안 보임
  assert.equal(nextDateLabel(null, '2026-11-30'), null);
});

test('짧은 날짜 (위시 해본 날)', async () => {
  const { shortYmd } = await import('../lib/dday.js');
  assert.equal(shortYmd('2026-12-01', '2026-12-05'), '12.1');
  assert.equal(shortYmd('2025-03-09', '2026-12-05'), '25.3.9');
  assert.equal(shortYmd(null, '2026-12-05'), '');
});

test('specialDays: 100일 단위·주년·생일', () => {
  const start = '2025-01-01'; // 1일
  assert.deepEqual(specialDays('2025-04-10', start), [{ kind: 'days', label: '100일' }]);
  assert.deepEqual(specialDays('2026-01-01', start), [{ kind: 'year', label: '1주년' }]);
  assert.deepEqual(specialDays('2025-01-01', start), []); // 시작한 날 자체는 표시 안 함
  assert.deepEqual(specialDays('2025-04-11', start), []);
  const bd = [{ name: '도니', ymd: '1995-03-21' }, { name: '나', ymd: '' }];
  assert.deepEqual(specialDays('2026-03-21', null, bd), [{ kind: 'birthday', label: '도니' }]);
  assert.deepEqual(specialDays('2026-03-22', null, bd), []);
});

test('날짜별 묶음 제목: 오늘·어제·요일, 다른 해는 연도까지', () => {
  assert.equal(dayHeading('2026-12-03', '2026-12-03'), '오늘');
  assert.equal(dayHeading('2026-12-02', '2026-12-03'), '어제');
  assert.equal(dayHeading('2026-11-30', '2026-12-01'), '어제'); // 달 경계
  assert.equal(dayHeading('2026-12-01', '2026-12-03'), '12월 1일 (화)');
  assert.equal(dayHeading('2025-12-31', '2026-01-02'), '2025년 12월 31일 (수)');
  assert.equal(dayHeading('2025-12-31', '2026-01-01'), '어제'); // 해 경계도 어제
  assert.equal(dayHeading('', '2026-12-03'), '');
});
