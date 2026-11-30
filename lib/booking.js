// 티켓·예약 날짜 계산 (순수 함수 — 테스트 가능). 날짜는 'YYYY-MM-DD'.
//
// mode 'until' : 유효기간 티켓 (이용권·기프티콘·쿠폰). ends_on = 만료일(필수), starts_on = 사용 시작일(선택)
// mode 'date'  : 날짜 지정 티켓 (공연·기차·식당 예약). starts_on = 그날(필수), ends_on = 여러 날이면 끝나는 날(선택)
// used = true  : 사용 완료

export const KINDS = {
  voucher:   { emoji: '🎟️', label: '이용권·쿠폰' },
  show:      { emoji: '🎭', label: '공연·전시' },
  transport: { emoji: '🚄', label: '교통' },
  stay:      { emoji: '🏨', label: '숙소' },
  food:      { emoji: '🍽️', label: '식당' },
  travel:    { emoji: '✈️', label: '여행' },
  etc:       { emoji: '🎫', label: '기타' },
};
export const KIND_KEYS = Object.keys(KINDS);

const DAY = 86400000;
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const URGENT_DAYS = 3;

function toUtc(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
}
const days = (a, b) => Math.round((b - a) / DAY);
export const modeOf = (b) => (b.mode === 'date' ? 'date' : 'until');

// phase: upcoming(아직 못 씀/아직 안 옴) | ongoing(지금 쓸 수 있음/오늘~진행 중) | past(지남·만료·사용함)
// key: 정렬·알림 기준일까지 남은 일수 (until=만료까지, date=그날까지)
export function bookingStatus(b, today) {
  const t = toUtc(today);
  if (t == null) return null;
  const s = toUtc(b.starts_on), e = toUtc(b.ends_on);

  if (b.used) return { phase: 'past', reason: 'used', key: Infinity };

  if (modeOf(b) === 'until') {
    if (e == null) return null;
    if (t > e) return { phase: 'past', reason: 'expired', key: Infinity, daysAgo: days(e, t) };
    const left = days(t, e);
    if (s != null && t < s) return { phase: 'upcoming', reason: 'notyet', startsIn: days(t, s), left, key: left, urgent: false };
    return { phase: 'ongoing', reason: 'usable', left, key: left, urgent: left <= URGENT_DAYS };
  }

  if (s == null) return null;
  const end = e != null && e > s ? e : s;
  if (t < s) { const d = days(t, s); return { phase: 'upcoming', reason: 'soon', dLeft: d, key: d, urgent: d <= URGENT_DAYS }; }
  if (t > end) return { phase: 'past', reason: 'over', key: Infinity, daysAgo: days(end, t) };
  return { phase: 'ongoing', reason: 'today', dayIndex: days(s, t) + 1, totalDays: days(s, end) + 1, key: 0, urgent: true };
}

// 카드 오른쪽 배지 글자
export function badgeText(st) {
  if (!st) return '';
  switch (st.reason) {
    case 'used': return '사용함';
    case 'expired': return '만료됨';
    case 'over': return '지남';
    case 'notyet': return `D-${st.startsIn} 부터`;
    case 'usable': return st.left === 0 ? '오늘 만료' : `만료 D-${st.left}`;
    case 'soon': return st.dLeft === 1 ? '내일' : `D-${st.dLeft}`;
    case 'today': return st.totalDays > 1 ? `진행 중 ${st.dayIndex}/${st.totalDays}일` : '오늘';
    default: return '';
  }
}

function md(utc) {
  const d = new Date(utc);
  return `${d.getUTCMonth() + 1}.${d.getUTCDate()}(${WEEK[d.getUTCDay()]})`;
}

// until: '12.31(목)까지' / '12.1(화) ~ 12.31(목)까지'
// date : '12.24(목) 19:30' / '12.24(목) ~ 12.26(토)'
export function formatRange(b) {
  const s = toUtc(b.starts_on), e = toUtc(b.ends_on);
  if (modeOf(b) === 'until') {
    if (e == null) return '';
    return s != null && s < e ? `${md(s)} ~ ${md(e)}까지` : `${md(e)}까지`;
  }
  if (s == null) return '';
  const time = b.start_time ? ` ${String(b.start_time).slice(0, 5)}` : '';
  return e != null && e > s ? `${md(s)}${time} ~ ${md(e)}` : `${md(s)}${time}`;
}

// 지금 쓸 수 있는 것(급한 순) → 아직 안 온 것(가까운 순) → 지난 것(최근 순)
export function groupBookings(list, today) {
  const x = list.map((b) => ({ b, st: bookingStatus(b, today) })).filter((v) => v.st);
  const pick = (k) => x.filter((v) => v.st.phase === k);
  const byKey = (a, z) => a.st.key - z.st.key || String(a.b.start_time || '').localeCompare(String(z.b.start_time || ''));
  return {
    ongoing: pick('ongoing').sort(byKey).map((v) => v.b),
    upcoming: pick('upcoming').sort(byKey).map((v) => v.b),
    past: pick('past').sort((a, z) => (a.st.daysAgo ?? 0) - (z.st.daysAgo ?? 0)).map((v) => v.b),
  };
}

// 홈 화면에 띄울 하나: 기준일(만료일·그날)이 within일 안에 있는 것 중 가장 급한 것
export function nextBooking(list, today, within = 30) {
  let best = null, bestKey = Infinity;
  for (const b of list) {
    const st = bookingStatus(b, today);
    if (!st || st.phase === 'past' || st.key > within) continue;
    if (st.key < bestKey) { best = b; bestKey = st.key; }
  }
  return best;
}

// 만료일 빠른 입력: ymd에서 n달 뒤 (말일 넘치면 그 달 말일로: 1.31 + 1달 → 2.28)
export function addMonths(ymd, n) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
  if (!m) return '';
  const y = +m[1], mo = +m[2] - 1 + n, d = +m[3];
  const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  const r = new Date(Date.UTC(y, mo, Math.min(d, last)));
  const p = (x) => String(x).padStart(2, '0');
  return `${r.getUTCFullYear()}-${p(r.getUTCMonth() + 1)}-${p(r.getUTCDate())}`;
}

// 종류에 맞는 기본 방식: 이용권·쿠폰·기타는 유효기간, 공연·교통·숙소·식당·여행은 날짜 지정
export const defaultModeOf = (kind) => (kind === 'voucher' || kind === 'etc' ? 'until' : 'date');
