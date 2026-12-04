import test from 'node:test';
import assert from 'node:assert/strict';
import { visitsOrLegacy, buildTimeline, groupByDay, planCoversPlace, visitsOnDay, timelineYears, inYear, groupByMonth, summarize, monthLabel, pickMemory, memoryLine, buildReport } from '../lib/memories.js';

const places = [
  { id: 'p1', name: '성수 감자탕', theme: 'food', region_sido: '서울', region_sigungu: '성동구', status: 'visited', visited_on: '2026-11-02', rating: 4.5, review: '맛있다', created_at: '2026-01-01T00:00:00Z' },
  { id: 'p2', name: '블루보틀', theme: 'cafe', region_sido: '서울', region_sigungu: '성동구', status: 'visited', created_at: '2026-01-01T00:00:00Z' },
  { id: 'p3', name: '해운대', theme: 'fun', region_sido: '부산', region_sigungu: '해운대구', status: 'want', created_at: '2026-01-01T00:00:00Z' },
];
const visits = [
  { id: 'v1', place_id: 'p1', visited_on: '2026-11-02', rating: '4.5', review: '맛있다', created_at: '2026-11-02T10:00:00Z' },
  { id: 'v2', place_id: 'p1', visited_on: '2025-12-24', rating: '3.0', review: null, created_at: '2025-12-24T10:00:00Z' },
  { id: 'v3', place_id: 'p2', visited_on: '2026-11-20', rating: null, review: null, created_at: '2026-11-20T10:00:00Z' },
  { id: 'v4', place_id: 'gone', visited_on: '2026-10-01', rating: '5', created_at: '2026-10-01T10:00:00Z' }, // 지운 장소
  { id: 'v5', place_id: 'p2', visited_on: null, rating: null, created_at: '2026-06-01T10:00:00Z' },
];
const wishes = [
  { id: 'w1', content: '한강 피크닉', done: true, done_on: '2026-11-10', updated_at: '2026-11-10T00:00:00Z' },
  { id: 'w2', content: '스카이다이빙', done: false, done_on: null, updated_at: '2026-11-10T00:00:00Z' },
  { id: 'w3', content: '등산', done: true, done_on: null, updated_at: '2026-09-03T05:00:00Z' }, // 날짜 없으면 고친 날
];
const bookings = [
  { id: 'b1', title: '뮤지컬', used: true, starts_on: '2026-11-15', ends_on: null, created_at: '2026-10-01T00:00:00Z' },
  { id: 'b2', title: '콘서트', used: false, starts_on: '2026-12-25', created_at: '2026-10-01T00:00:00Z' },
];

test('타임라인: 세 종류를 최근 순으로, 지운 장소·안 한 위시·안 쓴 티켓은 빼고, 날짜 없는 건 맨 뒤', () => {
  const t = buildTimeline({ visits, places, wishes, bookings });
  assert.deepEqual(t.map((i) => i.key), ['v-v3', 'b-b1', 'w-w1', 'v-v1', 'w-w3', 'v-v2', 'v-v5']);
  assert.equal(t.find((i) => i.key === 'v-v1').rating, 4.5); // 문자열 별점을 숫자로
  assert.equal(t.find((i) => i.key === 'w-w3').date, '2026-09-03');
});

test('visits 테이블이 없으면 다녀온 장소 요약 칸을 한 번 방문으로', () => {
  const v = visitsOrLegacy(null, places);
  assert.deepEqual(v.map((x) => x.place_id), ['p1', 'p2']);
  assert.equal(visitsOrLegacy(visits, places), visits);
});

test('연도 고르기·월별 묶기', () => {
  const t = buildTimeline({ visits, places, wishes, bookings });
  assert.deepEqual(timelineYears(t), ['2026', '2025']);
  assert.equal(inYear(t, '2025').length, 1);
  assert.equal(inYear(t, 'all').length, t.length);
  const g = groupByMonth(inYear(t, 'all'));
  assert.deepEqual(g.map((x) => [x.month, x.items.length]), [['2026-11', 4], ['2026-09', 1], ['2025-12', 1], [null, 1]]);
});

test('요약: 곳·번·테마·동네·별점 최고', () => {
  const s = summarize(inYear(buildTimeline({ visits, places, wishes, bookings }), '2026'));
  assert.equal(s.places, 2);
  assert.equal(s.visits, 2);
  assert.equal(s.wishes, 2);
  assert.equal(s.tickets, 1);
  assert.equal(s.topArea.name, '서울 성동구');
  assert.equal(s.best.place.id, 'p1');
  assert.equal(s.best.rating, 4.5);
});

