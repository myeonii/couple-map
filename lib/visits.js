// 방문 기록(visits) 요약 — 순수 함수 (테스트 가능)
// visit: { id, place_id, visited_on: 'YYYY-MM-DD' | null, rating: number | string | null, review, created_at }

// 최근 방문 먼저: 날짜 늦은 순, 날짜 없는 건 뒤로, 같으면 나중에 적은 것 먼저
export function sortVisits(list) {
  return [...(list || [])].sort((a, b) =>
    (b.visited_on || '').localeCompare(a.visited_on || '') || (b.created_at || '').localeCompare(a.created_at || ''));
}

// 0.5 단위로 반올림 (4.25 → 4.5, 4.2 → 4)
export const roundHalf = (n) => Math.round(n * 2) / 2;

// 요약: 몇 번·평균 별점(소수 첫째 자리)·최근 날짜·최근 한줄평
export function summarizeVisits(list) {
  const vs = sortVisits(list);
  const rated = vs.map((v) => Number(v.rating)).filter((r) => r > 0);
  const avg = rated.length ? Math.round((rated.reduce((s, r) => s + r, 0) / rated.length) * 10) / 10 : null;
  return {
    count: vs.length,
    avg,
    lastOn: vs.find((v) => v.visited_on)?.visited_on || null,
    lastReview: vs.find((v) => v.review)?.review || null,
  };
}

// places에 맞춰 둘 요약 칸 (별점 칸은 0.5 단위만 들어가서 평균을 반올림)
export function placePatchFrom(list) {
  const s = summarizeVisits(list);
  return { visited_on: s.lastOn, rating: s.avg == null ? null : roundHalf(s.avg), review: s.lastReview };
}

// 장소 id → 그 장소 방문 기록(최근 먼저)
export function groupVisits(visits) {
  const m = new Map();
  (visits || []).forEach((v) => { if (!m.has(v.place_id)) m.set(v.place_id, []); m.get(v.place_id).push(v); });
  for (const [k, vs] of m) m.set(k, sortVisits(vs));
  return m;
}
