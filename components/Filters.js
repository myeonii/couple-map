'use client';
import { THEMES, THEME_KEYS } from '@/lib/places';
import ThemeIcon from './ThemeIcon';

export function ThemeChips({ places, value, onChange, className = '' }) {
  const count = (k) => places.filter((p) => p.theme === k).length;
  return (
    <div className={`chips ${className}`}>
      <button className={`chip ${value === 'all' ? 'on' : ''}`} onClick={() => onChange('all')}>
        전체 <span className="n">{places.length}</span>
      </button>
      {THEME_KEYS.filter((k) => count(k) > 0 || k !== 'etc').map((k) => (
        <button key={k} className={`chip ${value === k ? 'on' : ''}`} onClick={() => onChange(k)}>
          <ThemeIcon theme={k} size={15} width={2.2} /> {THEMES[k].label} <span className="n">{count(k)}</span>
        </button>
      ))}
    </div>
  );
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