test('요약: 한 번 간 동네는 자주 간 동네로 안 침, 아무것도 없으면 비어 있음', () => {
  const s = summarize(inYear(buildTimeline({ visits, places, wishes, bookings }), '2025'));
  assert.equal(s.topArea, null);
  assert.equal(s.topTheme.theme, 'food');
  const e = summarize([]);
  assert.equal(e.places, 0);
  assert.equal(e.best, null);
  assert.equal(e.topTheme, null);
});

test('월 이름: 올해면 월만', () => {
  assert.equal(monthLabel('2026-11', '2026'), '11월');
  assert.equal(monthLabel('2025-03', '2026'), '2025년 3월');
  assert.equal(monthLabel(null, '2026'), '날짜 없음');
});

const plans = [
  { id: 'd1', day: '2026-11-02', title: '데이트', is_date: true, created_at: '2026-10-30T00:00:00Z' },   // 감자탕 간 날
  { id: 'd2', day: '2026-11-07', title: '데이트', is_date: true, created_at: '2026-11-01T00:00:00Z' },   // 배달 시켜 먹은 날 (장소·위시 없음)
  { id: 'p1', day: '2026-11-07', title: '넷플릭스 정주행', is_date: false, created_at: '2026-11-01T00:00:00Z' },
  { id: 'me', day: '2026-11-08', title: '야간 근무', is_date: false, for_user: 'u1', created_at: '2026-11-01T00:00:00Z' }, // 한 사람 일정
  { id: 'pp', day: '2026-11-09', title: '전시 볼래?', is_date: false, pending: true, created_at: '2026-11-01T00:00:00Z' }, // 제안
  { id: 'fu', day: '2026-12-25', title: '데이트', is_date: true, created_at: '2026-11-01T00:00:00Z' },   // 아직 안 온 날
];

test('캘린더: 지난 데이트 날·같이 한 일정만 (한 사람 일정·제안·앞으로 올 날은 빼고)', () => {
  const t = buildTimeline({ plans, today: '2026-12-03' });
  assert.deepEqual(t.map((i) => i.key), ['p-d2', 'p-p1', 'p-d1']);
  assert.deepEqual(t.map((i) => i.kind), ['date', 'plan', 'date']);
});

test('하루씩 묶기: 같은 날은 데이트·일정 → 다녀온 곳 순, 하트 찍은 날 표시', () => {
  const t = buildTimeline({ visits, places, wishes, bookings, plans, today: '2026-12-03' });
  const days = groupByDay(inYear(t, '2026'));
  const nov2 = days.find((d) => d.date === '2026-11-02');
  assert.deepEqual(nov2.items.map((i) => i.key), ['p-d1', 'v-v1']);
  assert.equal(nov2.isDate, true);
  const nov7 = days.find((d) => d.date === '2026-11-07');
  assert.deepEqual(nov7.items.map((i) => i.kind), ['date', 'plan']);
  assert.equal(days.find((d) => d.date === '2026-11-20').isDate, false);
});

test('만난 날: 캘린더 하트(데이트 날)만 셈 (앞으로 올 하트는 빼고)', () => {
  const t = buildTimeline({ visits, places, wishes, bookings, plans, today: '2026-12-03' });
  // 2026: 11-02·11-07 하트 / 12-25는 아직 안 옴 / 장소·위시·티켓만 있는 날은 안 침
  assert.equal(summarize(inYear(t, '2026')).days, 2);
});

test('일정 제목이 그날 다녀온 곳 이름과 똑같을 때만 일정 줄을 빼고, 나머지 일정은 남김', () => {
  const ps = [
    { id: 'x1', day: '2026-11-02', title: '감자탕 먹기', is_date: false, place_ids: ['p1'] },   // 장소 붙인 일정 → 남김 (화면에서 합침)
    { id: 'x2', day: '2026-11-20', title: '블루보틀', is_date: false },                          // 이름이 같은 일정 → 뺌
    { id: 'x3', day: '2026-11-10', title: '피크닉', is_date: false, wish_ids: ['w1'] },           // 위시 붙인 일정 → 남김
    { id: 'x4', day: '2026-11-02', title: '영화', is_date: false, place_ids: ['p3'] },
  ];
  const keys = buildTimeline({ visits, places, wishes, plans: ps, today: '2026-12-03' }).map((i) => i.key);
  assert.ok(!keys.includes('p-x2'));
  assert.ok(keys.includes('p-x1') && keys.includes('p-x3') && keys.includes('p-x4'));
  assert.ok(keys.includes('v-v1') && keys.includes('v-v3') && keys.includes('w-w1'));
});

