// 데이트 코스: 고른 장소에서 시작해 근처 저장한 곳을 식사 → 카페 → 놀거리 순으로 잇기 (순수 함수)
import { distanceKm } from './places.js';

export const COURSE_ORDER = ['food', 'cafe', 'fun'];

// 직선거리로 어림한 도보 시간(분). 실제 길은 돌아가니 1.3배, 걷는 속도 분당 75m(시속 4.5km)
export function walkMinutes(km) {
  if (km == null) return null;
  return Math.max(1, Math.round((km * 1000 * 1.3) / 75));
}

// start: 고른 장소, places: 저장한 장소 전체
// alt: '다른 조합'을 누른 횟수 → 각 단계에서 가까운 순으로 alt번째 후보를 씀
// maxKm: 앞 장소에서 이보다 먼 곳은 코스에 안 넣음
// 반환: { stops: [{ place, km, min }], canShuffle }  (첫 곳의 km·min은 null)
export function buildCourse(start, places, { alt = 0, maxKm = 3 } = {}) {
  if (!start || start.lat == null || start.lng == null) return { stops: [], canShuffle: false };
  const used = new Set([start.id]);
  let canShuffle = false;

  const pick = (from, theme) => {
    const cands = places
      .filter((p) => p.theme === theme && !used.has(p.id) && p.lat != null && p.lng != null)
      .map((p) => ({ p, d: distanceKm(from.lat, from.lng, p.lat, p.lng) }))
      .filter((x) => x.d != null && x.d <= maxKm)
      .sort((a, b) => a.d - b.d);
    if (!cands.length) return null;
    if (cands.length > 1) canShuffle = true;
    const p = cands[alt % cands.length].p;
    used.add(p.id);
    return p;
  };

  const slot = COURSE_ORDER.indexOf(start.theme);
  // 시작 장소보다 앞 단계(예: 카페에서 시작하면 식사)는 시작 장소에서 거꾸로 이어 찾기
  const before = [];
  let from = start;
  for (const t of COURSE_ORDER.slice(0, Math.max(slot, 0)).reverse()) {
    const p = pick(from, t);
    if (p) { before.unshift(p); from = p; }
  }
  const after = [];
  from = start;
  for (const t of slot < 0 ? COURSE_ORDER : COURSE_ORDER.slice(slot + 1)) {
    const p = pick(from, t);
    if (p) { after.push(p); from = p; }
  }

  const list = [...before, start, ...after];
  const stops = list.map((place, i) => {
    if (i === 0) return { place, km: null, min: null };
    const prev = list[i - 1];
    const km = distanceKm(prev.lat, prev.lng, place.lat, place.lng);
    return { place, km, min: walkMinutes(km) };
  });
  return { stops, canShuffle };
}

// 카카오맵 길찾기 링크 (mode: walk 도보, traffic 대중교통, car 자동차)
export function routeLink(a, b, mode = 'walk') {
  const pt = (p) => `${encodeURIComponent(p.name || '')},${p.lat},${p.lng}`;
  return `https://map.kakao.com/link/by/${mode}/${pt(a)}/${pt(b)}`;
}
