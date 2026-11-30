import test from 'node:test';
import assert from 'node:assert/strict';
import { extractTags, stripTags, countTags } from '../lib/tags.js';

test('해시태그 뽑기', () => {
  assert.deepEqual(extractTags('가을에 기차 타고 강릉 가기 #여행 #기차'), ['여행', '기차']);
  assert.deepEqual(extractTags('#운동 클라이밍 10번\n#운동 #건강'), ['운동', '건강']);
  assert.deepEqual(extractTags('태그 없음'), []);
  assert.deepEqual(extractTags('https://example.com/page#section 링크'), []); // 링크 안 #는 무시
  assert.deepEqual(extractTags('가격#1 붙어 있으면 태그 아님'), []);
});

test('태그 뺀 본문', () => {
  assert.equal(stripTags('강릉 가기 #여행 #기차'), '강릉 가기');
  assert.equal(stripTags('#운동 클라이밍 10번'), '클라이밍 10번');
  assert.equal(stripTags('첫 줄 #여행\n둘째 줄'), '첫 줄\n둘째 줄');
  assert.equal(stripTags(''), '');
});

test('태그별 개수', () => {
  const list = ['a #여행', 'b #운동 #여행', 'c #맛집', 'd'];
  assert.deepEqual(countTags(list), [['여행', 2], ['맛집', 1], ['운동', 1]]);
});