test('mergeDay: 일정에 붙인 장소 방문·위시는 일정 줄 아래로, 위시에 붙은 방문은 위시 아래로', async () => {
  const { mergeDay } = await import('../lib/memories.js');
  const p1 = { id: 'p1', name: 'A' }, p2 = { id: 'p2', name: 'B' }, p3 = { id: 'p3', name: 'C' };
  const items = [
    { key: 'p-1', kind: 'plan', plan: { title: '성수 데이트', place_ids: ['p1'], wish_id: 'w1' } },
    { key: 'v-1', kind: 'visit', place: p1 },
    { key: 'v-2', kind: 'visit', place: p2 },
    { key: 'v-3', kind: 'visit', place: p3 },
    { key: 'w-1', kind: 'wish', wish: { id: 'w1', place_ids: ['p2'] } },
  ];
  const out = mergeDay(items);
  // 안 붙인 v-3은 따로 (위시를 해본 일정이 그날 맨 위)
  assert.deepEqual(out.map((i) => i.key), ['p-1', 'v-3']);
  assert.deepEqual(out[0].children.map((c) => c.key), ['v-1', 'w-1']);
  assert.deepEqual(out[0].children[1].children.map((v) => v.key), ['v-2']);
});

test('mergeDay: 관련 없는 일정·다녀온 곳은 따로, 해본 위시(일정)는 하트 다음 맨 위로', async () => {
  const { mergeDay } = await import('../lib/memories.js');
  const p1 = { id: 'p1', name: '칼국수' };
  const items = [
    { key: 'd-1', kind: 'date', plan: { title: '데이트' } },
    { key: 'p-2', kind: 'plan', plan: { title: '금강신관공원 자전거' } },
    { key: 'v-1', kind: 'visit', place: p1 },
    { key: 'w-1', kind: 'wish', wish: { id: 'w1', content: '공주' } },
  ];
  const out = mergeDay(items);
  assert.deepEqual(out.map((i) => i.key), ['d-1', 'w-1', 'p-2', 'v-1']);
});

test('mergeDay: 일정·위시·다녀온 곳 이름이 다 같으면 한 줄 + 별점 (이모지·띄어쓰기 무시)', async () => {
  const { mergeDay } = await import('../lib/memories.js');
  const p1 = { id: 'p1', name: '경주월드' };
  const items = [
    { key: 'p-1', kind: 'plan', plan: { title: '경주월드 🎡', place_ids: ['p1'] } },
    { key: 'v-1', kind: 'visit', place: p1, rating: 5 },
    { key: 'w-1', kind: 'wish', wish: { id: 'w1', content: '경주월드🎡', place_ids: ['p1'] } },
  ];
  const out = mergeDay(items);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].children, []);
  assert.equal(out[0].rating, 5);
  assert.ok(out[0].kind === 'wish' || out[0].done); // 해본 위시 줄(또는 해봄 표시된 일정)
});

test('mergeDay: 일정 제목이 붙인 위시 글과 같으면 위시 줄은 또 안 쓰고 그 위시의 장소만 일정 아래로', async () => {
  const { mergeDay } = await import('../lib/memories.js');
  const p1 = { id: 'p1', name: 'A' };
  const items = [
    { key: 'p-1', kind: 'plan', plan: { title: '한강 피크닉', wish_id: 'w1', place_ids: ['p1'] } },
    { key: 'v-1', kind: 'visit', place: p1 },
    { key: 'w-1', kind: 'wish', wish: { id: 'w1', content: '한강 피크닉 #여름', place_ids: ['p1'] } },
  ];
  const out = mergeDay(items);
  assert.deepEqual(out.map((i) => i.key), ['p-1']);
  assert.deepEqual(out[0].children.map((c) => c.key), ['v-1']);
  assert.equal(out[0].done, true);
});

