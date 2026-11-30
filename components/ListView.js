'use client';
import { useEffect, useState } from 'react';
import { THEMES, distanceKm, formatDistance } from '@/lib/places';
import { ThemeChips } from './Filters';
import { VisitLine } from './VisitSheet';
import ThemeIcon from './ThemeIcon';

function Card({ p, onSelect, dist }) {
  const t = THEMES[p.theme] || THEMES.etc;
  return (
    <button className="card" onClick={() => onSelect(p)}>
      <div className="em" style={{ background: t.color + '22' }}><ThemeIcon theme={p.theme} size={22} /></div>
      <div className="body">
        <div className="name">{p.name}</div>
        <div className="meta">
          {dist != null && <b className="dist">{formatDistance(dist)}</b>}
          {p.address || '위치 없음'}{p.memo ? ` · ${p.memo}` : ''}
        </div>
        {p.status === 'visited' && <div className="meta"><VisitLine place={p} size={12} /></div>}
      </div>
      <span className={`badge ${p.status === 'visited' ? 'visited' : ''}`}>{p.status === 'visited' ? '다녀옴' : '가고싶음'}</span>
    </button>
  );
}

// 투명한 진짜 <select>를 칩 위에 덮어서 폰 기본 고르기 창을 그대로 씀
function SelectChip({ label, on, value, onChange, children, ariaLabel }) {
  return (
    <label className={`region-select ${on ? 'on' : ''}`}>
      <span>{label} ▾</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel}>{children}</select>
    </label>
  );
}

const STATUS = [['all', '전체'], ['want', '가고싶음'], ['visited', '다녀옴']];
const countBy = (list, key) => {
  const m = new Map();
  list.forEach((p) => p[key] && m.set(p[key], (m.get(p[key]) || 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

// 한 화면에서 거르기: 테마 칩 + [지역 ▾][구 ▾] + [전체|가고싶음|다녀옴]
// 지역에서 '내 주변'(기본값)을 고르면 지역 묶음 대신 가까운 순으로 나열
export const DEFAULT_FILTERS = { theme: 'all', sido: 'near', sigungu: 'all', status: 'all' };

export default function ListView({ places, allPlaces, filters, setFilters, onSelect }) {
  const set = (patch) => setFilters({ ...filters, ...patch });
  const wantNear = filters.sido === 'near';
  const [me, setMe] = useState(null);         // { lat, lng }
  const [locErr, setLocErr] = useState('');
  const near = wantNear && !locErr;            // 위치를 못 받으면 지역별 묶음으로 대신 보여 줌
  const [folded, setFolded] = useState(() => new Set()); // 접어 둔 지역 이름들
  const toggleFold = (k) => setFolded((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });

  // '내 주변'을 고르면 현재 위치 받기
  useEffect(() => {
    if (!wantNear) return;
    if (!navigator.geolocation) { setLocErr('이 브라우저는 위치를 지원하지 않아요'); return; }
    setLocErr('');
    navigator.geolocation.getCurrentPosition(
      (pos) => setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setLocErr('위치 권한을 허용해야 가까운 순으로 볼 수 있어요'),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    );
  }, [wantNear]);

  const sidos = countBy(allPlaces, 'region_sido');
  const sigungus = !wantNear && filters.sido !== 'all'
    ? countBy(allPlaces.filter((p) => p.region_sido === filters.sido), 'region_sigungu') : [];
  const filtered = Object.keys(DEFAULT_FILTERS).some((k) => filters[k] !== DEFAULT_FILTERS[k]);

  // 내 주변: 거리순 (좌표 없는 곳은 맨 뒤)
  const nearList = near && me
    ? places.map((p) => ({ p, d: distanceKm(me.lat, me.lng, p.lat, p.lng) }))
      .sort((a, b) => (a.d ?? Infinity) - (b.d ?? Infinity))
    : [];

  // 지역별 묶기
  const groups = new Map();
  if (!near) {
    places.forEach((p) => {
      const k = p.region_sido ? `${p.region_sido} ${p.region_sigungu || ''}`.trim() : '지역 미상';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(p);
    });
  }
  const entries = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const empty = near ? (me && nearList.length === 0) : entries.length === 0;

  return (
    <div className="screen">
      <div className="topbar">
        <h1>목록</h1>
        <ThemeChips places={allPlaces} value={filters.theme} onChange={(theme) => set({ theme })} />
        <div className="list-filter-row">
          <SelectChip ariaLabel="지역" on={filters.sido !== 'all'} value={filters.sido}
            label={wantNear ? '🧭 내 주변' : `📍 ${filters.sido === 'all' ? '전국' : filters.sido}`}
            onChange={(sido) => set({ sido, sigungu: 'all' })}>
            <option value="all">전국 ({allPlaces.length})</option>
            <option value="near">🧭 내 주변 (가까운 순)</option>
            {sidos.map(([s, n]) => <option key={s} value={s}>{s} ({n})</option>)}
          </SelectChip>
          {sigungus.length > 0 && (
            <SelectChip ariaLabel="구·시·군" on={filters.sigungu !== 'all'} value={filters.sigungu}
              label={filters.sigungu === 'all' ? '전체' : filters.sigungu}
              onChange={(sigungu) => set({ sigungu })}>
              <option value="all">{filters.sido} 전체</option>
              {sigungus.map(([g, n]) => <option key={g} value={g}>{g} ({n})</option>)}
            </SelectChip>
          )}
          {!near && entries.length > 1 && (
            <div className="fold-all">
              <button onClick={() => setFolded(new Set(entries.map(([k]) => k)))}>모두 접기</button>
              <button onClick={() => setFolded(new Set())}>모두 펼치기</button>
            </div>
          )}
        </div>
        <div className="seg status-seg">
          {STATUS.map(([k, l]) => (
            <button key={k} className={filters.status === k ? 'on' : ''} onClick={() => set({ status: k })}>{l}</button>
          ))}
        </div>
      </div>
      <div className="list">
        {wantNear && !me && !locErr && <div className="empty"><span className="spinner dark" /><div style={{ marginTop: 8 }}>내 위치 찾는 중…</div></div>}
        {wantNear && locErr && <div className="error">{locErr} · 지금은 지역별로 보여 드려요</div>}

        {empty && (
          <div className="empty">
            <div className="big">🫙</div>
            {allPlaces.length ? '조건에 맞는 곳이 없어요' : '아직 저장한 곳이 없어요'}
            {filtered && allPlaces.length > 0 && (
              <div><button className="btn sm" style={{ marginTop: 12 }}
                onClick={() => setFilters(DEFAULT_FILTERS)}>필터 모두 풀기</button></div>
            )}
          </div>
        )}

        {near && nearList.length > 0 && (
          <section>
            <div className="group-title"><span>🧭 가까운 순</span><span>{nearList.length}</span></div>
            {nearList.map(({ p, d }) => <Card key={p.id} p={p} dist={d} onSelect={onSelect} />)}
          </section>
        )}

        {!near && entries.map(([k, items]) => {
          const closed = folded.has(k);
          return (
            <section key={k}>
              <button className={`group-title fold ${closed ? 'closed' : ''}`} aria-expanded={!closed} onClick={() => toggleFold(k)}>
                <span><span className="chev">▾</span> 📍 {k}</span><span>{items.length}</span>
              </button>
              {!closed && items.map((p) => <Card key={p.id} p={p} onSelect={onSelect} />)}
            </section>
          );
        })}
      </div>
    </div>
  );
}
