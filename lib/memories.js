// 추억 탭 — 순수 함수 (테스트 가능)
// 다녀온 기록(visits)·해본 위시(wishes.done)·다 쓴 티켓(bookings.used)을 한 줄 타임라인으로 모으고, 연도별 요약을 냄
import { wishLine, countTags } from './tags.js';
import { foodKind, FOOD_KIND_LABEL, distanceKm } from './places.js';
import { daysBetween, dayRuns } from './calendar.js';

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
    // 기간으로 해본 위시(여행 등)는 시작 날에 한 줄 + until(끝 날)
    items.push({ key: `w-${w.id}`, kind: 'wish', date: w.done_on || ymdOf(w.updated_at), approx: !w.done_on, sort: w.updated_at || '', wish: w,
      until: w.done_on && w.done_until > w.done_on ? w.done_until : null });
  });
  bookings.filter((b) => b.used).forEach((b) => {
    items.push({ key: `b-${b.id}`, kind: 'ticket', date: b.ends_on || b.starts_on || null, sort: b.created_at || '', ticket: b });
  });
  return dropCovered(items).sort((a, b) => {
    if (!a.date !== !b.date) return a.date ? -1 : 1;
    return (b.date || '').localeCompare(a.date || '') || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.sort.localeCompare(a.sort);
  });
}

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
// 일정 제목이 그날 다녀온 곳 이름과 똑같으면 일정 줄은 뺌 (같은 이름이 두 줄로 안 뜨게)
// 장소·위시를 붙인 일정은 남기고, 화면에서 mergeDay()로 그 기록들을 일정 줄 아래에 합침
function dropCovered(items) {
  const names = new Map(); // date → Set(장소 이름)
  items.forEach((i) => {
    if (!i.date || i.kind !== 'visit') return;
    if (!names.has(i.date)) names.set(i.date, new Set());
    names.get(i.date).add(squashName(i.place.name));
  });
  return items.filter((i) => {
    if (i.kind !== 'plan' && i.kind !== 'date') return true;
    const t = squashName(i.plan.title);
    return !(t && names.get(i.date)?.has(t));
  });
}