test('일정이 장소를 가리키는지: 붙인 장소·예전 place_id·같은 이름', () => {
  const place = { id: 'p1', name: '성수 감자탕' };
  assert.equal(planCoversPlace({ title: '저녁', place_ids: ['p1'] }, place), true);
  assert.equal(planCoversPlace({ title: '저녁', place_id: 'p1' }, place), true);
  assert.equal(planCoversPlace({ title: '성수감자탕' }, place), true);
  assert.equal(planCoversPlace({ title: '영화', place_ids: ['p3'] }, place), false);
});

test('그날 다녀온 곳: 날짜 맞는 기록만, 지운 장소는 빼고', () => {
  const r = visitsOnDay(visits, places, '2026-11-02');
  assert.deepEqual(r.map((x) => x.place.id), ['p1']);
  assert.deepEqual(visitsOnDay(visits, places, '2026-10-01'), []); // v4는 지운 장소
  assert.deepEqual(visitsOnDay(null, places, '2026-11-02'), []);
});

test('추억 꺼내기: N년 전 오늘이 있으면 그것, 없으면 날짜 있는 것 중 (짐작한 날짜·앞으로 올 날은 빼고)', () => {
  const place = { id: 'p1', name: '라멘집' };
  const items = [
    { kind: 'visit', date: '2026-05-01', place, review: '국물 최고' },
    { kind: 'wish', date: '2026-04-01', approx: true, wish: { content: '캠핑 #여행' } },
    { kind: 'date', date: '2025-12-03', plan: { title: '데이트' } },
    { kind: 'plan', date: '2027-01-01', plan: { title: '여행' } },
    { kind: 'ticket', date: null, ticket: { title: '공연' } },
  ];
  assert.equal(pickMemory(items, '2026-12-03', () => 0.99).kind, 'date'); // 1년 전 오늘 먼저
  assert.equal(pickMemory(items, '2026-12-04', () => 0.99).date, '2025-12-03');
  assert.equal(pickMemory(items, '2026-12-04', () => 0).kind, 'visit');
  assert.equal(pickMemory([], '2026-12-03'), null);
});

test('추억 꺼내기 문구: 날짜 표현과 종류별 한 줄 (위시 태그는 뺌)', () => {
  const t = '2026-12-03';
  assert.equal(memoryLine({ kind: 'date', date: '2025-12-03', plan: { title: '데이트' } }, t), '1년 전 오늘, 우리 만났던 날이에요 💕');
  assert.equal(memoryLine({ kind: 'visit', date: '2026-05-01', place: { name: '라멘집' }, review: '국물 최고' }, t), '5월 1일, 📍 라멘집 갔던 거 기억나요? "국물 최고"');
  assert.equal(memoryLine({ kind: 'wish', date: '2025-04-02', wish: { content: '캠핑 #여행' } }, t), '2025년 4월 2일, 캠핑 해 봤어요');
  assert.equal(memoryLine({ kind: 'plan', date: '2026-11-30', plan: { title: '집들이' } }, t), '11월 30일, 🗓️ 집들이 했던 날이에요');
});

test('우리 리포트: 함께한 날·달·요일·취향·단골·별점', () => {
  const a = { id: 'a', name: '국밥집', theme: 'food', category: '음식점 > 한식 > 국밥', region_sido: '서울', region_sigungu: '마포구' };
  const b = { id: 'b', name: '연남 포차', theme: 'food', category: '음식점 > 술집', region_sido: '서울', region_sigungu: '마포구' };
  const c = { id: 'c', name: '카페', theme: 'cafe', region_sido: '서울', region_sigungu: '종로구' };
  const items = [
    { kind: 'visit', date: '2026-05-02', place: a, rating: 4.5 }, // 토
    { kind: 'visit', date: '2026-05-09', place: a, rating: 3.5 }, // 토
    { kind: 'visit', date: '2026-05-09', place: c, rating: 5 },
    { kind: 'visit', date: '2026-03-01', place: b },              // 일
    { kind: 'date', date: '2026-05-09', plan: { title: '데이트' } },
    { kind: 'wish', date: '2026-04-01', approx: true, wish: { id: 'w1', content: '캠핑' } },
    { kind: 'wish', date: '2026-06-06', wish: { id: 'w2', content: '불꽃놀이' } },
    { kind: 'ticket', date: '2026-07-01', ticket: { title: '공연' } },
  ];
  const r = buildReport(items);
  assert.equal(r.days, 4); // 5/2, 5/9, 3/1, 6/6 (짐작한 위시·티켓 날은 빼고)
  assert.equal(r.met, 1);
  assert.equal(r.places, 3);
  assert.equal(r.visits, 4);
  assert.equal(r.peakMonth, 5);
  assert.equal(r.topWeekday, 6);
  assert.equal(r.themes[0].key, 'food');
  assert.equal(r.themes[0].ratio, 0.75);
  assert.equal(r.taste, '한식');
  // 우리 취향 막대: 음식점은 종류로 쪼갬
  assert.ok(r.tasteMix.every((t) => t.key !== 'food'));
  assert.ok(r.tasteMix.some((t) => t.food === 'korean' && t.label === '한식'));
  assert.ok(Math.abs(r.tasteMix.reduce((n, t) => n + t.ratio, 0) + r.tasteRest - 1) < 1e-9);
  assert.deepEqual(r.areas[0], { key: '서울 마포구', count: 3 });
  assert.equal(r.regulars[0].place.id, 'a');
  assert.equal(r.regulars[0].count, 2);
  // 별점은 음식점만: 카페(★5)는 빠지고 국밥집(4.5·3.5 평균 4)만
  assert.equal(r.bestRated.length, 1);
  assert.equal(r.bestRated[0].place.id, 'a');
  assert.equal(r.bestRated[0].rating, 4);
  assert.equal(r.avgRating, 4);
});

