import test from 'node:test';
import assert from 'node:assert/strict';
import { extractTags, stripTags, countTags, topTags, tagQueryAt, suggestTags, insertTag } from '../lib/tags.js';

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

test('필터 줄 태그: 앞 n개, 고른 태그는 밖이어도 맨 앞에', () => {
  const c = [['여행', 5], ['맛집', 3], ['운동', 2], ['전시', 1]];
  assert.deepEqual(topTags(c, 'all', 2), [['여행', 5], ['맛집', 3]]);
  assert.deepEqual(topTags(c, '맛집', 2), [['여행', 5], ['맛집', 3]]);
  assert.deepEqual(topTags(c, '전시', 2), [['전시', 1], ['여행', 5], ['맛집', 3]]);
  assert.deepEqual(topTags(c, '없음', 2), [['여행', 5], ['맛집', 3]]);
});

test('커서 앞 쓰는 중인 태그', () => {
  assert.deepEqual(tagQueryAt('강릉 #여', 5), { start: 3, q: '여' });
  assert.deepEqual(tagQueryAt('#', 1), { start: 0, q: '' });
  assert.deepEqual(tagQueryAt('강릉 #여행 가기', 6), { start: 3, q: '여행' });
  assert.equal(tagQueryAt('강릉 #여행 가기', 9), null); // 태그 뒤 띄어쓰기 지나면 아님
  assert.equal(tagQueryAt('a.com/#x', 8), null);          // 링크 안 #
  assert.equal(tagQueryAt('', 0), null);
});

test('태그 추천: 시작하는 것 먼저, 이미 쓴 것·똑같은 것 빼기', () => {
  const all = ['여행', '국내여행', '여름', '맛집', '여'];
  assert.deepEqual(suggestTags(all, '여'), ['여행', '여름', '국내여행']);
  assert.deepEqual(suggestTags(all, '여', ['여름']), ['여행', '국내여행']);
  assert.deepEqual(suggestTags(all, '', [], 2), ['여행', '국내여행']);
  assert.deepEqual(suggestTags(all, '없'), []);
});

test('태그 끼워 넣기', () => {
  assert.deepEqual(insertTag('강릉 #여', 3, 5, '여행'), { text: '강릉 #여행 ', caret: 7 });
  assert.deepEqual(insertTag('#여 가기', 0, 2, '여행'), { text: '#여행 가기', caret: 4 });
  assert.deepEqual(insertTag('#여ㅎ 가기', 0, 2, '여행'), { text: '#여행 가기', caret: 4 }); // 커서 뒤 붙은 글자도 바꿈
});

test('wishLine: 글로 보여 줄 땐 #태그 빼고 한 줄로, 태그뿐이면 # 없이', async () => {
  const { wishLine } = await import('../lib/tags.js');
  assert.equal(wishLine('경주월드 가기 #여행 #놀이공원'), '경주월드 가기');
  assert.equal(wishLine('한강\n피크닉 #봄'), '한강 피크닉');
  assert.equal(wishLine('#여행'), '여행');
  assert.equal(wishLine('링크 https://a.com/#x 보기'), '링크 https://a.com/#x 보기');
  assert.equal(wishLine(null), '');
});
