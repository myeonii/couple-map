'use client';
import { useRef, useState } from 'react';
import AutoTextarea from './AutoTextarea';
import { extractTags, tagQueryAt, suggestTags, insertTag } from '@/lib/tags';

// 위시 글 입력칸 + '#'을 치면 이미 쓰던 태그 추천 (비슷한 태그가 따로따로 늘어나지 않게)
// onValue(새 글) · allTags: 많이 쓴 순 태그 이름
export default function TagTextarea({ value, onValue, allTags = [], ...props }) {
  const box = useRef(null);
  const [caret, setCaret] = useState(null); // null이면 추천 숨김 (칸 밖으로 나갔을 때)
  const track = (e) => setCaret(e.target.selectionStart);

  const query = caret == null ? null : tagQueryAt(value, caret);
  // 지금 쓰는 태그는 빼고 '이미 글에 있는 태그'만 제외
  const used = query ? extractTags(value.slice(0, query.start) + value.slice(caret)) : [];
  const sugs = query ? suggestTags(allTags, query.q, used, 8) : [];

  function pick(tag) {
    const r = insertTag(value, query.start, caret, tag);
    onValue(r.text);
    setCaret(r.caret);
    // 글이 바뀐 뒤 커서를 태그 뒤로 (키보드는 그대로)
    requestAnimationFrame(() => {
      const ta = box.current?.querySelector('textarea');
      if (ta) { ta.focus({ preventScroll: true }); ta.setSelectionRange(r.caret, r.caret); }
    });
  }

  return (
    <div ref={box}>
      <AutoTextarea value={value} {...props}
        onChange={(e) => { onValue(e.target.value); track(e); }}
        // 칸을 떠나면 추천 숨김. 바로 숨기면 추천을 누르기 전에 사라질 수 있어 조금 늦게
        onSelect={track} onFocus={track} onBlur={() => setTimeout(() => {
          if (document.activeElement !== box.current?.querySelector('textarea')) setCaret(null);
        }, 150)} />
      {sugs.length > 0 && (
        <div className="tag-suggest" aria-label="쓰던 태그">
          {sugs.map((t) => (
            // 누를 때 입력칸 포커스가 빠지지 않게 (키보드 유지)
            <button key={t} type="button" className="tag-sug" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(t)}>#{t}</button>
          ))}
        </div>
      )}
    </div>
  );
}