test('우리 리포트: 기록이 없으면 0과 빈 값', () => {
  const r = buildReport([]);
  assert.equal(r.days, 0);
  assert.equal(r.peakMonth, null);
  assert.equal(r.topWeekday, null);
  assert.equal(r.taste, null);
  assert.equal(r.avgRating, null);
  assert.deepEqual(r.regulars, []);
});

test('우리 리포트: 만남 간격·위시 달성률·지역·소화율·쉬는 날 활용', () => {
  const a = { id: 'a', name: '서울집', theme: 'food', region_sido: '서울', region_sigungu: '마포구', lat: 37.55, lng: 126.92 };
  const b = { id: 'b', name: '강릉집', theme: 'food', region_sido: '강원', region_sigungu: '강릉시', lat: 37.75, lng: 128.9 };
  const items = [
    { kind: 'visit', date: '2026-05-01', place: a },
    { kind: 'visit', date: '2026-05-05', place: a },
    { kind: 'visit', date: '2026-05-15', place: b },
  ];
  const places = [
    { ...a, status: 'visited', created_at: '2026-04-01T00:00:00Z' },
    { ...b, status: 'visited', created_at: '2026-04-02T00:00:00Z' },
    { id: 'c', name: '묵힌 곳', status: 'want', created_at: '2026-01-10T00:00:00Z' },
    { id: 'd', name: '새 곳', status: 'want', created_at: '2026-11-01T00:00:00Z' },
  ];
  const r = buildReport(items, {
    wishes: [{ done: true }, { done: false }, { done: true }, { done: false }],
    places, today: '2026-12-03',
    home: { lat: 37.56, lng: 126.97 },
    offDays: ['2026-05-05', '2026-05-09', '2026-05-15'],
  });
  assert.deepEqual(r.gaps, { avg: 7, longest: { days: 10, from: '2026-05-05', to: '2026-05-15' } });
  assert.deepEqual(r.wishRate, { done: 2, total: 4 });
  assert.equal(r.regions.sidos, 2);
  assert.equal(r.regions.sigungus, 2);
  assert.equal(r.regions.farthest.place.id, 'b');
  assert.equal(r.backlog.total, 4);
  assert.equal(r.backlog.visited, 2);
  assert.deepEqual(r.restDays, { total: 3, met: 0 }); // 하트 찍은 날이 없어서 (다녀온 기록만으론 안 셈)
});

test('우리 리포트: 추가 정보가 없으면 그 카드는 비어 있음', () => {
  const r = buildReport([{ kind: 'date', date: '2026-05-01', plan: { title: '데이트' } }]);
  assert.equal(r.gaps, null); // 하루뿐이면 간격 없음
  assert.equal(r.wishRate, null);
  assert.equal(r.regions, null);
  assert.equal(r.backlog, null);
  assert.equal(r.restDays, null);
});

test('우리 리포트: 만남 간격은 사귄 첫날부터', () => {
  const items = ['2026-01-01', '2026-09-26', '2026-09-30', '2026-10-02'].map((d) => ({ kind: 'date', date: d, plan: { title: '데이트' } }));
  assert.equal(buildReport(items).gaps.longest.days, 268); // 첫날 기준이 없으면 1월~9월 공백이 잡힘
  const r = buildReport(items, { startedOn: '2026-09-26' });
  assert.deepEqual(r.gaps, { avg: 3, longest: { days: 4, from: '2026-09-26', to: '2026-09-30' } });
});

