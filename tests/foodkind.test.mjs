import test from 'node:test';
import assert from 'node:assert/strict';
import { foodKind, FOOD_KIND_LABEL } from '../lib/places.js';

test('음식점 종류: 카카오 분류의 두 번째 칸으로', () => {
  assert.equal(foodKind('음식점 > 한식 > 육류,고기 > 삼겹살'), 'korean');
  assert.equal(foodKind('음식점 > 중식 > 중국요리'), 'chinese');
  assert.equal(foodKind('음식점 > 일식 > 초밥,롤'), 'japanese');
  assert.equal(foodKind('음식점 > 양식 > 이탈리안'), 'western');
  assert.equal(foodKind('음식점 > 분식'), 'snack');
  assert.equal(foodKind('음식점 > 치킨'), 'chicken');
  assert.equal(foodKind('음식점 > 아시아음식 > 베트남음식'), 'asian');
  assert.equal(foodKind('음식점 > 패스트푸드 > 맥도날드'), 'western');
});

test('음식점 종류: 술집이 먼저 (일본식주점은 일식 아님)', () => {
  assert.equal(foodKind('음식점 > 술집 > 일본식주점'), 'bar');
  assert.equal(foodKind('음식점 > 술집 > 호프,요리주점'), 'bar');
});

test('음식점 종류: 분류가 없거나 모르면 이름으로, 그래도 모르면 기타', () => {
  assert.equal(foodKind('', '연남 포차'), 'bar');
  assert.equal(foodKind(null, '홍대 마라탕'), 'chinese');
  assert.equal(foodKind('음식점 > 뷔페', '어딘가'), 'etc');
  assert.equal(foodKind('', ''), 'etc');
  assert.equal(foodKind('한식'), 'korean'); // '>' 없는 분류 글
  assert.equal(FOOD_KIND_LABEL.etc, '기타');
});
