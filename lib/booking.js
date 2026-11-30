// 예약(티켓·숙소 등) 날짜 계산 (순수 함수 — 테스트 가능). 날짜는 'YYYY-MM-DD'.

export const KINDS = {
  show:      { emoji: '🎭', label: '공연·전시' },
  travel:    { emoji: '✈️', label: '여행' },
  stay:      { emoji: '🏨', label: '숙소' },
  transport: { emoji: '🚄', label: '교통' },
  food:      { emoji: '🍽️', label: '식당' },
  etc:       { emoji: '🎫', label: '기타' },
};
export const KIND_KEYS = Object.keys(KINDS);

const DAY = 86400000;
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

function toUtc(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
}

// phase: upcoming(아직) | ongoing(진행 중) | past(끝남)
export function bookingStatus(b, today) {
  const s = toUtc(b.starts_on), t = toUtc(today);
  if (s == null || t == null) return null;
  const e = toUtc(b.ends_on) ?? s;
  const end = e < s ? s : e;
  const totalDays = Math.round((end - s) / DAY) + 1;
  const nights = totalDays - 1;
  if (t < s) return { phase: 'upcoming', dLeft: Math.round((s - t) / DAY), totalDays, nights };
  if (t > end) return { phase: 'past', daysAgo: Math.round((t - end) / DAY), totalDays, nights };
  return { phase: 'ongoing', dayIndex: Math.round((t - s) / DAY) + 1, totalDays, nights };
}

// 카드 오른쪽 배지 글자
export function badgeText(st) {
  if (!st) return '';
  if (st.phase === 'upcoming') return st.dLeft === 1 ? '내일' : `D-${st.dLeft}`;
  if (st.phase === 'ongoing') return st.totalDays > 1 ? `진행 중 ${st.dayIndex}/${st.totalDays}일` : '오늘';
  return '지남';
}

function md(utc) {
  const d = new Date(utc);
  return `${d.getUTCMonth() + 1}.${d.getUTCDate()}(${WEEK[d.getUTCDay()]})`;
}

// '12.24(수) 19:30' 또는 '12.24(수) ~ 12.26(금) · 2박'
export function formatRange(b) {
  const s = toUtc(b.starts_on);
  if (s == null) return '';
  const e = toUtc(b.ends_on);
  const time = b.start_time ? ` ${String(b.start_time).slice(0, 5)}` : '';
  if (e == null || e <= s) return `${md(s)}${time}`;
  const nights = Math.round((e - s) / DAY);
  return `${md(s)}${time} ~ ${md(e)} · ${nights}박`;
}

// 진행 중 → 다가오는(가까운 순) → 지난(최근 순)
export function groupBookings(list, today) {
  const withSt = list.map((b) => ({ b, st: bookingStatus(b, today) })).filter((x) => x.st);
  const by = (k) => withSt.filter((x) => x.st.phase === k);
  return {
    ongoing: by('ongoing').map((x) => x.b),
    upcoming: by('upcoming').sort((a, z) => a.st.dLeft - z.st.dLeft || String(a.b.start_time || '').localeCompare(String(z.b.start_time || ''))).map((x) => x.b),
    past: by('past').sort((a, z) => a.st.daysAgo - z.st.daysAgo).map((x) => x.b),
  };
}

// 홈 화면에 띄울 가장 가까운 예약 (진행 중 우선, 없으면 within일 안의 다가오는 것)
export function nextBooking(list, today, within = 30) {
  const g = groupBookings(list, today);
  if (g.ongoing.length) return g.ongoing[0];
  const u = g.upcoming[0];
  return u && bookingStatus(u, today).dLeft <= within ? u : null;
}