test('우리 리포트: 둘 다 쉬는 날 중 만난 날은 하트 찍은 날 기준, 사귄 첫날부터', () => {
  const place = { id: 'a', name: '카페', theme: 'cafe' };
  const items = [
    { kind: 'date', date: '2026-10-03', plan: { title: '데이트' } },
    { kind: 'visit', date: '2026-10-04', place }, // 하트 없이 다녀온 기록만 → 만난 날로 안 셈
  ];
  const r = buildReport(items, { offDays: ['2026-09-01', '2026-10-03', '2026-10-04', '2026-10-10'], startedOn: '2026-09-26' });
  assert.deepEqual(r.restDays, { total: 3, met: 1 });
});

test('요약: 별점 최고는 음식점만', () => {
  const cafe = { id: 'c', name: '카페', theme: 'cafe' };
  const food = { id: 'f', name: '파스타', theme: 'food' };
  const s = summarize([{ kind: 'visit', date: '2026-05-01', place: cafe, rating: 5 }, { kind: 'visit', date: '2026-05-02', place: food, rating: 3.5 }]);
  assert.equal(s.best.place.id, 'f');
  assert.equal(summarize([{ kind: 'visit', date: '2026-05-01', place: cafe, rating: 5 }]).best, null);
});


test('mergeWishVisits: 해본 위시에 붙은 장소의 같은 날 방문은 위시 줄 아래로', async () => {
  const { mergeWishVisits } = await import('../lib/memories.js');
  const p1 = { id: 'p1', name: 'A' }, p2 = { id: 'p2', name: 'B' };
  const items = [
    { key: 'v-1', kind: 'visit', place: p1 },
    { key: 'v-2', kind: 'visit', place: p2 },
    { key: 'w-1', kind: 'wish', wish: { id: 'w1', place_ids: ['p1'] } },
  ];
  const out = mergeWishVisits(items);
  assert.deepEqual(out.map((i) => i.key), ['v-2', 'w-1']);
  assert.deepEqual(out[1].visits.map((v) => v.key), ['v-1']);
  // 날짜 짐작한 위시·장소 없는 위시는 그대로
  const approx = [{ key: 'v-1', kind: 'visit', place: p1 }, { key: 'w-1', kind: 'wish', approx: true, wish: { place_ids: ['p1'] } }];
  assert.equal(mergeWishVisits(approx).length, 2);
});

test('wishDoneRange: 할 날이 있으면 그 날(이어진 며칠이면 기간 전체)로', async () => {
  const { wishDoneRange, doneRangeLabel } = await import('../lib/memories.js');
  const T = '2026-12-04';
  assert.deepEqual(wishDoneRange(['2026-12-01', '2026-12-02', '2026-12-03'], T), { from: '2026-12-01', to: '2026-12-03' });
  assert.deepEqual(wishDoneRange(['2026-12-03'], T), { from: '2026-12-03', to: null });
  assert.deepEqual(wishDoneRange(['2026-11-01'], T), { from: '2026-11-01', to: null });   // 오래전이어도 등록한 날
  assert.deepEqual(wishDoneRange(['2026-12-03', '2026-12-04', '2026-12-05'], T), { from: '2026-12-03', to: '2026-12-05' }); // 진행 중인 기간 전체
  assert.deepEqual(wishDoneRange(['2026-12-01', '2026-12-10'], T), { from: '2026-12-01', to: null }); // 지난 것 우선
  assert.deepEqual(wishDoneRange(['2026-12-20', '2026-12-10', '2026-12-11'], T), { from: '2026-12-10', to: '2026-12-11' }); // 앞으로만 있으면 가장 가까운
  assert.deepEqual(wishDoneRange([], T), { from: T, to: null });
  assert.equal(doneRangeLabel('2026-12-01', '2026-12-03'), '12.1~3');
  assert.equal(doneRangeLabel('2026-11-30', '2026-12-02'), '11.30~12.2');
  assert.equal(doneRangeLabel('2026-12-01', null), null);
});

