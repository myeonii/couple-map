'use client';
import { Fragment, useEffect, useRef } from 'react';
import { THEMES, THEME_KEYS, FOOD_KINDS, FOOD_KIND_LABEL, foodKind } from '@/lib/places';
import ThemeIcon from './ThemeIcon';

// sub: 고른 테마 칩 바로 옆에 끼워 넣을 칩들 (음식점 → 한식·술집…). 줄이 하나 그대로라 화면이 들썩이지 않음
// '전체'는 왼쪽에 고정(옆으로 밀리지 않음), 고른 테마는 그 바로 뒤 맨 앞으로 + 줄을 처음으로 되감음
export function ThemeChips({ places, value, onChange, className = '', sub = null }) {
  const count = (k) => places.filter((p) => p.theme === k).length;
  const keys = THEME_KEYS.filter((k) => count(k) > 0 || k !== 'etc');
  const ordered = keys.includes(value) ? [value, ...keys.filter((k) => k !== value)] : keys;
  const scroller = useRef(null);
  useEffect(() => { scroller.current?.scrollTo({ left: 0, behavior: 'smooth' }); }, [value]);
  return (
    <div className={`theme-chips-row ${className}`}>
      <button className={`chip ${value === 'all' ? 'on' : ''}`} onClick={() => onChange('all')}>
        전체 <span className="n">{places.length}</span>
      </button>
      <div className="chips theme-chips-scroll" ref={scroller}>
      {ordered.map((k) => (
        <Fragment key={k}>
          <button className={`chip ${value === k ? 'on' : ''}`} onClick={() => onChange(k)}>
            <ThemeIcon theme={k} size={15} width={2.2} /> {THEMES[k].label} <span className="n">{count(k)}</span>
          </button>
          {value === k && sub}
        </Fragment>
      ))}
      </div>
    </div>
  );
}

// 음식점 칩을 골랐을 때 그 칩 바로 옆에 펼치는 작은 칩들: 한식·중식·술집… (카카오 분류로 나눔, 저장한 곳이 있는 종류만)
// ThemeChips의 sub로 넘김. 같은 칩을 다시 누르면 전체로
export function FoodKindChips({ places, value, onChange }) {
  const counts = {};
  places.forEach((p) => { const k = foodKind(p.category, p.name); counts[k] = (counts[k] || 0) + 1; });
  // 많은 종류부터 (같으면 원래 순서), '기타'는 늘 맨 뒤
  const keys = [...FOOD_KINDS.map(([k]) => k).filter((k) => counts[k]).sort((a, b) => counts[b] - counts[a]),
    ...(counts.etc ? ['etc'] : [])];
  if (keys.length < 2) return null; // 한 종류뿐이면 나눌 필요 없음
  return keys.map((k) => (
    <button key={k} className={`chip food-kind ${value === k ? 'on' : ''}`} onClick={() => onChange(value === k ? 'all' : k)}>
      {FOOD_KIND_LABEL[k]} <span className="n">{counts[k]}</span>
    </button>
  ));
}

export function RegionChips({ places, value, onChange, className = '' }) {
  const map = new Map();
  places.forEach((p) => p.region_sido && map.set(p.region_sido, (map.get(p.region_sido) || 0) + 1));
  const regions = [...map.entries()].sort((a, b) => b[1] - a[1]);
  if (regions.length === 0) return null;
  return (
    <div className={`chips ${className}`}>
      <button className={`chip ${value === 'all' ? 'on' : ''}`} onClick={() => onChange('all')}>전국</button>
      {regions.map(([r, n]) => (
        <button key={r} className={`chip ${value === r ? 'on' : ''}`} onClick={() => onChange(r)}>
          {r} <span className="n">{n}</span>
        </button>
      ))}
    </div>
  );
}

export function StatusChips({ value, onChange, className = '' }) {
  const items = [['all', '전체'], ['want', '💭 가고싶음'], ['visited', '✅ 다녀옴']];
  return (
    <div className={`chips ${className}`}>
      {items.map(([k, l]) => (
        <button key={k} className={`chip ${value === k ? 'on' : ''}`} onClick={() => onChange(k)}>{l}</button>
      ))}
    </div>
  );
}