// 하루 안에서 줄 합치기 (화면용. 요약 숫자는 원래 items로 세니 그대로)
//  1) 해본 위시 아래로: 그 위시에 붙은 장소를 같은 날 다녀온 기록 (mergeWishVisits)
//  2) 캘린더 일정 아래로: 그 일정에 붙인 장소의 그날 방문·붙인 위시를 그날 해본 것 → 일정 줄에 children
export function mergeDay(dayItems) {
  const items = mergeWishVisits(dayItems);
  const used = new Set();
  const out = items.map((i) => {
    if (i.kind !== 'plan' && i.kind !== 'date') return i;
    const { placeIds, wishIds } = linksOf(i.plan);
    const kids = items.filter((c) => !used.has(c.key) && (
      (c.kind === 'visit' && placeIds.includes(c.place.id))
      || (c.kind === 'wish' && !c.approx && wishIds.includes(c.wish.id))));
    if (!kids.length) return i;
    kids.forEach((c) => used.add(c.key));
    // 위시를 붙여 만든 일정은 제목이 곧 위시 글 → 아래에 같은 글을 또 쓰지 않고 그 위시의 장소만 바로 아래로
    const title = squashName(i.plan.title);
    const children = kids.flatMap((c) => (c.kind === 'wish' && squashName(wishLine(c.wish.content)) === title
      ? (c.visits || []) : [c]));
    // watch: 붙은 위시가 전부 볼 것(영화·드라마)이면 타임라인에서 '본 것' 아이콘으로
    const ws = kids.filter((c) => c.kind === 'wish');
    return { ...i, children, done: ws.length > 0, watch: ws.length > 0 && ws.every((c) => c.wish.kind === 'watch') };
  });
  const rows = out.filter((i) => !used.has(i.key));
  // 3) 안 붙였어도 이름이 같은 일정·위시·다녀온 곳은 한 줄로 (예: 일정 '경주월드 🎡' + 위시 '경주월드🎡' + 장소 '경주월드')
  //    이름이 다르면 관련 없는 일일 수 있어 따로 둠
  const firstOf = new Map(), extra = new Map();
  rows.forEach((i) => {
    if (i.kind !== 'plan' && i.kind !== 'wish' && i.kind !== 'visit') return;
    const k = sameKey(labelOf(i));
    if (!k) return;
    if (!firstOf.has(k)) firstOf.set(k, i);
    else (extra.get(k) || extra.set(k, []).get(k)).push(i);
  });
  const absorbed = new Set([...extra.values()].flat());
  const grouped = rows.filter((i) => !absorbed.has(i)).map((i) => {
    const more = extra.get(sameKey(labelOf(i)));
    return firstOf.get(sameKey(labelOf(i))) === i && more ? { ...i, children: [...kidsOf(i), ...more] } : i;
  });
  // 4) 해본 위시(또는 위시를 해본 일정)를 그날 맨 위로 (하트 다음): 그날의 대표 일로
  const isDone = (i) => i.kind === 'wish' || (i.kind === 'plan' && i.done);
  const rank = (i) => (i.kind === 'date' ? 0 : isDone(i) ? 1 : 2);
  return grouped.map(collapseSame).sort((a, b) => rank(a) - rank(b)); // 같은 순위끼리는 원래 순서 그대로
}
const kidsOf = (i) => i.children || i.visits || [];
// 글자·숫자만 비교 (띄어쓰기·이모지·기호 무시): '경주월드 🎡' = '경주월드'
const sameKey = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const labelOf = (i) => (i.kind === 'visit' ? i.place.name : i.kind === 'wish' ? wishLine(i.wish.content) : i.plan?.title);
// 아래 줄 중 윗줄과 이름이 같은 건 줄을 또 쓰지 않음: 장소면 별점을 윗줄로, 위시면 윗줄을 '해봄'으로, 그 아래 것들은 끌어올림
//   예) 일정 '경주월드 🎡' + 위시 '경주월드 🎡' + 다녀온 곳 '경주월드' ★5.0 → '경주월드 🎡 ★ 5.0' 한 줄
function collapseSame(row) {
  const kids = kidsOf(row);
  if (!kids.length) return row;
  const key = sameKey(labelOf(row));
  const out = { ...row };
  delete out.visits;
  const children = [];
  const walk = (list) => list.forEach((c) => {
    if (key && sameKey(labelOf(c)) === key) {
      if (c.kind === 'visit' && c.rating && out.rating == null) out.rating = c.rating;
      if (c.kind === 'wish' || c.done) out.done = true;
      if (c.until && !out.until) out.until = c.until; // 기간으로 해본 위시면 윗줄에도 기간
      walk(kidsOf(c));
    } else children.push(collapseSame(c));
  });
  walk(kids);
  out.children = children;
  return out;
}
const linksOf = (p) => ({
  placeIds: [...(p.place_ids || []), p.place_id].filter(Boolean),
  wishIds: [...(p.wish_ids || []), p.wish_id].filter(Boolean),
});

// 위시를 '해봤어요'로 바꿀 때 해본 날(기간): 그 위시의 '할 날'(캘린더 일정)이 있으면 그 날로
//   - 오늘까지 지난(또는 오늘인) 할 날이 있으면 그중 가장 최근 묶음 (1.1~1.3처럼 이어진 날이면 그 기간 전체)
//   - 지난 게 없고 앞으로 할 날만 있으면 가장 가까운 묶음 (미리 체크해도 등록한 날로)
//   - 할 날이 없으면 오늘
// 결과: { from, to } (하루면 to null)
export function wishDoneRange(planDays, today) {
  const runs = dayRuns(planDays || []);
  if (!runs.length) return { from: today, to: null };
  const started = runs.filter((r) => r.from <= today);
  const run = started.length ? started[started.length - 1] : runs[0];
  return { from: run.from, to: run.to !== run.from ? run.to : null };
}

