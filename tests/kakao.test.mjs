import test from 'node:test';
import assert from 'node:assert/strict';
import { kakaoDocToCandidate } from '../lib/places.js';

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

test('뽑기방 검색 결과에서 저장한 곳 빼기 (카카오 id·같은 이름 100m 안·중복)', async () => {
  const { dropSavedDocs } = await import('../lib/places.js');
  const docs = [
    { id: '1', place_name: '뽑기천국 홍대점', x: '126.92', y: '37.556' },
    { id: '2', place_name: '인형뽑기 연남', x: '126.925', y: '37.56' },
    { id: '3', place_name: '토이킹', x: '126.93', y: '37.57' },
    { id: '3', place_name: '토이킹', x: '126.93', y: '37.57' },
    { id: '4', place_name: '머더파커 와우잠실점', x: '127.1', y: '37.51' },
  ];
  const places = [
    { external_id: '1', name: '뽑기천국', lat: 37.556, lng: 126.92 },
    { external_id: null, name: '인형뽑기  연남', lat: 37.5601, lng: 126.925 },
    { external_id: null, name: '토이킹', lat: 37.6, lng: 126.93 },
    { external_id: null, name: '머더파커 WOW잠실점', lat: 37.5105, lng: 127.1 }, // 지점 표기만 다름 // 이름은 같아도 3km 넘게 떨어짐
  ];
  assert.deepEqual(dropSavedDocs(docs, places).map((d) => d.id), ['3']);
  assert.equal(dropSavedDocs(docs, []).length, 4);
});
