// 캘린더: 달력 칸, 공휴일, 근무 패턴 (순수 함수 — 테스트 가능)
// 날짜는 모두 'YYYY-MM-DD' 문자열

const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');

export function toUtc(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
}
export function fromUtc(utc) {
  const d = new Date(utc);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
export const addDays = (ymd, n) => fromUtc(toUtc(ymd) + n * DAY);
export const weekday = (ymd) => new Date(toUtc(ymd)).getUTCDay(); // 0 = 일
export const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / DAY);

// 달 이동: (2026, 12) + 1 → { year: 2027, month: 1 }
export function shiftMonth(year, month, delta) {
  const i = year * 12 + (month - 1) + delta;
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
}

// 일요일부터 시작하는 달력 칸 (앞뒤 달 날짜 포함, 5주 또는 6주)
export function monthGrid(year, month) {
  const first = `${year}-${pad(month)}-01`;
  const start = addDays(first, -weekday(first));
  const last = fromUtc(Date.UTC(year, month, 0)); // 그 달 마지막 날
  const weeks = Math.ceil((daysBetween(start, last) + 1) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const ymd = addDays(start, i);
    return { ymd, day: +ymd.slice(8), inMonth: ymd.slice(0, 7) === first.slice(0, 7) };
  });
}

// 한국 공휴일 (대체공휴일·선거일 포함). 음력 공휴일이 있어서 해마다 표로 둠 → 해가 바뀌면 추가할 것
const HOLIDAYS = {
  // 2026
  '2026-01-01': '신정', '2026-02-16': '설날', '2026-02-17': '설날', '2026-02-18': '설날',
  '2026-03-01': '삼일절', '2026-03-02': '대체공휴일', '2026-05-05': '어린이날',
  '2026-05-24': '부처님오신날', '2026-05-25': '대체공휴일', '2026-06-03': '지방선거',
  '2026-06-06': '현충일', '2026-08-15': '광복절', '2026-08-17': '대체공휴일',
  '2026-09-24': '추석', '2026-09-25': '추석', '2026-09-26': '추석',
  '2026-10-03': '개천절', '2026-10-05': '대체공휴일', '2026-10-09': '한글날', '2026-12-25': '성탄절',
  // 2027
  '2027-01-01': '신정', '2027-02-06': '설날', '2027-02-07': '설날', '2027-02-08': '설날', '2027-02-09': '대체공휴일',
  '2027-03-01': '삼일절', '2027-05-05': '어린이날', '2027-05-13': '부처님오신날', '2027-06-06': '현충일',
  '2027-08-15': '광복절', '2027-08-16': '대체공휴일', '2027-09-14': '추석', '2027-09-15': '추석', '2027-09-16': '추석',
  '2027-10-03': '개천절', '2027-10-04': '대체공휴일', '2027-10-09': '한글날', '2027-10-11': '대체공휴일',
  '2027-12-25': '성탄절', '2027-12-27': '대체공휴일',
};
export const holidayName = (ymd) => HOLIDAYS[ymd] || null;
export const isRestDay = (ymd) => weekday(ymd) === 0 || weekday(ymd) === 6 || !!HOLIDAYS[ymd];

// 근무 종류 (DB shifts.kind)
export const SHIFT_KINDS = {
  morning: { label: '모닝' },
  night: { label: '야간' },
  off: { label: '비' },
  work: { label: '근무' },
  vacation: { label: '휴가' },
  sub_morning: { label: '대근', base: 'morning' }, // 쉬는 날 대신 들어간 근무
  sub_night: { label: '대근', base: 'night' },
};
// 쉬는 날로 치는 근무 (둘 다 쉬는 날 계산용)
export const isOffKind = (k) => k === 'off' || k === 'vacation';
// 패턴에서 나온 원래 근무인지 (대근·휴가는 아님)
const isBaseKind = (k) => k === 'morning' || k === 'night' || k === 'off';

// 근무 패턴
//  cycle : 3일씩 모닝 → 비 → 야간 → 비 (12일 주기). anchor = 모닝 첫날
//  weekday: 평일 근무, 주말·공휴일 쉼
export const CYCLE = ['morning', 'morning', 'morning', 'off', 'off', 'off', 'night', 'night', 'night', 'off', 'off', 'off'];
export function cycleKind(anchor, ymd) {
  const n = daysBetween(anchor, ymd);
  return CYCLE[((n % CYCLE.length) + CYCLE.length) % CYCLE.length];
}
export const weekdayKind = (ymd) => (isRestDay(ymd) ? 'off' : 'work');

// from부터 days일 동안 패턴대로 [{ day, kind }]
export function fillPattern(pattern, from, days, anchor) {
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(from, i);
    return { day, kind: pattern === 'cycle' ? cycleKind(anchor, day) : weekdayKind(day) };
  });
}

// 넣어 둔 근무표(대근·휴가 섞여 있어도)에서 12일 주기의 기준일(모닝 첫날)을 거꾸로 찾기
// 원래 근무 칸의 80% 이상이 맞는 기준일이 있으면 그 날, 없으면 null
export function inferCycleAnchor(rows) {
  const base = rows.filter((r) => isBaseKind(r.kind));
  if (base.length < 6) return null;
  const ref = base[0].day;
  let best = null, bestScore = -1;
  for (let o = 0; o < CYCLE.length; o++) {
    const anchor = addDays(ref, o);
    const score = base.filter((r) => cycleKind(anchor, r.day) === r.kind).length;
    if (score > bestScore) { best = anchor; bestScore = score; }
  }
  return bestScore >= base.length * 0.8 ? best : null;
}

// 휴가 띠: 그날 칸에 사람별로 그릴 휴가 띠 목록. 사람 순서대로 줄을 맞추려고,
// 앞사람이 휴가가 아니어도 뒷사람이 휴가면 빈 자리(gap)를 둔다.
// start/end: 이어지는 휴가의 첫날·끝날 (주가 바뀌는 일·토요일도 끊어서 둥글게)
export function vacationSlots(day, ids, isVac) {
  const on = ids.map((id) => !!isVac(day, id));
  const last = on.lastIndexOf(true);
  if (last < 0) return [];
  const wd = weekday(day);
  return ids.slice(0, last + 1).map((id, i) => (on[i]
    ? { id, start: wd === 0 || !isVac(addDays(day, -1), id), end: wd === 6 || !isVac(addDays(day, 1), id) }
    : { id, gap: true }));
}
