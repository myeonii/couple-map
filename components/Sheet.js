'use client';
import { useEffect } from 'react';

// compact: 한두 줄짜리 입력 창용 (아래 여백·머리 줄을 줄여서 키보드 위에 작게)
export default function Sheet({ title, onClose, children, compact = false }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  return (
    <>
      <div className="backdrop" onClick={onClose} />
      <div className={`sheet ${compact ? 'compact' : ''}`} role="dialog" aria-modal="true">
        <div className="handle" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="x" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </>
  );
}
