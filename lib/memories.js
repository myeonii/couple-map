// 추억 탭 — 순수 함수 (테스트 가능)
// 다녀온 기록(visits)·해본 위시(wishes.done)·다 쓴 티켓(bookings.used)을 한 줄 타임라인으로 모으고, 연도별 요약을 냄
import { wishLine } from './tags.js';
import { foodKind, FOOD_KIND_LABEL, distanceKm } from './places.js';
import { daysBetween } from './calendar.js';

const ymdOf = (ts) => (typeof ts === 'string' && ts.length >= 10 ? ts.slice(0, 10) : null);

// visits 테이블이 아직 없으면(null) 예전처럼 places의 다녀옴 요약 칸을 방문 한 번으로 침
export function visitsOrLegacy(visits, places) {
  if (visits) return visits;
  return (places || [])
    .filter((p) => p.status === 'visited')
    .map((p) => ({ id: `legacy-${p.id}`, place_id: p.id, visited_on: p.visited_on, rating: p.rating, review: p.review, created_at: p.created_at }));
}

// 같은 날 안에서 보여 줄 순서: 데이트·일정 → 다녀온 곳 → 해본 위시 → 티켓
const KIND_ORDER = { date: 0, plan: 1, visit: 2, wish: 3, ticket: 4 };

// 타임라인 항목: { key, kind: 'date'|'plan'|'visit'|'wish'|'ticket', date: 'YYYY-MM-DD'|null, ... } 최근 먼저, 날짜 없으면 맨 뒤
// plans: 캘린더 일정. 오늘까지 지난 것 중 데이트 날(is_date, 하트)과 둘이 같이 한 일정(for_user 없음)만. 제안(pending)은 뺌
//   → 장소·위시 없이 배달 시켜 먹은 날도 '만난 날'로 남음
export function buildTimeline({ visits = [], places = [], wishes = [], bookings = [], plans = [], today = '9999-12-31' }) {
  const byId = new Map(places.map((p) => [p.id, p]));
  const items = [];
  plans.filter((p) => !p.pending && !p.for_user && p.day && p.day <= today).forEach((p) => {
    items.push({ key: `p-${p.id}`, kind: p.is_date ? 'date' : 'plan', date: p.day, sort: p.created_at || '', plan: p });
  });
  visits.forEach((v) => {
    const place = byId.get(v.place_id);
    if (!place) return; // 지운 장소
    items.push({
      key: `v-${v.id}`, kind: 'visit', date: v.visited_on || null, sort: v.created_at || '',
      place, rating: Number(v.rating) || null, review: v.review || null,
    });
  });
  wishes.filter((w) => w.done).forEach((w) => {
    // 해본 날을 안 적은 예전 위시는 고친 날로 (approx: 만난 날 셀 때는 안 침)
    items.push({ key: `w-${w.id}`, kind: 'wish', date: w.done_on || ymdOf(w.updated_at), approx: !w.done_on, sort: w.updated_at || '', wish: w });
  });
  bookings.filter((b) => b.used).forEach((b) => {
    items.push({ key: `b-${b.id}`, kind: 'ticket', date: b.ends_on || b.starts_on || null, sort: b.created_at || '', ticket: b });
  });
  return dropCovered(items).sort((a, b) => {
    if (!a.date !== !b.date) return a.date ? -1 : 1;
    return (b.date || '').localeCompare(a.date || '') || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.sort.localeCompare(a.sort);
  });
}

// 캘린더 일정이 같은 날 실제 기록과 겹치면 일정 줄은 뺌 (별점·한줄평이 있는 기록 쪽을 남김)
//   - 일정에 붙인 장소(place_ids·예전 place_id)를 그날 다녀온 기록이 있을 때
//   - 일정에 붙인 위시(wish_ids·예전 wish_id)를 그날 해봤을 때
//   - 일정 제목이 그날 다녀온 곳 이름과 같을 때 (장소를 안 붙이고 이름만 적은 경우)
const squashName = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();