test('upcomingDays: 오늘 뒤 우리 일정만 날짜마다 한 줄, 가까운 순', async () => {
  const { upcomingDays } = await import('../lib/memories.js');
  const today = '2026-12-04';
  const r = upcomingDays([
    { day: '2026-12-04', title: '오늘 것' },
    { day: '2026-12-10', title: '공주여행' },
    { day: '2026-12-05', is_date: true, title: '데이트' },
    { day: '2026-12-10', title: '러닝' },
    { day: '2026-12-10', is_date: true, title: '데이트' },
    { day: '2026-12-06', title: '내 약속', for_user: 'u1' },
    { day: '2026-12-07', title: '제안', pending: true },
  ], today);
  assert.deepEqual(r.map((d) => [d.date, d.dday, d.heart, d.titles]), [
    ['2026-12-05', 1, true, ['데이트']],
    ['2026-12-10', 6, true, ['공주여행', '러닝']],
  ]);
  assert.equal(upcomingDays([{ day: '2026-12-05', title: 'a' }, { day: '2026-12-06', title: 'b' }], today, 1).length, 1);
});

test('우리 리포트: 위시 취향은 #태그 비율 (많은 순 5개 + 그 밖)', () => {
  const ws = [
    { content: '공주 #여행', done: true }, { content: '부산 #여행 #바다', done: false },
    { content: '보드게임 #실내', done: true }, { content: '태그 없음', done: false },
    { content: '#a', done: false }, { content: '#b', done: false }, { content: '#c', done: false }, { content: '#d', done: false },
  ];
  const r = buildReport([], { wishes: ws });
  assert.equal(r.wishTags.top[0].tag, '여행');
  assert.equal(r.wishTags.top[0].count, 2);
  assert.equal(r.wishTags.top.length, 5);
  assert.ok(Math.abs(r.wishTags.top[0].ratio - 2 / 8) < 1e-9);
  assert.ok(Math.abs(r.wishTags.rest - 2 / 8) < 1e-9);
  assert.equal(r.wishTags.mostDone, '여행'); // 여행 1 · 실내 1 → 같으면 많이 쓴 태그가 먼저
  assert.equal(buildReport([], { wishes: [{ content: '태그 없음' }] }).wishTags, null);
});

test('리포트: 볼 것은 위시 달성률에서 빼고 같이 본 편수로', async () => {
  const { buildReport } = await import('../lib/memories.js');
  const r = buildReport([], { wishes: [
    { id: 1, content: '강릉 여행', done: true },
    { id: 2, content: '캠핑', done: false, kind: 'do' },
    { id: 3, content: '듄', done: true, kind: 'watch' },
    { id: 4, content: '오펜하이머', done: false, kind: 'watch' },
  ] });
  assert.deepEqual(r.wishRate, { done: 1, total: 2 });
  assert.equal(r.watched, 1);
});

test('리포트: 볼 것 취향·같이 본 비율은 볼 것만으로', async () => {
  const { buildReport } = await import('../lib/memories.js');
  const r = buildReport([], { wishes: [
    { id: 1, content: '강릉 #여행', done: true },
    { id: 2, content: '듄 #영화', done: true, kind: 'watch' },
    { id: 3, content: '오펜하이머 #영화', done: false, kind: 'watch' },
    { id: 4, content: '흑백요리사 #예능', done: false, kind: 'watch' },
  ] });
  assert.deepEqual(r.watchRate, { done: 1, total: 3 });
  assert.equal(r.watchTags.top[0].tag, '영화');
  assert.equal(r.watchTags.mostDone, '영화');
  assert.equal(r.wishTags.top.length, 1); // 할 것 취향엔 #여행만
  assert.equal(buildReport([], { wishes: [{ content: '캠핑' }] }).watchTags, null);
});

