'use client';
import { useState } from 'react';
import { THEMES, THEME_KEYS } from '@/lib/places';
import { ThemeChips, RegionChips, StatusChips } from './Filters';
import { VisitLine } from './VisitSheet';

function Card({ p, onSelect }) {
  const t = THEMES[p.theme] || THEMES.etc;
  const region = [p.region_sido, p.region_sigungu].filter(Boolean).join(' ');
  return (
    <button className="card" onClick={() => onSelect(p)}>
      <div className="em" style={{ background: t.color + '22' }}>{t.emoji}</div>
      <div className="body">
        <div className="name">{p.name}</div>
        <div className="meta">{region || p.address || '위치 없음'}{p.memo ? ` · ${p.memo}` : ''}</div>
        {p.status === 'visited' && <div className="meta"><VisitLine place={p} size={12} /></div>}
      </div>
      <span className={`badge ${p.status === 'visited' ? 'visited' : ''}`}>{p.status === 'visited' ? '다녀옴' : '가고싶음'}</span>
    </button>
  );
}

export default function ListView({ places, allPlaces, filters, setFilters, onSelect }) {
  const [groupBy, setGroupBy] = useState('theme');

  const groups = new Map();
  if (groupBy === 'theme') {
    THEME_KEYS.forEach((k) => groups.set(k, []));
    places.forEach((p) => groups.get(p.theme in THEMES ? p.theme : 'etc').push(p));
  } else {
    places.forEach((p) => {
      const k = p.region_sido ? `${p.region_sido} ${p.region_sigungu || ''}`.trim() : '지역 미상';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(p);
    });
  }
  const entries = [...groups.entries()].filter(([, v]) => v.length > 0);
  if (groupBy === 'region') entries.sort((a, b) => b[1].length - a[1].length);

  return (
    <div className="screen">
      <div className="topbar">
        <h1>목록</h1>
        <div className="seg">
          {/* 바꿀 때 화면에서 사라지는 쪽 필터는 풀어서, 안 보이는 필터가 남지 않게 */}
          <button className={groupBy === 'theme' ? 'on' : ''}
            onClick={() => { setGroupBy('theme'); setFilters({ ...filters, sido: 'all' }); }}>테마별</button>
          <button className={groupBy === 'region' ? 'on' : ''}
            onClick={() => { setGroupBy('region'); setFilters({ ...filters, theme: 'all' }); }}>지역별</button>
        </div>
        {groupBy === 'theme'
          ? <ThemeChips places={allPlaces} value={filters.theme} onChange={(theme) => setFilters({ ...filters, theme })} />
          : <RegionChips places={allPlaces} value={filters.sido} onChange={(sido) => setFilters({ ...filters, sido })} />}
        <StatusChips value={filters.status} onChange={(status) => setFilters({ ...filters, status })} />
      </div>
      <div className="list">
        {entries.length === 0 && (
          <div className="empty"><div className="big">🫙</div>{allPlaces.length ? '조건에 맞는 곳이 없어요' : '아직 저장한 곳이 없어요'}</div>
        )}
        {entries.map(([k, items]) => (
          <section key={k}>
            <div className="group-title">
              <span>{groupBy === 'theme' ? `${THEMES[k].emoji} ${THEMES[k].label}` : `📍 ${k}`}</span>
              <span>{items.length}</span>
            </div>
            {items.map((p) => <Card key={p.id} p={p} onSelect={onSelect} />)}
          </section>
        ))}
      </div>
    </div>
  );
}
