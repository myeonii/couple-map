'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { THEMES, THEME_KEYS, FOOD_KINDS, FOOD_KIND_LABEL, foodKind } from '@/lib/places';
import ThemeIcon from './ThemeIcon';

// 테마 칩 (지도·목록 같이 씀, page.js가 한 번 만들어 넘김)
// - 순서는 늘 고정: [전체] | 음식점 카페 놀거리 숙소 기타. 고른 칩만 진하게 (옆으로 밀리거나 자리를 바꾸지 않음)
// - 여러 개 같이 켜기: 칩을 누르면 켜고/끄기. 다 끄거나 '전체'를 누르면 전체
// - 음식점: 켜진 상태에서 한 번 더 누르면 종류 고르기 목록(▾). 고르면 칩 이름이 '한식 ▾'처럼 바뀜
// value: 켠 테마 키 배열 ([] = 전체), foodSub: 'all' | 음식 종류 키
// places: 전체 장소 (어떤 칩·종류를 보여 줄지), countPlaces: 숫자를 셀 장소 (지도에선 화면 안 장소만, 없으면 전체)
export function ThemeChips({ places, countPlaces = places, value, foodSub = 'all', onToggle, onAll, onFoodSub, className = '' }) {
  const count = (k) => countPlaces.filter((p) => p.theme === k).length;
  const keys = THEME_KEYS.filter((k) => k !== 'etc' || places.some((p) => p.theme === 'etc'));
  const scroller = useRef(null);
  const btns = useRef({});
  const [menu, setMenu] = useState(null); // 음식 종류 목록 위치 { top, left }
  // 음식 종류: 저장한 곳이 있는 종류만, 많은 순 ('기타'는 맨 뒤). 두 종류 이상일 때만 ▾
  const tally = (list) => {
    const c = {};
    list.forEach((p) => { if (p.theme === 'food') { const k = foodKind(p.category, p.name); c[k] = (c[k] || 0) + 1; } });
    return c;
  };
  const all = tally(places);      // 어떤 종류가 있는지·순서 (전체 기준, 지도를 움직여도 목록이 안 바뀌게)
  const counts = tally(countPlaces); // 보여 줄 숫자
  const kinds = [...FOOD_KINDS.map(([k]) => k).filter((k) => all[k]).sort((a, b) => all[b] - all[a]),
    ...(all.etc ? ['etc'] : [])];
  const foodOn = value.includes('food');
  const canPick = kinds.length > 1;

  // 고른 칩이 화면 밖이면 줄만 살짝 밀어서 보이게 (순서는 그대로)
  const show = (k) => {
    const b = btns.current[k], sc = scroller.current;
    if (!b || !sc) return;
    const l = b.offsetLeft - sc.offsetLeft, r = l + b.offsetWidth;
    if (l < sc.scrollLeft) sc.scrollTo({ left: l - 8, behavior: 'smooth' });
    else if (r > sc.scrollLeft + sc.clientWidth) sc.scrollTo({ left: r - sc.clientWidth + 8, behavior: 'smooth' });
  };
  const tap = (k) => {
    if (k === 'food' && foodOn && canPick) {
      const r = btns.current.food.getBoundingClientRect();
      setMenu({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 188)) });
      return;
    }
    onToggle(k);
    if (!value.includes(k)) setTimeout(() => show(k), 0);
  };
  // 목록 밖을 누르거나 스크롤하면 닫기
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('pointerdown', close);
    window.addEventListener('scroll', close, true);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('scroll', close, true); };
  }, [menu]);
  const pickKind = (k) => { setMenu(null); onFoodSub(k); };

  return (
    <div className={`theme-chips-row ${className}`}>
      {/* '전체'를 누르면 칩을 다 끄고 줄도 맨 앞으로 되감음 */}
      <button className={`chip ${value.length === 0 ? 'on' : ''}`}
        onClick={() => { onAll(); scroller.current?.scrollTo({ left: 0, behavior: 'smooth' }); }}>
        전체 <span className="n">{countPlaces.length}</span>
      </button>
      <div className="chips theme-chips-scroll" ref={scroller}>
        {keys.map((k) => {
          const on = value.includes(k);
          const label = k === 'food' && on && foodSub !== 'all' ? FOOD_KIND_LABEL[foodSub] : THEMES[k].label;
          const n = k === 'food' && on && foodSub !== 'all' ? counts[foodSub] || 0 : count(k);
          return (
            <button key={k} ref={(el) => { btns.current[k] = el; }} className={`chip ${on ? 'on' : ''}`} onClick={() => tap(k)}>
              <ThemeIcon theme={k} size={15} width={2.2} /> {label} <span className="n">{n}</span>
              {k === 'food' && on && canPick && <span className="chip-caret" aria-hidden="true">▾</span>}
            </button>
          );
        })}
      </div>
      {menu && createPortal(
        <div className="food-menu" style={{ top: menu.top, left: menu.left }} onPointerDown={(e) => e.stopPropagation()} role="menu">
          <button className={foodSub === 'all' ? 'on' : ''} onClick={() => pickKind('all')}>
            음식점 전체 <span className="n">{count('food')}</span>
          </button>
          {kinds.map((k) => (
            <button key={k} className={foodSub === k ? 'on' : ''} onClick={() => pickKind(k)}>
              {FOOD_KIND_LABEL[k]} <span className="n">{counts[k] || 0}</span>
            </button>
          ))}
          <button className="food-menu-off" onClick={() => { setMenu(null); onToggle('food'); }}>음식점 끄기</button>
        </div>,
        document.body,
      )}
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
