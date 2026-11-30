'use client';
import { useLayoutEffect, useRef } from 'react';

// 내용이 길어지면 스스로 늘어나는 입력칸. minRows 줄부터 시작하고, 화면 60%까지 커진 뒤엔 안에서 스크롤.
export default function AutoTextarea({ minRows = 4, className = '', style, value, ...props }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const max = Math.round(window.innerHeight * 0.6);
    el.style.height = `${Math.min(el.scrollHeight + 2, max)}px`;
    el.style.overflowY = el.scrollHeight + 2 > max ? 'auto' : 'hidden';
  }, [value]);
  return (
    <textarea ref={ref} rows={minRows} className={`textarea auto ${className}`} style={style} value={value} {...props} />
  );
}
