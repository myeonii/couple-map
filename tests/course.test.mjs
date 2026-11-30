import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCourse, walkMinutes, routeLink } from '../lib/course.js';

// 성수동 근처 가짜 장소들 (위도 0.001 ≈ 111m)
const P = (id, theme, lat, lng) => ({ id, name: id, theme, lat, lng });
const places = [
  P('밥1', 'food', 37.5440, 127.0560),
  P('밥2', 'food', 37.5450, 127.0560),
  P('카페1', 'cafe', 37.5445, 127.0570),
  P('카페2', 'cafe', 37.5460, 127.0580),
  P('놀1', 'fun', 37.5450, 127.0590),
  P('먼밥', 'food', 37.4000, 127.0000), // 너무 멂
  P('숙소', 'stay', 37.5441, 127.0561),
];

test('도보 시간 어림', () => {
  assert.equal(walkMinutes(0), 1);
  assert.equal(walkMinutes(1), 17); // 1km → 1300m / 75 ≈ 17분
  assert.equal(walkMinutes(null), null);
});

test('식사에서 시작: 가까운 카페 → 놀거리', () => {
  const { stops } = buildCourse(places[0], places);
  assert.deepEqual(stops.map((s) => s.place.id), ['밥1', '카페1', '놀1']);
  assert.equal(stops[0].km, null);
  assert.ok(stops[1].km > 0 && stops[1].min >= 1);
});

test('카페에서 시작하면 앞에 식사, 뒤에 놀거리', () => {
  const { stops } = buildCourse(places[2], places);
  assert.equal(stops.map((s) => s.place.theme).join(), 'food,cafe,fun');
  assert.equal(stops[1].place.id, '카페1');
});

test('다른 조합: 두 번째로 가까운 곳', () => {
  const r = buildCourse(places[4], places, { alt: 1 });
  assert.equal(r.canShuffle, true);
  assert.equal(r.stops.at(-1).place.id, '놀1'); // 놀거리에서 시작하면 끝
  assert.notDeepEqual(r.stops.map((s) => s.place.id), buildCourse(places[4], places).stops.map((s) => s.place.id));
});

test('멀리 있는 곳은 빼고, 테마 밖 장소는 맨 앞', () => {
  const r = buildCourse(places[5], places);
  assert.deepEqual(r.stops.map((s) => s.place.id), ['먼밥']); // 3km 안에 아무것도 없음
  assert.equal(buildCourse(places[6], places).stops[0].place.id, '숙소');
  assert.equal(buildCourse({ id: 'x', theme: 'food' }, places).stops.length, 0); // 좌표 없음
});

test('카카오맵 길찾기 링크', () => {
  assert.equal(
    routeLink({ name: 'A, B', lat: 1, lng: 2 }, { name: 'C', lat: 3, lng: 4 }),
    'https://map.kakao.com/link/by/walk/A%2C%20B,1,2/C,3,4',
  );
});
