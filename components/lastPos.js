// 마지막으로 받은 내 위치 기억 (지도·목록 '내 주변'·추억 남기기에서 받을 때마다 저장)
// 위치를 못 받을 때(권한 거절·https 아닌 주소 등) 가까운 순 정렬의 기준으로 씀
const KEY = 'couple-map:lastPos';

export function saveLastPos(p) {
  try { if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) localStorage.setItem(KEY, JSON.stringify({ lat: p.lat, lng: p.lng })); } catch { /* 저장 못 해도 괜찮음 */ }
}

export function readLastPos() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null');
    return p && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? p : null;
  } catch { return null; }
}
