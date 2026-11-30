'use client';
import { THEMES } from '@/lib/places';
import { ThemeChips } from './Filters';
import { VisitLine } from './VisitSheet';

function Card({ p, onSelect }) {
  const t = THEMES[p.theme] || THEMES.etc;
  return (
    <button className="card" onClick={() => onSelect(p)}>
      <div className="em" style={{ background: t.color + '22' }}>{t.emoji}</div>
      <div className="body">
        <div className="name">{p.name}</div>
        <div className="meta">{p.address || '위치 없음'}{p.memo ? ` · ${p.memo}` : ''}</div>
        {p.status === 'visited' && <div className="meta"><VisitLine place={p} size={12} /></div>}
      </div>
      <span className={`badge ${p.status === 'visited' ? 'visited' : ''}`}>{p.status === 'visited' ? '다녀옴' : '가고싶음'}</span>
    </button>
  );
}

const STATUS = [['all', '전체'], ['want', '가고싶음'], ['visited', '다녀옴']];

// 한 화면에서 거르기: 테마 칩 한 줄 + [지역 ▾] + [전체|가고싶음|다녀옴]. 목록은 항상 지역(시·군·구)별로 묶음
export default function ListView({ places, allPlaces, filters, setFilters, onSelect }) {
  const set = (k) => (v) => setFilters({ ...filters, [k]: v });

  // 지역 고르기 목록: 많이 저장한 시·도 순
  const sidoCount = new Map();
  allPlaces.forEach((p) => p.region_sido && sidoCount.set(p.region_sido, (sidoCount.get(p.region_sido) || 0) + 1));
  const sidos = [...sidoCount.entries()].sort((a, b) => b[1] - a[1]);

  const groups = new Map();
  places.forEach((p) => {
    const k = p.region_sido ? `${p.region_sido} ${p.region_sigungu || ''}`.trim() : '지역 미상';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  });
  const entries = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const filtered = filters.theme !== 'all' || filters.sido !== 'all' || filters.status !== 'all';

  return (
    <div className="screen">
      <div className="topbar">
        <h1>목록</h1>
        <ThemeChips places={allPlaces} value={filters.theme} onChange={set('theme')} />
        <div className="list-filter-row">
          <label className={`region-select ${filters.sido !== 'all' ? 'on' : ''}`}>
            <span>📍 {filters.sido === 'all' ? '전국' : filters.sido} ▾</span>
            <select value={filters.sido} onChange={(e) => set('sido')(e.target.value)} aria-label="지역">
              <option value="all">전국 ({allPlaces.length})</option>
              {sidos.map(([s, n]) => <option key={s} value={s}>{s} ({n})</option>)}
            </select>
          </label>
          <div className="seg status-seg">
            {STATUS.map(([k, l]) => (
              <button key={k} className={filters.status === k ? 'on' : ''} onClick={() => set('status')(k)}>{l}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="list">
        {entries.length === 0 && (
          <div className="empty">
            <div className="big">🫙</div>
            {allPlaces.length ? '조건에 맞는 곳이 없어요' : '아직 저장한 곳이 없어요'}
            {filtered && allPlaces.length > 0 && (
              <div><button className="btn sm" style={{ marginTop: 12 }}
                onClick={() => setFilters({ theme: 'all', sido: 'all', status: 'all' })}>필터 모두 풀기</button></div>
            )}
          </div>
        )}
        {entries.map(([k, items]) => (
          <section key={k}>
            <div className="group-title"><span>📍 {k}</span><span>{items.length}</span></div>
            {items.map((p) => <Card key={p.id} p={p} onSelect={onSelect} />)}
          </section>
        ))}
      </div>
    </div>
  );
}