// 해본 기간 글자: '12.1~12.3' (한 달 안이면 '12.1~3'), 하루면 null
export function doneRangeLabel(from, until) {
  if (!from || !until || until <= from) return null;
  const md = (d) => `${+d.slice(5, 7)}.${+d.slice(8, 10)}`;
  return from.slice(0, 7) === until.slice(0, 7) ? `${md(from)}~${+until.slice(8, 10)}` : `${md(from)}~${md(until)}`;
}

// 하루 안에서: 해본 위시에 붙은 장소를 같은 날 다녀온 기록은 위시 줄 아래로 합침 (한 일을 두 줄로 안 보여 주게)
// 위시 줄에 visits: [방문 줄들]을 붙이고 그 방문 줄은 뺌. 요약 숫자는 원래 items로 세니 그대로
export function mergeWishVisits(dayItems) {
  const used = new Set();
  const out = dayItems.map((i) => {
    if (i.kind !== 'wish' || i.approx) return i;
    const ids = new Set(i.wish.place_ids || []);
    const vs = dayItems.filter((v) => v.kind === 'visit' && !used.has(v.key) && ids.has(v.place.id));
    if (!vs.length) return i;
    vs.forEach((v) => used.add(v.key));
    return { ...i, visits: vs };
  });
  return out.filter((i) => !used.has(i.key));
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
  if (i.kind === 'wish') return i.wish.kind === 'watch'
    ? `${when}, 🎬 ${wishLine(i.wish.content)} 같이 봤어요`
    : `${when}, ${wishLine(i.wish.content)} 해 봤어요`;
  if (i.kind === 'ticket') return `${when}, 🎫 ${i.ticket.title} 다녀왔어요`;
  const title = (i.plan.title || '').trim();
  if (i.kind === 'date' && (!title || title === '데이트')) return `${when}, 우리 만났던 날이에요 💕`;
  return `${when}, ${i.kind === 'date' ? '💕' : '🗓️'} ${title} 했던 날이에요`;
}

// 위시 #태그 비율: 많은 순 5개(+ 그중 해본 수) + 나머지는 '그 밖' 비율. 태그 단 위시가 없으면 null
function tagTaste(ws) {
  const tagCounts = ws ? countTags(ws, (w) => w.content) : [];
  const tagTotal = tagCounts.reduce((n, [, c]) => n + c, 0);
  if (!tagTotal) return null;
  const top = tagCounts.slice(0, 5).map(([tag, count]) => ({
    tag, count, ratio: count / tagTotal,
    done: ws.filter((w) => w.done && countTags([w.content]).some(([t]) => t === tag)).length,
  }));
  const best = [...top].sort((a, b) => b.done - a.done)[0];
  return { top, rest: tagCounts.slice(5).reduce((n, [, c]) => n + c, 0) / tagTotal, mostDone: best && best.done > 0 ? best.tag : null };
}