// 이 일정이 그 장소를 가리키는지: 일정에 장소를 붙였거나(place_ids·예전 place_id), 제목이 장소 이름과 같을 때 (띄어쓰기 무시)
export function planCoversPlace(plan, place) {
  if (!plan || !place) return false;
  if ([...(plan.place_ids || []), plan.place_id].includes(place.id)) return true;
  return !!plan.title && squashName(plan.title) === squashName(place.name);
}

// 그날 다녀온 곳: [{ visit, place }] (지운 장소는 빼고). 캘린더 칸·그날 창에 보여 줌
export function visitsOnDay(visits, places, day) {
  const byId = new Map((places || []).map((p) => [p.id, p]));
  return (visits || []).filter((v) => v.visited_on === day && byId.has(v.place_id)).map((v) => ({ visit: v, place: byId.get(v.place_id) }));
}
function dropCovered(items) {
  const byDay = new Map();
  items.forEach((i) => {
    if (!i.date || (i.kind !== 'visit' && i.kind !== 'wish')) return;
    if (!byDay.has(i.date)) byDay.set(i.date, { visited: [], wishes: new Set() });
    const d = byDay.get(i.date);
    if (i.kind === 'visit') d.visited.push(i.place);
    else if (!i.approx) d.wishes.add(i.wish.id);
  });
  return items.filter((i) => {
    if (i.kind !== 'plan' && i.kind !== 'date') return true;
    const d = byDay.get(i.date);
    if (!d) return true;
    const p = i.plan;
    if (d.visited.some((place) => planCoversPlace(p, place))) return false;
    const wishIds = [...(p.wish_ids || []), p.wish_id].filter(Boolean);
    return !wishIds.some((id) => d.wishes.has(id));
  });
}

