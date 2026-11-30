import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInstaUrl, extractInstaUrls } from '../lib/insta.js';

test('게시물 링크 + 추적 파라미터', () => {
  const r = parseInstaUrl('https://www.instagram.com/p/C1a2B3c4D5e/?igsh=MWQ1ZGUxMzBkMA==');
  assert.equal(r.kind, 'p');
  assert.equal(r.url, 'https://www.instagram.com/p/C1a2B3c4D5e/');
  assert.equal(r.embed, 'https://www.instagram.com/p/C1a2B3c4D5e/embed/');
});

test('릴스 (reels → reel), 모바일 도메인', () => {
  assert.equal(parseInstaUrl('https://m.instagram.com/reels/DAbc_12-xY/').url, 'https://www.instagram.com/reel/DAbc_12-xY/');
});

test('아이디가 앞에 붙은 링크', () => {
  assert.equal(parseInstaUrl('https://instagram.com/somecafe/p/ABCDE12/').url, 'https://www.instagram.com/p/ABCDE12/');
});

test('인스타가 아니거나 게시물이 아닌 링크는 거절', () => {
  assert.equal(parseInstaUrl('https://www.instagram.com/somecafe/'), null);
  assert.equal(parseInstaUrl('https://evil.com/p/ABCDE12/'), null);
  assert.equal(parseInstaUrl('https://instagram.com.evil.com/p/ABCDE12/'), null);
  assert.equal(parseInstaUrl('javascript:alert(1)'), null);
  assert.equal(parseInstaUrl('아무 글'), null);
});

test('공유 문구에서 여러 링크 추출 + 중복 제거', () => {
  const t = '여기 가자!! https://www.instagram.com/p/ABCDE12/?igsh=x 그리고 https://instagram.com/p/ABCDE12/ https://naver.me/xyz https://www.instagram.com/reel/ZZZZZ99/';
  assert.deepEqual(extractInstaUrls(t), ['https://www.instagram.com/p/ABCDE12/', 'https://www.instagram.com/reel/ZZZZZ99/']);
});

test('공유 단축 링크 (/share/…)는 따로 알아봄', async () => {
  const { parseInstaShareUrl, extractInstaShareUrls } = await import('../lib/insta.js');
  assert.equal(parseInstaShareUrl('https://www.instagram.com/share/BAWOLpaNr3'), 'https://www.instagram.com/share/BAWOLpaNr3');
  assert.equal(parseInstaShareUrl('https://instagram.com/share/reel/BAWOLpaNr3/?igsh=x'), 'https://www.instagram.com/share/reel/BAWOLpaNr3');
  assert.equal(parseInstaShareUrl('https://evil.com/share/BAWOLpaNr3'), null);
  assert.equal(parseInstaShareUrl('https://www.instagram.com/share/'), null);
  assert.equal(parseInstaShareUrl('https://www.instagram.com/p/ABCDE12/'), null);
  // 일반 게시물 링크 추출기는 단축 링크를 거르지 않고 무시
  assert.deepEqual(extractInstaUrls('https://www.instagram.com/share/BAWOLpaNr3'), []);
  assert.deepEqual(extractInstaShareUrls('보자 https://www.instagram.com/share/BAWOLpaNr3 https://www.instagram.com/share/BAWOLpaNr3'),
    ['https://www.instagram.com/share/BAWOLpaNr3']);
});
