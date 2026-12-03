// 추억 탭 — 순수 함수 (테스트 가능)
// 다녀온 기록(visits)·해본 위시(wishes.done)·다 쓴 티켓(bookings.used)을 한 줄 타임라인으로 모으고, 연도별 요약을 냄

const ymdOf = (ts) => (typeof ts === 'string' && ts.length >= 10 ? ts.slice(0, 10) : null);

// visits 테이블이 아직 없으면(null) 예전처럼 places의 다녀옴 요약 칸을 방문 한 번으로 침
export function visitsOrLegacy(visits, places) {
  if (visits) return visits;
  return (places || [])
    .filter((p) => p.status === 'visited')
    .map((p) => ({ id: `legacy-${p.id}`, place_id: p.id, visited_on: p.visited_on, rating: p.rating, review: p.review, created_at: p.created_at }));
}

// 타임라인 항목: { key, kind: 'visit'|'wish'|'ticket', date: 'YYYY-MM-DD'|null, ... } 최근 먼저, 날짜 없으면 맨 뒤
export function buildTimeline({ visits = [], places = [], wishes = [], bookings = [] }) {
  const byId = new Map(places.map((p) => [p.id, p]));
  const items = [];
  visits.forEach((v) => {
    const place = byId.get(v.place_id);
    if (!place) return; // 지운 장소
    items.push({
      key: `v-${v.id}`, kind: 'visit', date: v.visited_on || null, sort: v.created_at || '',
      place, rating: Number(v.rating) || null, review: v.review || null,
    });
  });
  wishes.filter((w) => w.done).forEach((w) => {
    items.push({ key: `w-${w.id}`, kind: 'wish', date: w.done_on || ymdOf(w.updated_at), sort: w.updated_at || '', wish: w });
  });
  bookings.filter((b) => b.used).forEach((b) => {
    items.push({ key: `b-${b.id}`, kind: 'ticket', date: b.ends_on || b.starts_on || null, sort: b.created_at || '', ticket: b });
  });
  return items.sort((a, b) => {
    if (!a.date !== !b.date) return a.date ? -1 : 1;
    return (b.date || '').localeCompare(a.date || '') || b.sort.localeCompare(a.sort);
  });
}

// 고를 수 있는 연도 (최근 먼저)
export function timelineYears(items) {
  return [...new Set(items.map((i) => i.date?.slice(0, 4)).filter(Boolean))].sort().reverse();
}

// year: '2026' | 'all'
export function inYear(items, year) {
  return year === 'all' ? items : items.filter((i) => i.date?.startsWith(year));
}

// 월별 묶음: [{ month: 'YYYY-MM' | null, items }] (날짜 없는 건 month null 한 묶음으로 맨 뒤)
export function groupByMonth(items) {
  const out = [];
  items.forEach((i) => {
    const m = i.date ? i.date.slice(0, 7) : null;
    const last = out[out.length - 1];
    if (last && last.month === m) last.items.push(i);
    else out.push({ month: m, items: [i] });
  });
  return out;
}

// 가장 많은 것 (같으면 먼저 나온 것). [key, count] | null
function topOf(list) {
  const m = new Map();
  list.forEach((k) => k && m.set(k, (m.get(k) || 0) + 1));
  let best = null;
  for (const [k, n] of m) if (!best || n > best[1]) best = [k, n];
  return best;
}

// 요약: 다녀온 곳 수·방문 수·해본 위시·다 쓴 티켓·제일 많이 간 테마·별점 최고·자주 간 동네
export function summarize(items) {
  const visits = items.filter((i) => i.kind === 'visit');
  const theme = topOf(visits.map((v) => v.place.theme));
  const area = topOf(visits.map((v) => [v.place.region_sido, v.place.region_sigungu].filter(Boolean).join(' ')));
  // 별점 최고: 별점 높은 순, 같으면 최근 (items가 이미 최근 먼저)
  const best = visits.filter((v) => v.rating).reduce((b, v) => (!b || v.rating > b.rating ? v : b), null);
  return {
    places: new Set(visits.map((v) => v.place.id)).size,
    visits: visits.length,
    wishes: items.filter((i) => i.kind === 'wish').length,
    tickets: items.filter((i) => i.kind === 'ticket').length,
    topTheme: theme && { theme: theme[0], count: theme[1] },
    topArea: area && area[1] >= 2 ? { name: area[0], count: area[1] } : null, // 한 번뿐이면 '자주'가 아니라서 뺌
    best: best && { place: best.place, rating: best.rating },
  };
}

// 'YYYY-MM' → '2026년 11월' (올해면 '11월')
export function monthLabel(month, thisYear) {
  if (!month) return '날짜 없음';
  const [y, m] = month.split('-');
  return y === thisYear ? `${Number(m)}월` : `${y}년 ${Number(m)}월`;
}
