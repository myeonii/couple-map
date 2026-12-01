'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '@/lib/supabase';
import { dayCount, todayYmd } from '@/lib/dday';

const DOUBLE_MS = 450;     // 두 번 누르기로 보는 간격
const BURST_TAPS = 5;      // 이만큼 빠르게 누르면 하트 비
const BURST_MS = 2000;     // 이 시간 안에
const BUBBLE_MS = 4500;    // 말풍선이 떠 있는 시간

// 제목 옆 먼작귀 그림 이스터에그
// - 누를 때 그림이 폴짝 (bouncy인 그림만: 토끼)
// - 두 번 누르면: onTap()이 돌려준 말풍선 { text, action?: { label, onClick } }
// - 빠르게 5번 누르면: 하트가 쏟아지고 "오늘로 ○일째"
// 말풍선·하트는 body에 띄움 (제목 h1 안에 있으면 제목 글꼴을 물려받아서)
export default function EasterArt({ src, className, width, height, onTap, bouncy = false }) {
  const [bubble, setBubble] = useState(null); // { text, action, top, left, arrow }
  const [hop, setHop] = useState(0);
  const [burst, setBurst] = useState(null); // { text }
  const taps = useRef([]);
  const timer = useRef(null);
  const btn = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);
  // 스크롤하거나 다른 곳을 누르면 말풍선 닫기
  useEffect(() => {
    if (!bubble) return;
    const close = () => setBubble(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('pointerdown', close);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('pointerdown', close); };
  }, [bubble]);

  function show(b) {
    clearTimeout(timer.current);
    if (!b || !btn.current) { setBubble(null); return; }
    const r = btn.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left - 6, window.innerWidth - 268));
    setBubble({ ...b, top: r.bottom + 10, left, arrow: Math.max(12, r.left + r.width / 2 - left - 6) });
    timer.current = setTimeout(() => setBubble(null), BUBBLE_MS);
  }

  async function tap(e) {
    e.stopPropagation();
    if (bouncy) setHop((n) => n + 1);
    const now = Date.now();
    const prev = taps.current[taps.current.length - 1];
    taps.current = [...taps.current.filter((t) => now - t < BURST_MS), now];
    if (taps.current.length >= BURST_TAPS) {
      taps.current = [];
      show(null);
      const { data } = await supabase.from('couples').select('started_on').limit(1).maybeSingle();
      const days = data?.started_on ? dayCount(data.started_on, todayYmd()) : null;
      setBurst({ text: days > 0 ? `오늘로 ${days.toLocaleString()}일째 💕` : '우리 오래오래 💕' });
      setTimeout(() => setBurst(null), 2800);
      return;
    }
    // 두 번째 누름일 때만 말풍선 (세 번째·네 번째는 하트 비로 가는 중이라 그대로)
    if (taps.current.length !== 2 || !prev || now - prev > DOUBLE_MS) return;
    try { show(await onTap?.()); } catch { /* 이스터에그라 조용히 */ }
  }

  return (
    <span className="easter">
      <button ref={btn} type="button" className="easter-btn" onClick={tap} aria-label="먼작귀">
        <img key={hop} className={`${className} ${hop ? 'easter-hop' : ''}`} src={src} alt="" width={width} height={height} />
      </button>
      {bubble && createPortal(
        <span className="easter-bubble" role="status" style={{ top: bubble.top, left: bubble.left, '--arrow': `${bubble.arrow}px` }}
          onPointerDown={(e) => e.stopPropagation()}>
          <span className="easter-text">{bubble.text}</span>
          {bubble.action && (
            <button type="button" className="easter-action" onClick={() => { show(null); bubble.action.onClick(); }}>
              {bubble.action.label} ›
            </button>
          )}
        </span>,
        document.body,
      )}
      {burst && createPortal(
        <span className="easter-rain" aria-hidden="true">
          {Array.from({ length: 28 }, (_, i) => (
            <span key={i} className="easter-heart" style={{
              left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.12}s`, fontSize: `${16 + (i % 4) * 6}px`,
            }}>{['💕', '💗', '🩷', '❤️'][i % 4]}</span>
          ))}
          <span className="easter-burst-card">{burst.text}</span>
        </span>,
        document.body,
      )}
    </span>
  );
}
