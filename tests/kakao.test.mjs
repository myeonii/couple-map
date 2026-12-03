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
