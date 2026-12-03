import test from 'node:test';
import assert from 'node:assert/strict';
import { kakaoDocToCandidate, nearestSaved, EXPLORE_GROUPS, exploreNeed } from '../lib/places.js';

test('카카오 검색 결과 → 장소 후보 (테마·지역·거리)', () => {
  const c = kakaoDocToCandidate({
    id: '123', place_name: '연남 파스타', road_address_name: '서울 마포구 동교로 1', address_name: '서울 마포구 연남동 1-1',
    x: '126.92', y: '37.56', category_name: '음식점 > 양식 > 이탈리안', category_group_code: 'FD6',
    place_url: 'http://place.map.kakao.com/123', distance: '420',
  });
  assert.equal(c.kakaoId, '123');
  assert.equal(c.address, '서울 마포구 동교로 1');
  assert.equal(c.theme, 'food');
  assert.equal(c.sido, '서울');
  assert.equal(c.sigungu, '마포구');
  assert.equal(c.lat, 37.56);
  assert.equal(c.distance, 420);
  assert.equal(kakaoDocToCandidate({ id: '1', place_name: 'x', x: '1', y: '1' }).distance, null);
});

test('제일 가까운 저장한 곳 (좌표 없는 곳은 빼고)', () => {
  const places = [
    { id: 'seoul', lat: 37.56, lng: 126.97 },
    { id: 'busan', lat: 35.1, lng: 129.04 },
    { id: 'none', lat: null, lng: null },
  ];
  const n = nearestSaved({ lat: 35.2, lng: 129.0 }, places);
  assert.equal(n.p.id, 'busan');
  assert.ok(n.km < 15);
  assert.equal(nearestSaved(null, places), null);
  assert.equal(nearestSaved({ lat: 35, lng: 129 }, []), null);
  assert.deepEqual(EXPLORE_GROUPS.fun, ['AT4', 'CT1']);
});

test('둘러보기는 타지 + 근처에 저장한 곳이 두 곳 이하일 때만', () => {
  // 서울에 잔뜩, 부산에 한 곳
  const seoul = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, lat: 37.55 + i * 0.01, lng: 126.95 + i * 0.01 }));
  const places = [...seoul, { id: 'busan', lat: 35.16, lng: 129.06 }];
  assert.equal(exploreNeed({ lat: 37.57, lng: 126.98 }, places).show, false); // 서울: 우리 동네
  const busan = exploreNeed({ lat: 35.16, lng: 129.07 }, places);
  assert.equal(busan.show, true);  // 부산: 타지 + 저장한 곳 1곳뿐
  assert.equal(busan.near, 1);
  assert.equal(busan.nearest.p.id, 'busan');
  // 타지라도 근처에 세 곳 넘게 저장해 뒀으면 안 띄움
  const busan3 = [...places, ...[1, 2, 3].map((i) => ({ id: `b${i}`, lat: 35.16 + i * 0.005, lng: 129.06 }))];
  assert.equal(exploreNeed({ lat: 35.16, lng: 129.07 }, busan3).show, false);
  assert.equal(exploreNeed(null, places).show, false);
  assert.equal(exploreNeed({ lat: 35, lng: 129 }, []).show, false);
});
