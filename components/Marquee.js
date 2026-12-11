'use client';
import { useEffect, useRef, useState } from 'react';

const GAP = 36; // 글 끝과 다시 시작하는 글 사이 (px)
const SPEED = 32; // 1초에 흐르는 거리 (px)

// 한 줄 글: 칸에 다 들어가면 그대로, 넘치면 왼쪽으로 흐름 (끝나면 같은 글이 이어 붙어 끊김 없이 다시)
// 칸·글 크기가 바뀌면(화면 돌리기·곡 바뀜) ResizeObserver로 다시 재서 켜고 끔
export default function Marquee({ className = '', children }) {
  const box = useRef(null);
  const copy = useRef(null);
  const [dist, setDist] = useState(0); // 0: 안 흐름

  useEffect(() => {
    const measure = () => {
      const b = box.current, c = copy.current;
      if (!b || !c) return;
      setDist(c.offsetWidth > b.clientWidth + 1 ? c.offsetWidth + GAP : 0);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (box.current) ro.observe(box.current);
    if (copy.current) ro.observe(copy.current);
    // 창이 올라오는 중이거나 글꼴이 늦게 오면 처음 잰 값이 틀릴 수 있어서 한 번씩 더
    const raf = requestAnimationFrame(measure);
    const t = setTimeout(measure, 450);
    document.fonts?.ready?.then(measure).catch(() => {});
    return () => { ro.disconnect(); cancelAnimationFrame(raf); clearTimeout(t); };
  }, []);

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