test('연말정산 줄: 값 있는 것만, 순서대로', async () => {
  const { receiptLines } = await import('../lib/memories.js');
  const lines = receiptLines({
    met: 12, places: 5, visits: 7, regulars: [{ place: { name: '성수 카페' }, count: 3 }], areas: [{ key: '서울 성동구', count: 4 }],
    bestRated: [{ place: { name: '한옥집' }, rating: 4.75 }], taste: '한식', peakMonth: 5, topWeekday: 6,
    gaps: { avg: 3, longest: { days: 12 } }, regions: { farthest: { place: { name: '해운대' }, km: 320.4 } }, wishes: 0, tickets: 2,
  });
  assert.deepEqual(lines.map((l) => l.label), ['만난 날', '다녀온 곳', '제일 자주 간 곳', '자주 간 동네', '최애 맛집', '우리 입맛', '제일 자주 만난 달', '우리 요일', '제일 오래 못 본 날', '제일 멀리 간 곳', '다 쓴 티켓']);
  assert.equal(lines[1].value, '5곳 · 7번');
  assert.deepEqual(lines[4], { label: '최애 맛집', value: '한옥집', tail: '★4.8' }); // 별점은 이름이 길어도 안 잘리게 따로
  assert.equal(lines[7].value, '토요일파');
  assert.equal(lines[9].value, '해운대');
  assert.equal(lines[9].tail, '320km');
  assert.equal(lines[2].tail, '3번');
  assert.deepEqual(receiptLines({ met: 0, places: 0, visits: 0, wishes: 0, tickets: 0 }), []);
});

test('이번 달 리포트: 지난달 비교 · 달 키', async () => {
  const { monthCompare, diffWord, prevMonthKey } = await import('../lib/memories.js');
  assert.equal(prevMonthKey('2026-12'), '2026-11');
  assert.equal(prevMonthKey('2027-01'), '2026-12');
  const cur = { met: 5, days: 7, places: 3, visits: 4, wishes: 1, newPlaces: 2 };
  assert.deepEqual(monthCompare(cur, { met: 0, days: 0, places: 0, visits: 0, wishes: 0 }), []); // 지난달 기록 없음
  const rows = monthCompare(cur, { met: 3, days: 7, places: 4, visits: 4, wishes: 0, newPlaces: 3 });
  assert.deepEqual(rows.map((x) => [x.key, x.now, x.diff]), [['met', 5, 2], ['days', 7, 0], ['places', 3, -1], ['newPlaces', 2, -1]]);
  assert.equal(diffWord(2, '일'), '+2일');
  assert.equal(diffWord(-1, '곳'), '-1곳');
  assert.equal(diffWord(0, '일'), '같아요');
});

test('리포트: 함께한 날·하트 날 목록', async () => {
  const { buildReport } = await import('../lib/memories.js');
  const r = buildReport([
    { kind: 'date', date: '2026-12-03' },
    { kind: 'plan', date: '2026-12-01' },
    { kind: 'date', date: '2026-12-01' },
  ]);
  assert.deepEqual(r.dates, ['2026-12-01', '2026-12-03']);
  assert.deepEqual(r.metDates, ['2026-12-01', '2026-12-03']);
});

test('타임라인: 볼 것만 붙은 일정은 watch', async () => {
  const { mergeDay } = await import('../lib/memories.js');
  const plan = { key: 'p1', kind: 'plan', date: '2026-12-01', plan: { title: '영화', wish_id: 'w1', wish_ids: ['w1'] } };
  const wish = { key: 'w1', kind: 'wish', date: '2026-12-01', wish: { id: 'w1', content: '듄 #영화', kind: 'watch' } };
  const [row] = mergeDay([plan, wish]);
  assert.equal(row.done, true);
  assert.equal(row.watch, true);
  const [row2] = mergeDay([plan, { ...wish, wish: { ...wish.wish, kind: 'do' } }]);
  assert.equal(row2.watch, false);
});

test('월별 리포트: 달 끝 날 · 다음 달', async () => {
  const { monthEnd, nextMonthKey } = await import('../lib/memories.js');
  assert.equal(monthEnd('2026-02'), '2026-02-28');
  assert.equal(monthEnd('2028-02'), '2028-02-29');
  assert.equal(monthEnd('2026-11'), '2026-11-30');
  assert.equal(nextMonthKey('2026-12'), '2027-01');
  assert.equal(nextMonthKey('2026-09'), '2026-10');
});

test('월별 리포트: 그 달에 처음 가 본 곳', async () => {
  const { newPlacesIn } = await import('../lib/memories.js');
  const v = (id, date) => ({ kind: 'visit', date, place: { id } });
  const items = [v('a', '2026-12-02'), v('a', '2026-11-20'), v('b', '2026-12-05'), v('c', '2026-12-06'), v('c', '2026-12-09'), { kind: 'date', date: '2026-12-01' }];
  assert.equal(newPlacesIn(items, '2026-12'), 2); // a는 11월에 처음 → 빠짐
  assert.equal(newPlacesIn(items, '2026-11'), 1);
  assert.equal(newPlacesIn(items, '2026-10'), 0);
});
