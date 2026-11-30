// 공유 텍스트/링크 해석 (순수 함수 — 테스트 가능)

export const ALLOWED_HOSTS = [
  'naver.me', 'map.naver.com', 'm.map.naver.com', 'm.place.naver.com', 'place.naver.com', 'pcmap.place.naver.com',
  'kko.to', 'place.map.kakao.com', 'map.kakao.com', 'm.map.kakao.com', 'kakaomap.page.link',
  'applink.map.kakao.com', // 2026년 kko.to가 여기로 넘김 (…/place?id=123)
];

export function isAllowedHost(url) {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return ALLOWED_HOSTS.includes(h);
  } catch {
    return false;
  }
}

export function extractUrl(text = '') {
  const m = String(text).match(/https?:\/\/[^\s<>"'）)\]]+/i);
  return m ? m[0].replace(/[.,;!?]+$/, '') : null;
}

export function sourceOf(url = '') {
  try {
    const h = new URL(url).hostname;
    if (h.includes('naver')) return 'naver';
    if (h.includes('kakao') || h === 'kko.to') return 'kakao';
  } catch {}
  return null;
}

// 최종(리다이렉트 해제된) URL에서 장소 ID 추출
export function extractPlaceId(url = '') {
  const s = String(url);
  const patterns = [
    /place\.map\.kakao\.com\/(?:m\/)?(\d+)/,
    /[?&]itemId=(\d+)/,
    /\/place\/(\d+)/,            // map.naver.com/p/entry/place/123, m.place.naver.com/place/123
    /\/(?:restaurant|cafe|accommodation|attraction|hospital|hairshop|place)\/(\d+)/,
    /[?&](?:id|placeId)=(\d+)/,
  ];
  for (const p of patterns) {
    const m = s.match(p);
    if (m) return m[1];
  }
  return null;
}

const ADDRESS_RE = /(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|충청|전라|경상)\S*\s+\S+(시|군|구)/;

// 앱 공유 문구에서 이름·주소 힌트 뽑기
// 예) "[네이버 지도]\n연남토마\n서울 마포구 동교로 123\nhttps://naver.me/xxxx"
// 예) "[카카오맵] 연남토마\n서울 마포구 동교로 123\nhttps://kko.to/xxxx"
export function parseShareText(text = '') {
  const url = extractUrl(text);
  const lines = String(text)
    .replace(/https?:\/\/\S+/gi, '\n')
    .split(/\n+/)
    .map((l) => l.replace(/\[(네이버\s*지도|네이버지도|NAVER\s*Map|카카오맵|카카오\s*맵|KakaoMap)\]/gi, '').trim())
    .filter(Boolean);

  let address = null;
  const nameCandidates = [];
  for (const l of lines) {
    if (!address && ADDRESS_RE.test(l)) address = l;
    else nameCandidates.push(l);
  }
  const name = (nameCandidates[0] || '')
    .replace(/^(네이버\s*지도|카카오맵)\s*[-:|]?\s*/, '')
    .slice(0, 60) || null;
  return { url, name, address };
}

// og:title 정리
export function cleanOgTitle(t = '') {
  const s = String(t)
    .replace(/\s*[:|\-–]\s*(네이버\s*(지도|플레이스)?|NAVER.*|카카오맵|Kakao\s*Map|다음지도).*$/i, '')
    .trim();
  if (!s || /^(네이버\s*지도|카카오맵|NAVER Map|Kakao Map)$/i.test(s)) return null;
  return s;
}

export function readMeta(html = '', prop) {
  const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, 'i');
  const m = html.match(re1) || html.match(re2);
  return m ? decodeEntities(m[1]) : null;
}

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

// 주소 유사도 (후보 정렬용) — 공백 단위 토큰 겹침
export function addressScore(a = '', b = '') {
  if (!a || !b) return 0;
  const ta = new Set(a.split(/\s+/));
  return b.split(/\s+/).filter((t) => ta.has(t)).length;
}

// 카카오 장소 페이지(place.map.kakao.com/ID)의 공개 메타 태그에서 이름·주소·좌표 읽기
// 카카오 검색 API에 아직 안 잡히는 가게(새로 생겼거나 이름이 바뀐 곳)를 링크로 추가할 때 씀
export function parseKakaoPlacePage(html = '', id = '') {
  const name = cleanOgTitle(readMeta(html, 'og:title'));
  const address = (readMeta(html, 'og:description') || '').trim();
  const img = readMeta(html, 'twitter:image') || readMeta(html, 'og:image') || '';
  const m = img.match(/[?&]m=(-?[\d.]+)(?:%2C|,)(-?[\d.]+)/i);
  if (!name || !m) return null;
  const lng = Number(m[1]), lat = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { kakaoId: String(id), name, address, lat, lng, placeUrl: `https://place.map.kakao.com/${id}` };
}
