import test from 'node:test';
import assert from 'node:assert/strict';
import { guessWishKind, isWatch } from '../lib/wishes.js';

test('위시 종류 짐작: 영화·드라마·OTT는 볼 것', () => {
  assert.equal(guessWishKind('넷플릭스 흑백요리사 정주행'), 'watch');
  assert.equal(guessWishKind('듄 #영화'), 'watch');
  assert.equal(guessWishKind('나의 아저씨 드라마'), 'watch');
  assert.equal(guessWishKind('해리포터 시리즈 다 보기'), 'watch');
});

test('위시 종류 짐작: 나가서 하는 일은 할 것', () => {
  assert.equal(guessWishKind('강릉 기차여행 #여행'), 'do');
  assert.equal(guessWishKind('불꽃놀이 보기'), 'do');
  assert.equal(guessWishKind('영화관에서 팝콘 먹기'), 'do');
  assert.equal(guessWishKind('듄 2 보러 가기'), 'do');
  assert.equal(guessWishKind(''), 'do');
});

test('isWatch: kind 칸이 없던 예전 위시는 할 것', () => {
  assert.equal(isWatch({ kind: 'watch' }), true);
  assert.equal(isWatch({ kind: 'do' }), false);
  assert.equal(isWatch({}), false);
});
