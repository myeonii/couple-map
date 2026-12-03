// 테마 · 지역 공용 로직 (서버/클라이언트 공용)

export const THEMES = {
  food: { label: '음식점', emoji: '🍜', color: '#ff7a59' },
  cafe: { label: '카페', emoji: '☕', color: '#b07d52' },
  fun:  { label: '놀거리', emoji: '🎡', color: '#9b6bff' },
  stay: { label: '숙소', emoji: '🛏️', color: '#5b8def' },
  etc:  { label: '기타', emoji: '📍', color: '#8a8f98' },
};

export const THEME_KEYS = Object.keys(THEMES);

// 순서가 중요: "방탈출카페"가 카페로 분류되지 않도록 놀거리를 카페보다 먼저 검사
const KEYWORDS = [
  ['stay', ['숙박', '호텔', '펜션', '모텔', '게스트하우스', '리조트', '캠핑', '글램핑', '한옥스테이', '민박']],
  ['fun', ['찜질', '사우나', '스파', '방탈출', '보드카페', '보드게임', '볼링', '노래방', '코인노래', '테마파크',
           '놀이공원', '워터파크', '공방', '전시', '미술관', '박물관', '영화관', '오락실', '게임', '클라이밍',
           '스케이트', '아쿠아리움', '동물원', '식물원', '관광', '명소', '공원', '체험', '레저', '스포츠', '문화']],
  ['cafe', ['카페', '디저트', '베이커리', '제과', '빵', '아이스크림', '차,커피']],
  ['food', ['음식점', '식당', '술집', '주점', '맛집', '한식', '중식', '일식', '양식', '분식', '고기', '치킨', '피자', '구이', '국밥', '갈비', '찌개', '곱창', '삼겹']],
];

const GROUP_CODE = { FD6: 'food', CE7: 'cafe', AD5: 'stay', AT4: 'fun', CT1: 'fun' };

export function guessTheme(category = '', groupCode = '') {
  const c = String(category || '');
  for (const [theme, words] of KEYWORDS) {
    if (words.some((w) => c.includes(w))) return theme;
  }
  return GROUP_CODE[groupCode] || 'etc';
}

const SIDO_ALIAS = {
  서울특별시: '서울', 부산광역시: '부산', 대구광역시: '대구', 인천광역시: '인천', 광주광역시: '광주',
  대전광역시: '대전', 울산광역시: '울산', 세종특별자치시: '세종', 경기도: '경기', 강원도: '강원',
  강원특별자치도: '강원', 충청북도: '충북', 충청남도: '충남', 전라북도: '전북', 전북특별자치도: '전북',
  전라남도: '전남', 경상북도: '경북', 경상남도: '경남', 제주특별자치도: '제주',
};

// "서울 마포구 연남동 123" → { sido: '서울', sigungu: '마포구' }
// "경기 성남시 분당구 ..." → { sido: '경기', sigungu: '성남시' }
export function splitRegion(address = '') {
  const parts = String(address || '').trim().split(/\s+/);
  if (!parts[0]) return { sido: null, sigungu: null };
  const sido = SIDO_ALIAS[parts[0]] || parts[0];
  const sigungu = sido === '세종' ? '세종시' : parts[1] || null;
  return { sido, sigungu };
}

// 두 좌표 사이 거리(km), 하버사인 공식
export function distanceKm(lat1, lng1, lat2, lng2) {
  if ([lat1, lng1, lat2, lng2].some((v) => v == null || Number.isNaN(Number(v)))) return null;
  const R = 6371, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// 지도에서 테마 칩을 눌렀을 때 화면에 담을 '내 근처' 장소들
// 반경 안의 곳을 가까운 순으로(최대 max곳). 반경 안에 min곳보다 적으면 가장 가까운 min곳
export function nearbyPlaces(me, places, { radiusKm = 5, min = 3, max = 10 } = {}) {
  if (!me) return [];
  const sorted = places
    .map((p) => ({ p, d: distanceKm(me.lat, me.lng, p.lat, p.lng) }))
    .filter((x) => x.d != null)
    .sort((a, b) => a.d - b.d);
  const inside = sorted.filter((x) => x.d <= radiusKm).slice(0, max);
  return (inside.length >= min ? inside : sorted.slice(0, min)).map((x) => x.p);
}

// 350m / 1.2km / 12km
export function formatDistance(km) {
  if (km == null) return '';
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)}m`;
  if (km < 10) return `${km.toFixed(1)}km`;
  return `${Math.round(km)}km`;
}

// 지도 위 '내 근처 가고싶은 곳' 줄: 가고싶음 장소 중 maxKm 안을 가까운 순으로 [{ p, km }] (최대 max곳)
export function nearestWant(me, places, max = 3, maxKm = 3) {
  if (!me) return [];
  return places
    .filter((p) => p.status !== 'visited')
    .map((p) => ({ p, km: distanceKm(me.lat, me.lng, p.lat, p.lng) }))
    .filter((x) => x.km != null && x.km <= maxKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, max);
}

// 고른 것을 맨 앞으로 (나머지 순서는 그대로). 없으면 그대로 돌려줌 — '내 근처' 줄에서 고른 칩을 앞에
export function pinFirst(list, isPicked) {
  const i = list.findIndex(isPicked);
  return i <= 0 ? list : [list[i], ...list.slice(0, i), ...list.slice(i + 1)];
}

// 목록 검색: 이름·주소·지역·메모에서 찾기. 띄어쓰기·대소문자 무시, 검색어를 띄어 쓰면 낱말마다 모두 들어 있어야 함
// 이름에 들어 있는 곳 먼저(이름이 검색어로 시작하면 맨 앞), 그다음 나머지. 같은 순위면 이름순
const squash = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
export function searchPlaces(places, query) {
  const words = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const all = words.join('');
  return places
    .map((p) => {
      const name = squash(p.name);
      const hay = name + '|' + squash(p.address) + '|' + squash(p.region_sido) + squash(p.region_sigungu) + '|' + squash(p.memo);
      if (!words.every((w) => hay.includes(w))) return null;
      const rank = name.startsWith(all) ? 0 : name.includes(all) || words.every((w) => name.includes(w)) ? 1 : 2;
      return { p, rank };
    })
    .filter(Boolean)
    .sort((a, b) => a.rank - b.rank || String(a.p.name).localeCompare(String(b.p.name)))
    .map((x) => x.p);
}
