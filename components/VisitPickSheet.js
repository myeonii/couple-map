'use client';
import { useState } from 'react';
import Sheet from './Sheet';
import ThemeIcon from './ThemeIcon';
import { THEMES, searchPlaces } from '@/lib/places';
import './VisitPickSheet.css';

const QUICK = 6; // 검색 전에 보여 줄 '최근에 담은 가고싶은 곳' 수

// 추억 탭 ＋: 다녀온 곳 기록하기
// 저장한 곳에서 찾아 고르면 → 방문 기록 창(onPick). 없으면 이름으로 새로 검색해서 추가(onAddNew) → 저장 뒤 방문 기록 창
export default function VisitPickSheet({ places, onPick, onAddNew, onClose }) {
  const [q, setQ] = useState('');
  const query = q.trim();
  const list = query
    ? searchPlaces(places, query).slice(0, 8)
    : places.filter((p) => p.status !== 'visited').slice(0, QUICK); // places는 최근에 담은 순

  return (
    <Sheet side title="다녀온 곳 기록하기" onClose={onClose}>
      {/* ＋로 연 창은 키보드를 저절로 올리지 않음 (위시 ＋와 같게) */}
      <input className="input" type="search" enterKeyHint="search" placeholder="어디 다녀왔어요? 이름으로 찾기"
        value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="vpick-label">{query ? '저장한 곳에서 찾았어요' : '최근에 담은 가고싶은 곳'}</div>
      {list.map((p) => (
        <button key={p.id} className="cand vpick-row" onClick={() => onPick(p)}>
          <span className="vpick-em" style={{ background: (THEMES[p.theme] || THEMES.etc).color + '22' }}><ThemeIcon theme={p.theme} size={16} /></span>
          <span className="vpick-body">
            <span className="vpick-name">{p.name}</span>
            <span className="vpick-meta">{p.status === 'visited' ? `✓ 다녀옴${p.visit_count > 1 ? ` · ${p.visit_count}번` : ''} · ` : ''}{p.address || '위치 없음'}</span>
          </span>
        </button>
      ))}
      {query && list.length === 0 && <p className="hint">저장한 곳 중엔 없어요</p>}
      {query ? (
        <button className="btn block vpick-new" onClick={() => onAddNew(query)}>🔎 &lsquo;{query}&rsquo; 새로 검색해서 추가</button>
      ) : (
        <button className="btn block vpick-new" onClick={() => onAddNew('')}>＋ 저장 안 한 곳 새로 추가</button>
      )}
    </Sheet>
  );
}
