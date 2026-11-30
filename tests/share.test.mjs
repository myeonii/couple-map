import test from 'node:test';
import assert from 'node:assert/strict';
import { parseShareText, extractPlaceId, sourceOf, isAllowedHost, cleanOgTitle, readMeta, extractUrl } from '../lib/share.js';
import { guessTheme, splitRegion } from '../lib/places.js';

test('네이버 공유 문구', () => {
  const r = parseShareText('[네이버 지도]\n연남토마\n서울 마포구 동교로 123\nhttps://naver.me/5abcDEF');
  assert.equal(r.name, '연남토마');
  assert.equal(r.address, '서울 마포구 동교로 123');
  assert.equal(r.url, 'https://naver.me/5abcDEF');
});

test('카카오 공유 문구 (한 줄)', () => {
  const r = parseShareText('[카카오맵] 키이스케이프 강남점\n서울 강남구 테헤란로 1 https://kko.to/AbCd12');
  assert.equal(r.name, '키이스케이프 강남점');
  assert.equal(r.url, 'https://kko.to/AbCd12');
});

test('링크만', () => {
  const r = parseShareText('https://naver.me/xyz');
  assert.equal(r.name, null);
  assert.equal(extractUrl('보러가자 https://kko.to/ab12.'), 'https://kko.to/ab12');
});

test('장소 ID 추출', () => {
  assert.equal(extractPlaceId('https://map.naver.com/p/entry/place/1234567?c=15'), '1234567');
  assert.equal(extractPlaceId('https://m.place.naver.com/restaurant/98765/home'), '98765');
  assert.equal(extractPlaceId('https://place.map.kakao.com/27341234'), '27341234');
  assert.equal(extractPlaceId('https://map.kakao.com/?itemId=555'), '555');
});

test('출처/허용 도메인', () => {
  assert.equal(sourceOf('https://naver.me/a'), 'naver');
  assert.equal(sourceOf('https://kko.to/a'), 'kakao');
  assert.equal(isAllowedHost('https://naver.me/a'), true);
  assert.equal(isAllowedHost('http://169.254.169.254/'), false);
  assert.equal(isAllowedHost('https://naver.me.evil.com/'), false);
});

test('og:title 정리', () => {
  assert.equal(cleanOgTitle('연남토마 : 네이버'), '연남토마');
  assert.equal(cleanOgTitle('네이버 지도'), null);
  assert.equal(cleanOgTitle('키이스케이프 | 카카오맵'), '키이스케이프');
  assert.equal(readMeta('<meta property="og:title" content="A &amp; B">', 'og:title'), 'A & B');
});

test('테마 추정', () => {
  assert.equal(guessTheme('가정,생활 > 여가시설 > 방탈출카페', ''), 'fun');
  assert.equal(guessTheme('음식점 > 카페 > 커피전문점', 'CE7'), 'cafe');
  assert.equal(guessTheme('여행 > 숙박 > 호텔', 'AD5'), 'stay');
  assert.equal(guessTheme('음식점 > 한식 > 육류,고기', 'FD6'), 'food');
  assert.equal(guessTheme('서비스,산업 > 목욕,사우나 > 찜질방', ''), 'fun');
  assert.equal(guessTheme('뭔가', ''), 'etc');
});

test('지역 분리', () => {
  assert.deepEqual(splitRegion('서울 마포구 연남동 1'), { sido: '서울', sigungu: '마포구' });
  assert.deepEqual(splitRegion('경기도 성남시 분당구'), { sido: '경기', sigungu: '성남시' });
  assert.deepEqual(splitRegion('세종특별자치시 한누리대로 1'), { sido: '세종', sigungu: '세종시' });
});

test('카카오 kko.to → applink.map.kakao.com (2026년 바뀐 주소)', () => {
  assert.equal(isAllowedHost('https://applink.map.kakao.com/place?id=1273086763&t_src=share'), true);
  assert.equal(extractPlaceId('https://applink.map.kakao.com/place?id=1273086763&t_src=share&t_ch=copy_url&t_obj=place'), '1273086763');
  const h = parseShareText('[카카오맵] 상수김치삼겹살 강서직영점 https://kko.to/hb0ZbxBxqH');
  assert.equal(h.name, '상수김치삼겹살 강서직영점');
  assert.equal(h.url, 'https://kko.to/hb0ZbxBxqH');
});

test('카카오 장소 페이지 메타에서 이름·주소·좌표 (검색 API에 없는 가게용)', async () => {
  const { parseKakaoPlacePage } = await import('../lib/share.js');
  const html = `<meta property="og:title" content="향토무쇠솥뚜껑구이">
<meta property="og:description" content="서울 구로구 공원로6나길 18">
<meta name="twitter:image" content="http://staticmap.kakao.com/staticmap/og?type=place&amp;srs=wgs84&amp;size=400x200&amp;service=placeweb&amp;m=126.89098065565399%2C37.503776053902264">`;
  const p = parseKakaoPlacePage(html, '543892747');
  assert.equal(p.name, '향토무쇠솥뚜껑구이');
  assert.equal(p.address, '서울 구로구 공원로6나길 18');
  assert.equal(p.lat, 37.503776053902264);
  assert.equal(p.lng, 126.89098065565399);
  assert.equal(p.kakaoId, '543892747');
  assert.equal(parseKakaoPlacePage('<meta property="og:title" content="카카오맵">', '1'), null);
  assert.equal(guessTheme('', '') , 'etc');
  assert.equal(guessTheme('향토무쇠솥뚜껑구이'), 'food');
});