// 우리 리포트 (추억 탭 📊): 고른 해의 타임라인 항목으로 대시보드 숫자를 냄
// - 함께한 날: 하트·같이 한 일정·다녀온 곳·해본 위시(날짜 짐작한 건 빼고)가 있는 날 수
// - months: 1~12월 함께한 날 수 / weekdays: 일~토 함께한 날 수
// - themes: 다녀온 기록의 테마 비율, foods: 음식점 기록의 종류 순위 (taste: 제일 많은 음식 종류 → '한식파')
// - areas: 자주 간 동네 TOP3, regulars: 두 번 이상 간 단골 TOP3, bestRated: 별점 TOP3, avgRating
// opts (없으면 그 카드는 빠짐):
//   wishes: 위시 전체(done 포함) → 달성률 (기간과 상관없이 지금까지, 볼 것은 빼고 watched로)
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
  // 우리 취향 막대: 음식점은 종류(한식·일식…)로 쪼개고 나머지는 테마 그대로 → 음식점 한 색으로 몰리지 않게
  // [{ key: 'food:korean' | 'cafe' …, food: 종류|null, theme, label, count, ratio }] 많은 순 6개, 나머지는 tasteRest(비율)
  const mixAll = rank(visits.map((v) => (v.place.theme === 'food'
    ? `food:${foodKind(v.place.category, v.place.name)}` : v.place.theme || 'etc')), 99);
  const tasteMix = mixAll.slice(0, 6).map((t) => {
    const food = t.key.startsWith('food:') ? t.key.slice(5) : null;
    return { ...t, food, theme: food ? 'food' : t.key, label: food ? (food === 'etc' ? '음식 기타' : FOOD_KIND_LABEL[food]) : null, ratio: t.count / visits.length };
  });
  const tasteRest = visits.length ? mixAll.slice(6).reduce((n, t) => n + t.count, 0) / visits.length : 0;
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
  // 볼 것(영화·드라마, kind 'watch')은 달성률·취향에서 빼고 '같이 본 것 N편'으로 따로
  const ws = opts.wishes ? opts.wishes.filter((w) => w.kind !== 'watch') : null;
  const wishRate = ws && ws.length ? { done: ws.filter((w) => w.done).length, total: ws.length } : null;
  const watched = opts.wishes ? opts.wishes.filter((w) => w.kind === 'watch' && w.done).length : 0;
  // 위시 취향: 위시 글의 #태그 비율 (지금까지 전체). 많은 순 5개 + 나머지는 '그 밖'. 태그 단 위시가 없으면 null
  //   할 것(wishTags)·볼 것(watchTags) 따로. mostDone: 제일 많이 해본(본) 태그
  const wishTags = tagTaste(ws);
  const wv = opts.wishes ? opts.wishes.filter((w) => w.kind === 'watch') : null;
  const watchTags = tagTaste(wv);
  const watchRate = wv && wv.length ? { done: watched, total: wv.length } : null;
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
    gaps, wishRate, wishTags, watched, watchRate, watchTags, regions, backlog, restDays,
    days: days.length,
    dates: [...days].sort(), // 함께한 날 목록 (이번 달 리포트 달력 점)
    metDates: [...metSet].sort(), // 하트 찍은 날 목록
    met: metSet.size,
    places: byPlace.size,
    visits: visits.length,
    wishes: items.filter((i) => i.kind === 'wish').length,
    tickets: items.filter((i) => i.kind === 'ticket').length,
    months, peakMonth: months[peak] ? peak + 1 : null,
    weekdays, topWeekday: weekdays[topDay] ? topDay : null,
    themes, foods, taste: foods[0]?.label || null, tasteMix, tasteRest,
    areas, regulars, bestRated,
    avgRating: ratings.length ? avg(ratings) : null,
  };
}

// 이번 달 리포트: 지난달과 비교 줄. cur·prev는 buildReport 결과
// [{ key, label, now, diff, unit }] (지난달에 기록이 하나도 없으면 비교할 게 없어서 [])
export function monthCompare(cur, prev) {
  if (!prev || !(prev.days || prev.visits || prev.wishes)) return [];
  return [
    ['met', '만난 날', '일'],
    ['days', '함께한 날', '일'],
    ['places', '다녀온 곳', '곳'],
    ['newPlaces', '새로 간 곳', '곳'],
  ].map(([key, label, unit]) => ({ key, label, unit, now: cur[key], diff: cur[key] - prev[key] }));
}
// 그 달(ym)에 처음 가 본 곳 수: 다녀온 기록(visit) 중 그 장소의 가장 이른 날이 그 달인 것
export function newPlacesIn(items, ym) {
  const first = new Map();
  items.forEach((i) => {
    if (i.kind !== 'visit' || !i.date) return;
    const d = first.get(i.place.id);
    if (!d || i.date < d) first.set(i.place.id, i.date);
  });
  return [...first.values()].filter((d) => d.startsWith(ym)).length;
}
// '+2일' · '-1곳' · '같아요'
export const diffWord = (d, unit) => (d > 0 ? `+${d}${unit}` : d < 0 ? `${d}${unit}` : '같아요');