// 하루씩 묶기: [{ date, items, isDate }] (isDate: 캘린더에 하트 찍은 날). 날짜 없는 건 date null 한 묶음
export function groupByDay(items) {
  const out = [];
  items.forEach((i) => {
    const last = out[out.length - 1];
    if (last && last.date === (i.date || null)) last.items.push(i);
    else out.push({ date: i.date || null, items: [i] });
  });
  return out.map((d) => ({ ...d, isDate: d.items.some((i) => i.kind === 'date') }));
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
  // 별점 최고: 음식점만, 별점 높은 순, 같으면 최근 (items가 이미 최근 먼저)
  const best = visits.filter((v) => v.rating && v.place.theme === 'food').reduce((b, v) => (!b || v.rating > b.rating ? v : b), null);
  // 만난 날: 캘린더에 하트(데이트 날) 찍은 날 수
  const met = new Set(items.filter((i) => i.kind === 'date' && i.date).map((i) => i.date));
  return {
    days: met.size,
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

// 추억 토끼(두 번 누르기): 타임라인에서 지난 기록 하나 꺼내기
// 'N년 전 오늘'인 기록이 있으면 그중에서, 없으면 날짜 있는 기록 전체에서 무작위. 날짜를 짐작한(approx) 위시는 뺌
// rand: 0 이상 1 미만을 주는 함수 (테스트에서 고정)
export function pickMemory(items, today, rand = Math.random) {
  const dated = (items || []).filter((i) => i.date && !i.approx && i.date <= today);
  if (!dated.length) return null;
  const md = today.slice(5);
  const onThisDay = dated.filter((i) => i.date.slice(5) === md && i.date.slice(0, 4) < today.slice(0, 4));
  const pool = onThisDay.length ? onThisDay : dated;
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

// 꺼낸 기록을 말풍선 한 줄로. 'N년 전 오늘' / 올해면 'M월 D일' / 지난해면 'YYYY년 M월 D일'
export function memoryLine(i, today) {
  const [y, m, d] = i.date.split('-').map(Number);
  const ty = Number(today.slice(0, 4));
  const when = i.date.slice(5) === today.slice(5) && y < ty ? `${ty - y}년 전 오늘`
    : y === ty ? `${m}월 ${d}일` : `${y}년 ${m}월 ${d}일`;
  if (i.kind === 'visit') return `${when}, 📍 ${i.place.name} 갔던 거 기억나요?${i.review ? ` "${i.review}"` : ''}`;
  if (i.kind === 'wish') return `${when}, ✍️ ${wishLine(i.wish.content)} 해 봤어요`;
  if (i.kind === 'ticket') return `${when}, 🎫 ${i.ticket.title} 다녀왔어요`;
  const title = (i.plan.title || '').trim();
  if (i.kind === 'date' && (!title || title === '데이트')) return `${when}, 우리 만났던 날이에요 💕`;
  return `${when}, ${i.kind === 'date' ? '💕' : '🗓️'} ${title} 했던 날이에요`;
}

// 우리 리포트 (추억 탭 📊): 고른 해의 타임라인 항목으로 대시보드 숫자를 냄
// - 함께한 날: 하트·같이 한 일정·다녀온 곳·해본 위시(날짜 짐작한 건 빼고)가 있는 날 수
// - months: 1~12월 함께한 날 수 / weekdays: 일~토 함께한 날 수
// - themes: 다녀온 기록의 테마 비율, foods: 음식점 기록의 종류 순위 (taste: 제일 많은 음식 종류 → '한식파')
// - areas: 자주 간 동네 TOP3, regulars: 두 번 이상 간 단골 TOP3, bestRated: 별점 TOP3, avgRating
// opts (없으면 그 카드는 빠짐):
//   wishes: 위시 전체(done 포함) → 달성률 (기간과 상관없이 지금까지)
//   places: 장소 전체 → 가고 싶은 곳 소화율
//   home: { lat, lng } → 가장 멀리 간 곳
//   offDays: 이 기간 둘 다 쉬는 날 목록 → 그중 만난 날 비율
//   startedOn: 사귄 첫날 → 만남 간격은 이날부터
export function buildReport(items, opts = {}) {
  const visits = items.filter((i) => i.kind === 'visit');
  const dayKinds = new Set(['date', 'plan', 'visit', 'wish']);
  const days = [...new Set(items.filter((i) => i.date && dayKinds.has(i.kind) && !i.approx).map((i) => i.date))];
  const months = Array(12).fill(0);
  const weekdays = Array(7).fill(0);
  days.forEach((d) => {
    const [y, m, dd] = d.split('-').map(Number);
    months[m - 1]++;
    weekdays[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()]++;
  });
  const rank = (list, n = 3) => {
    const m = new Map();
    list.forEach((k) => k && m.set(k, (m.get(k) || 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([key, count]) => ({ key, count }));
  };
  const themes = rank(visits.map((v) => v.place.theme), 5)
    .map((t) => ({ ...t, ratio: visits.length ? t.count / visits.length : 0 }));
  const foods = rank(visits.filter((v) => v.place.theme === 'food')
    .map((v) => foodKind(v.place.category, v.place.name)).filter((k) => k !== 'etc'), 3)
    .map((f) => ({ ...f, label: FOOD_KIND_LABEL[f.key] }));
  const areas = rank(visits.map((v) => [v.place.region_sido, v.place.region_sigungu].filter(Boolean).join(' ')));
  const byPlace = new Map();
  visits.forEach((v) => {
    const e = byPlace.get(v.place.id) || { place: v.place, count: 0, ratings: [] };
    e.count++;
    if (v.rating) e.ratings.push(v.rating);
    byPlace.set(v.place.id, e);
  });
  const avg = (a) => Math.round((a.reduce((s, x) => s + x, 0) / a.length) * 10) / 10;
  const placeList = [...byPlace.values()];
  const regulars = placeList.filter((e) => e.count >= 2).sort((a, b) => b.count - a.count).slice(0, 3)
    .map((e) => ({ place: e.place, count: e.count }));
  // 별점 TOP·평균: 음식점만 (카페·놀거리·숙소 별점과 섞지 않음)
  const bestRated = placeList.filter((e) => e.ratings.length && e.place.theme === 'food').map((e) => ({ place: e.place, rating: avg(e.ratings) }))
    .sort((a, b) => b.rating - a.rating).slice(0, 3);
  const ratings = visits.filter((v) => v.place.theme === 'food').map((v) => v.rating).filter(Boolean);
  const peak = months.reduce((best, n, i) => (n > (months[best] || 0) ? i : best), 0);
  const topDay = weekdays.reduce((best, n, i) => (n > weekdays[best] ? i : best), 0);
  // 만남 간격: 함께한 날 사이 평균·가장 길었던 공백
  // 사귄 첫날(startedOn) 전 기록은 간격에서 뺌 (사귀기 전 공백이 '제일 오래 못 본 날'로 잡히지 않게)
  const sortedDays = days.filter((d) => !opts.startedOn || d >= opts.startedOn).sort();
  let gapSum = 0, longest = null;
  for (let i = 1; i < sortedDays.length; i++) {
    const g = daysBetween(sortedDays[i - 1], sortedDays[i]);
    gapSum += g;
    if (!longest || g > longest.days) longest = { days: g, from: sortedDays[i - 1], to: sortedDays[i] };
  }
  const gaps = sortedDays.length >= 2 ? { avg: Math.round((gapSum / (sortedDays.length - 1)) * 10) / 10, longest } : null;
  // 위시 달성률 (지금까지)
  const ws = opts.wishes || null;
  const wishRate = ws && ws.length ? { done: ws.filter((w) => w.done).length, total: ws.length } : null;
  // 가 본 지역 + 가장 멀리 간 곳
  const sidos = new Set(visits.map((v) => v.place.region_sido).filter(Boolean));
  const sigungus = new Set(visits.map((v) => v.place.region_sido && v.place.region_sigungu && `${v.place.region_sido} ${v.place.region_sigungu}`).filter(Boolean));
  let farthest = null;
  if (opts.home) {
    placeList.forEach(({ place }) => {
      const km = distanceKm(opts.home.lat, opts.home.lng, place.lat, place.lng);
      if (km != null && (!farthest || km > farthest.km)) farthest = { place, km };
    });
  }
  const regions = visits.length ? { sidos: sidos.size, sigungus: sigungus.size, farthest } : null;
  // 가고 싶은 곳 소화율 (지금까지)
  const backlog = opts.places && opts.places.length
    ? { total: opts.places.length, visited: opts.places.filter((p) => p.status === 'visited').length }
    : null;
  // 둘 다 쉬는 날 중 만난 날: '만난 날' = 캘린더에 하트 찍은 날 (위 요약 '데이트'와 같은 기준). 사귄 첫날부터
  const metSet = new Set(items.filter((i) => i.kind === 'date' && i.date).map((i) => i.date));
  const offs = (opts.offDays || []).filter((d) => !opts.startedOn || d >= opts.startedOn);
  const restDays = offs.length ? { total: offs.length, met: offs.filter((d) => metSet.has(d)).length } : null;
  return {
    gaps, wishRate, regions, backlog, restDays,
    days: days.length,
    met: new Set(items.filter((i) => i.kind === 'date' && i.date).map((i) => i.date)).size,
    places: byPlace.size,
    visits: visits.length,
    wishes: items.filter((i) => i.kind === 'wish').length,
    tickets: items.filter((i) => i.kind === 'ticket').length,
    months, peakMonth: months[peak] ? peak + 1 : null,
    weekdays, topWeekday: weekdays[topDay] ? topDay : null,
    themes, foods, taste: foods[0]?.label || null,
    areas, regulars, bestRated,
    avgRating: ratings.length ? avg(ratings) : null,
  };
}
