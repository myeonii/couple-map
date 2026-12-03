'use client';
import TabIcon from './TabIcon';
import './ViewSwitch.css';

// 장소 탭 안에서 [지도 | 목록] 바꾸기 (지도·목록 화면 둘 다 같은 모양). 지금 보는 쪽을 또 눌러도 onChange (새로고침용)
export default function ViewSwitch({ value, onChange }) {
  return (
    <div className="view-switch" role="tablist" aria-label="보기 방식">
      {[['map', '지도'], ['list', '목록']].map(([k, l]) => (
        <button key={k} role="tab" aria-selected={value === k} className={value === k ? 'on' : ''}
          onClick={() => onChange(k)}>
          <TabIcon name={k} />{l}
        </button>
      ))}
    </div>
  );
}
