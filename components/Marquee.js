'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

const GAP = 36; // 글 끝과 다시 시작하는 글 사이 (px)
const SPEED = 32; // 1초에 흐르는 거리 (px)

// 한 줄 글: 칸에 다 들어가면 그대로, 넘치면 왼쪽으로 흐름 (끝나면 같은 글이 이어 붙어 끊김 없이 다시)
// 흐르기는 칸의 들여쓰기(text-indent)만 당김 — 글을 통째로 옮기면 넓은 덩어리가 생겨 아이폰이 글자를 크게 키웠음
// 칸 크기가 바뀌면(화면 돌리기) ResizeObserver로, 글이 바뀌면(곡 바뀜) 그릴 때마다 다시 잼 (인라인 글은 ResizeObserver가 못 봄)
export default function Marquee({ className = '', children }) {
  const box = useRef(null);
  const copy = useRef(null);
  const [dist, setDist] = useState(0); // 0: 안 흐름

  const measure = useCallback(() => {
    const b = box.current, c = copy.current;
    if (!b || !c) return;
    const w = c.offsetWidth;
    setDist(w > b.clientWidth + 1 ? w + GAP : 0);
  }, []);

  useEffect(measure);

  useEffect(() => {
    const ro = new ResizeObserver(measure);
    if (box.current) ro.observe(box.current);
    // 창이 올라오는 중이거나 글꼴이 늦게 오면 처음 잰 값이 틀릴 수 있어서 한 번씩 더
    const raf = requestAnimationFrame(measure);
    const t = setTimeout(measure, 450);
    document.fonts?.ready?.then(measure).catch(() => {});
    return () => { ro.disconnect(); cancelAnimationFrame(raf); clearTimeout(t); };
  }, [measure]);

  return (
    <span ref={box} className={`marquee ${dist ? 'on' : ''} ${className}`}
      style={dist ? { '--mq-dist': `${dist}px`, '--mq-dur': `${(dist / SPEED + 1.5).toFixed(1)}s` } : undefined}>
      <span className="marquee-in">
        <span ref={copy} className="marquee-copy">{children}</span>
        {dist > 0 && <><span className="marquee-gap" style={{ width: GAP }} /><span className="marquee-copy" aria-hidden="true">{children}</span></>}
      </span>
    </span>
  );
}
