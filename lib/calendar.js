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
export const isBaseKind = (k) => k === 'morning' || k === 'night' || k === 'off';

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

// 개인 일정 색: 사람마다 정해진 색 번호 (0, 1). 누가 보든 같은 사람은 같은 색이 되게 user_id 순서로 정함
export function personSlot(ids, uid) {
  const i = [...ids].sort().indexOf(uid);
  return i < 0 ? 0 : i % 2;
}

// 우리 일정에 붙은 장소·위시 id들. 예전 한 개짜리 칸(place_id·wish_id)과 여러 개 칸(place_ids·wish_ids)을 합쳐 중복 없이
export function planLinks(p) {
  const uniq = (one, many) => [...new Set([one, ...(many || [])].filter(Boolean))];
  return { placeIds: uniq(p.place_id, p.place_ids), wishIds: uniq(p.wish_id, p.wish_ids) };
}

// from(포함)부터 days일 안에 둘 다 쉬는 가장 가까운 날 (없으면 null)
// 근무표에 없는 날: 교대 근무하는 사람(shiftIds)은 모르니 쉬는 날로 안 치고, 평일 근무하는 사람은 주말·공휴일이면 쉼
// 그날 둘 다 쉬는지: 근무표 칸이 있으면 그것, 없으면 평일 근무하는 사람은 평일·주말 규칙 (교대 근무는 모름 → 안 쉼으로)
const byDayOf = (shifts) => {
  const by = {};
  shifts.forEach((s) => { (by[s.day] ||= {})[s.user_id] = s.kind; });
  return by;
};
const allOff = (by, ids, shiftIds, d) => ids.every((id) => isOffKind(by[d]?.[id] ?? (shiftIds.includes(id) ? null : weekdayKind(d))));

export function nextBothOff(shifts, ids, shiftIds, from, days = 120) {
  if (!ids.length) return null;
  const by = byDayOf(shifts);
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i);
    if (allOff(by, ids, shiftIds, d)) return d;
  }
  return null;
}

// from~to(포함) 중 둘 다 쉬는 날 목록 (추억 리포트 '쉬는 날 활용'). 둘이 아니면 빈 목록
export function bothOffDays(shifts, ids, shiftIds, from, to) {
  if (ids.length < 2 || !from || !to || from > to) return [];
  const by = byDayOf(shifts);
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (allOff(by, ids, shiftIds, d)) out.push(d);
  return out;
}

// 날짜들을 이어지는 날끼리 묶음: ['1/1','1/2','1/3','2/3'] → [{from:1/1,to:1/3,days:[…]}, {from:2/3,to:2/3,…}]
export function dayRuns(days) {
  const sorted = [...new Set(days.filter(Boolean))].sort();
  const runs = [];
  sorted.forEach((d) => {
    const last = runs[runs.length - 1];
    if (last && addDays(last.to, 1) === d) { last.to = d; last.days.push(d); } else runs.push({ from: d, to: d, days: [d] });
  });
  return runs;
}

// from~to(포함) 날짜 목록. 거꾸로거나 빠지면 from 하루만, max일까지
export function rangeDays(from, to, max = 31) {
  if (!from) return [];
  if (!to || to < from) return [from];
  const out = [];
  for (let d = from; d <= to && out.length < max; d = addDays(d, 1)) out.push(d);
  return out;
}

// 제안(plans.pending)은 날짜마다 한 줄씩 저장 → 한 번에 보낸 줄(보낸 사람·보낸 시각·제목이 같은 것)을 한 제안으로 묶음
// 돌려주는 것: [{ key, ids, from, to, title, created_by, first }] (from 순)
export function groupProposals(rows) {
  const by = new Map();
  (rows || []).forEach((p) => {
    const key = `${p.created_by || ''}|${p.created_at || p.id}|${p.title}`;
    const g = by.get(key);
    if (g) { g.ids.push(p.id); if (p.day < g.from) { g.from = p.day; g.first = p; } if (p.day > g.to) g.to = p.day; }
    else by.set(key, { key, ids: [p.id], from: p.day, to: p.day, title: p.title, created_by: p.created_by, first: p });
  });
  return [...by.values()].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}

// 해본 위시가 그날에 걸리는지: done_on 하루, 또는 done_on~done_until 기간(여행 등) 안이면
export function doneWishOn(w, day) {
  if (!w?.done || !w.done_on || !day) return false;
  const end = w.done_until && w.done_until > w.done_on ? w.done_until : w.done_on;
  return day >= w.done_on && day <= end;
}
