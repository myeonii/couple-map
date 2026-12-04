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

// 음식점 종류: 카카오 분류 글('음식점 > 술집 > 일본식주점')에서 나눔. 위에서부터 먼저 맞는 것
// 술집을 맨 앞에 (일본식주점이 일식으로 가지 않게)
export const FOOD_KINDS = [
  ['bar', '술집', ['술집', '주점', '호프', '포차', '이자카야', '와인바', '칵테일', '펍']],
  ['korean', '한식', ['한식', '국밥', '찌개', '고기', '삼겹', '갈비', '곱창', '냉면', '한정식', '해장국', '감자탕', '족발', '보쌈']],
  ['chinese', '중식', ['중식', '중국', '마라', '짬뽕', '짜장', '딤섬', '양꼬치']],
  ['japanese', '일식', ['일식', '일본', '초밥', '스시', '라멘', '돈까스', '돈카츠', '우동', '오마카세', '덮밥']],
  ['western', '양식', ['양식', '이탈리', '파스타', '피자', '스테이크', '패스트푸드', '햄버거', '버거', '멕시칸', '프랑스', '브런치']],
  ['asian', '아시안', ['아시아', '베트남', '쌀국수', '태국', '인도', '커리']],
  ['snack', '분식', ['분식', '떡볶이', '김밥']],
  ['chicken', '치킨', ['치킨', '닭강정']],
];
export const FOOD_KIND_LABEL = Object.fromEntries([...FOOD_KINDS.map(([k, l]) => [k, l]), ['etc', '기타']]);

// 카카오 분류의 두 번째 칸(종류)을 먼저 보고, 안 맞으면 분류 글 전체, 그래도 없으면 가게 이름으로 짐작. 모르면 'etc'
export function foodKind(category = '', name = '') {
  const parts = String(category || '').split('>').map((s) => s.trim());
  const match = (text) => {
    if (!text) return null;
    const hit = FOOD_KINDS.find(([, , words]) => words.some((w) => text.includes(w)));
    return hit ? hit[0] : null;
  };
  return match(parts[1]) || match(parts.slice(2).join(' ')) || (parts.length === 1 && match(parts[0]))
    || match(String(name || '')) || 'etc';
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
// minNear: maxKm 안에 이만큼도 없으면(타지 등) 거리 상관없이 가까운 순으로 max곳 (0이면 늘 maxKm 안만)
export function nearestWant(me, places, max = 3, maxKm = 3, minNear = 0) {
  if (!me) return [];
  const all = places
    .filter((p) => p.status !== 'visited')
    .map((p) => ({ p, km: distanceKm(me.lat, me.lng, p.lat, p.lng) }))
    .filter((x) => x.km != null)
    .sort((a, b) => a.km - b.km);
  const inside = all.filter((x) => x.km <= maxKm);
  return (inside.length >= minNear ? inside : all).slice(0, max);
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

// 카카오 장소 검색 결과 한 건 → 장소 후보 { kakaoId, name, address, lat, lng, category, theme, sido, sigungu, placeUrl, distance }
// (장소 추가 검색 /api/parse)
export function kakaoDocToCandidate(d) {
  const address = d.road_address_name || d.address_name || '';
  const { sido, sigungu } = splitRegion(d.address_name || address);
  return {
    kakaoId: d.id,
    name: d.place_name,
    address,
    lat: Number(d.y),
    lng: Number(d.x),
    category: d.category_name,
    theme: guessTheme(d.category_name, d.category_group_code),
    sido,
    sigungu,
    placeUrl: d.place_url,
    distance: d.distance ? Number(d.distance) : null, // m (위치를 주고 찾았을 때만)
  };
}


// 목록 정렬 (지역별 묶기 'region'은 화면에서 따로): [{ p, d }] (d = 내 위치에서 km, 가까운순일 때만)
//  near 가까운순(좌표 없는 곳 맨 뒤) · new 최근 등록순 · old 오래된 등록순 · name 이름순
//  visited 최근 다녀온 순(날짜 없으면 뒤) · rating 별점 높은 순(별점 없으면 뒤, 같으면 최근 다녀온 순)
export const LIST_SORTS = {
  near: '가까운순', region: '지역별', new: '최근 등록순', old: '오래된 등록순', name: '이름순',
  visited: '최근 다녀온 순', rating: '별점 높은 순',
};
export function sortPlaces(list, sort, me = null) {
  const byCreated = (a, b) => (a.created_at || '').localeCompare(b.created_at || '');
  const byVisited = (a, b) => (b.visited_on || '').localeCompare(a.visited_on || '') || byCreated(b, a);
  const rows = (list || []).map((p) => ({ p, d: sort === 'near' && me ? distanceKm(me.lat, me.lng, p.lat, p.lng) : null }));
  const cmp = {
    near: (a, b) => (a.d ?? Infinity) - (b.d ?? Infinity),
    new: (a, b) => byCreated(b.p, a.p),
    old: (a, b) => byCreated(a.p, b.p),
    name: (a, b) => String(a.p.name).localeCompare(String(b.p.name), 'ko'),
    visited: (a, b) => byVisited(a.p, b.p),
    rating: (a, b) => (Number(b.p.rating) || 0) - (Number(a.p.rating) || 0) || byVisited(a.p, b.p),
  }[sort];
  return cmp ? rows.sort(cmp) : rows;
}

// 지도 '뽑기방' 버튼: 카카오 검색 결과(docs)에서 이미 저장한 곳은 뺌 (우리 핀으로 이미 보이니까)
// 같은 카카오 id거나, 150m 안에 이름 앞 네 글자(띄어쓰기 빼고)가 같은 곳이 있으면 같은 곳으로 봄
// (저장한 이름과 카카오 이름의 지점 표기가 조금 달라도 겹쳐 보이지 않게). 같은 가게가 두 번 오면 한 번만
export function dropSavedDocs(docs, places) {
  const ids = new Set((places || []).map((p) => p.external_id).filter(Boolean).map(String));
  const norm = (s) => String(s || '').replace(/\s+/g, '').toLowerCase().slice(0, 4);
  const seen = new Set();
  return (docs || []).filter((d) => {
    if (seen.has(String(d.id))) return false;
    seen.add(String(d.id));
    if (ids.has(String(d.id))) return false;
    const lat = Number(d.y), lng = Number(d.x);
    return !(places || []).some((p) => p.lat != null && norm(p.name) === norm(d.place_name)
      && distanceKm(p.lat, p.lng, lat, lng) < 0.15);
  });
}
