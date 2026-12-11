'use client';
import { useRef, useState } from 'react';

// 위시 카드 밀어서 지우기: 왼쪽으로 반 넘게 밀면 카드가 줄고 오른쪽에 빨간 '삭제'가 드러나고, 그걸 눌러야 지워짐
// 열린 동안 카드를 누르면 상세 대신 닫힘. 세로 스크롤과 헷갈리지 않게 처음 움직인 방향으로 가로/세로를 정함
const SWIPE_W = 84;
export default function SwipeRow({ open, onOpen, onClose, onDelete, children }) {
  const [dx, setDx] = useState(null); // 미는 중 위치 (null: 손 뗌 → 열림/닫힘 자리로 스르륵)
  const start = useRef(null);
  const onTouchStart = (e) => {
    const t = e.touches[0];
    start.current = { x: t.clientX, y: t.clientY, base: open ? -SWIPE_W : 0, lock: null };
  };
  const onTouchMove = (e) => {
    const s = start.current;
    if (!s) return;
    const t = e.touches[0];
    const mx = t.clientX - s.x, my = t.clientY - s.y;
    if (!s.lock && (Math.abs(mx) > 8 || Math.abs(my) > 8)) s.lock = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
    if (s.lock !== 'x') return;
    setDx(Math.max(-SWIPE_W - 24, Math.min(0, s.base + mx)));
  };
  const onTouchEnd = () => {
    const s = start.current;
    start.current = null;
    if (!s || s.lock !== 'x' || dx === null) { setDx(null); return; }
    const willOpen = dx < -SWIPE_W / 2;
    setDx(null);
    if (willOpen) onOpen(); else onClose();
  };
  const x = dx ?? (open ? -SWIPE_W : 0);
  return (
    <div className="wish-swipe">
      {/* 카드는 밀리는 대신 오른쪽이 줄어듦 (둥근 모서리 그대로) → 옆에 떨어진 둥근 빨간 버튼 */}
      {x < 0 && (
        <button className="wish-swipe-del" style={{ width: SWIPE_W - 8, opacity: Math.min(1, -x / SWIPE_W) }} onClick={onDelete}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
          </svg>
          삭제
        </button>
      )}
      <div className={`wish-swipe-front ${dx === null ? 'snap' : ''}`} style={{ marginRight: x ? -x : undefined }}
        onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}
        onClickCapture={(e) => { if (open) { e.stopPropagation(); e.preventDefault(); onClose(); } }}>
        {children}
      </div>
    </div>
  );
}
