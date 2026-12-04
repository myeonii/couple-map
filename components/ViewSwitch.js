'use client';
import TabIcon from './TabIcon';
import './ViewSwitch.css';

// 밑줄 탭: 장소 탭 [지도 | 목록], 위시 [할 것 | 볼 것]이 같은 모양. 지금 보는 쪽을 또 눌러도 onChange (새로고침용)
// items: [[값, 이름, 아이콘 이름]] (아이콘을 안 주면 값과 같은 이름), className: 자리마다 여백 조절용
const PLACE_ITEMS = [['map', '지도'], ['list', '목록']];
export default function ViewSwitch({ value, onChange, items = PLACE_ITEMS, label = '보기 방식', className = '' }) {
  return (
    <div className={`view-switch ${className}`} role="tablist" aria-label={label}>
      {items.map(([k, l, ico]) => (
        <button key={k} role="tab" aria-selected={value === k} className={value === k ? 'on' : ''}
          onClick={() => onChange(k)}>
          <TabIcon name={ico || k} />{l}
        </button>
      ))}
    </div>
  );
}
