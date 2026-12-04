'use client';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';

const isWide = () => window.matchMedia('(min-width: 900px)').matches;

// compact: 한두 줄짜리 입력 창용 (아래 여백·머리 줄을 줄여서 키보드 위에 작게)
// panel: PC 지도 오른쪽 칸 안에 넣을 때. 어두운 바탕·스크롤 잠금 없이 머리·본문만
// side: PC(900px 이상)에선 가운데 창 대신 화면 오른쪽 한 면에 붙는 칸 (위시·캘린더 날짜). 폰에선 보통 바텀시트
// footer: 스크롤되는 본문 밖, 창 맨 아래에 붙는 칸 (저장 버튼 등)
export default function Sheet({ title, onClose, children, compact = false, panel = false, side = false, footer = null }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    // 오른쪽 칸일 땐 뒤 화면을 계속 쓰니 스크롤을 잠그지 않음
    const lock = !panel && !(side && isWide());
    const prev = document.body.style.overflow;
    if (lock) document.body.style.overflow = 'hidden';
    return () => { if (lock) document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [onClose, panel, side]);

  // 오른쪽 칸이 떠 있는 동안 본문을 왼쪽으로 비켜 줌 (CSS .side-open)
  useEffect(() => {
    if (!side) return;
    document.body.classList.add('side-open');
    return () => document.body.classList.remove('side-open');
  }, [side]);

  if (panel) {
    return (
      <>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="x" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        <div className="sheet-body">{children}</div>
        {/* 칸 안에선 본문 바로 아래 (장소 상세 '수정'·'저장') */}
        {footer && <div className="sheet-footer panel-footer">{footer}</div>}
      </>
    );
  }

  if (typeof document === 'undefined') return null; // 서버 렌더링 땐 그리지 않음
  // body에 바로 띄움: 창 안에서 또 창을 열면(위시 수정 → 장소 추가) 바깥 창의 층(z-index)에 갇혀
  // 하단 탭 바 뒤로 저장 버튼이 숨었음
  return createPortal(
    <>
      <div className={`backdrop ${side ? 'side' : ''}`} onClick={onClose} />
      <div className={`sheet ${compact ? 'compact' : ''} ${side ? 'side' : ''}`} role="dialog" aria-modal={!side}>
        <div className="handle" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="x" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        <div className={`sheet-body ${footer ? 'has-footer' : ''}`}>{children}</div>
        {footer && <div className="sheet-footer">{footer}</div>}
      </div>
    </>,
    document.body,
  );
}