// 'YYYY-MM' → 그 달 마지막 날 'YYYY-MM-DD'
export function monthEnd(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}
// 'YYYY-MM' → 한 달 뒤 'YYYY-MM'
export function nextMonthKey(ym) {
  const [y, m] = ym.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}
// 'YYYY-MM' → 한 달 전 'YYYY-MM'
export function prevMonthKey(ym) {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

// 추억 탭 위 '다가오는 우리'(접어 둠): 오늘 뒤 우리 일정을 날짜마다 한 줄로, 가까운 순 max개
// 개인 일정·답 기다리는 제안은 뺌. 제목이 그냥 '데이트'인 하트는 하트만 (그날 다른 일정이 없으면 '데이트')
export function upcomingDays(plans, today, max = 5) {
  const by = new Map();
  (plans || []).forEach((p) => {
    if (!p.day || p.day <= today || p.for_user || p.pending) return;
    const d = by.get(p.day) || { date: p.day, heart: false, titles: [] };
    if (p.is_date) d.heart = true;
    const t = (p.title || '').trim();
    if (t && !(p.is_date && t === '데이트') && !d.titles.includes(t)) d.titles.push(t);
    by.set(p.day, d);
  });
  return [...by.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, max)
    .map((d) => ({ ...d, dday: daysBetween(today, d.date), titles: d.titles.length ? d.titles : ['데이트'] }));
}

// 연말정산 영수증 줄: 리포트(buildReport) 숫자에서 핵심만 한 줄씩 [{ label, value }]. 값이 없는 줄은 뺌
// 고른 해 기준 (리포트 연도 칩을 따라감). TOTAL(함께한 날)은 화면에서 따로
const RECEIPT_WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export function receiptLines(r) {
  // { label, value, tail? }: 이름처럼 길어질 수 있는 건 value, 별점·횟수·거리는 tail로 따로
  //   → 화면·그림에서 value만 …로 줄이고 tail은 늘 보이게 (긴 가게 이름에 별점이 잘려 안 보이던 것)
  const L = [];
  const add = (label, value, tail) => { if (value) L.push(tail ? { label, value, tail } : { label, value }); };
  add('만난 날', r.met > 0 && `${r.met}일`);
  add('다녀온 곳', r.places > 0 && `${r.places}곳${r.visits > r.places ? ` · ${r.visits}번` : ''}`);
  add('제일 자주 간 곳', r.regulars?.[0]?.place.name, r.regulars?.[0] && `${r.regulars[0].count}번`);
  add('자주 간 동네', r.areas?.[0]?.key);
  add('최애 맛집', r.bestRated?.[0]?.place.name, r.bestRated?.[0] && `★${Number(r.bestRated[0].rating).toFixed(1)}`);
  add('우리 입맛', r.taste && `${r.taste}파`);
  add('제일 자주 만난 달', r.peakMonth && `${r.peakMonth}월`);
  add('우리 요일', !r.month && r.topWeekday != null && `${RECEIPT_WEEK[r.topWeekday]}요일파`); // 월별엔 뜻이 없어서 뺌
  add('제일 오래 못 본 날', r.gaps?.longest?.days > 1 && `${r.gaps.longest.days}일`);
  add('제일 멀리 간 곳', r.regions?.farthest?.place.name, r.regions?.farthest && `${Math.round(r.regions.farthest.km)}km`);
  add('해본 위시', r.wishes > 0 && `${r.wishes}개`);
  add('다 쓴 티켓', r.tickets > 0 && `${r.tickets}장`);
  return L;
}
