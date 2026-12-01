'use client';
import { useState } from 'react';
import ThemeIcon from './ThemeIcon';

export default function PlacePicker({ places, value, onChange, disabled, onAddNew }) {
  const [q, setQ] = useState('');
  const selected = value.map((id) => places.find((p) => p.id === id)).filter(Boolean);
  const query = q.trim().toLowerCase();
  const matches = query
    ? places.filter((p) => !value.includes(p.id) &&
        `${p.name} ${p.address || ''} ${p.region_sigungu || ''}`.toLowerCase().includes(query)).slice(0, 6)
    : [];
  const emoji = (p) => <ThemeIcon theme={p.theme} size={14} />;

  return (
    <div className="field">
      <label>연결된 장소 {selected.length > 0 && <span style={{ fontWeight: 400 }}>· {selected.length}곳</span>}</label>
      {selected.length > 0 && (
        <div className="wish-tags" style={{ margin: '0 0 8px' }}>
          {selected.map((p) => (
            <span key={p.id} className="place-chip">
              {emoji(p)} {p.name}
              <button className="chip-x" disabled={disabled} aria-label={`${p.name} 연결 해제`}
                onClick={() => onChange(value.filter((id) => id !== p.id))}>✕</button>
            </span>
          ))}
        </div>
      )}
      {/* 입력칸 하나: 저장한 곳에서 먼저 찾고, 맨 아래 '새로 검색해서 추가'(친 이름으로 바로 검색) */}
      <input className="input" placeholder={selected.length ? '장소 더 붙이기 · 이름으로 찾기' : '장소 이름으로 찾기'}
        value={q} onChange={(e) => setQ(e.target.value)} disabled={disabled} />
      {matches.map((p) => (
        <button key={p.id} className="cand" style={{ marginTop: 8 }} disabled={disabled}
          onClick={() => { onChange([...value, p.id]); setQ(''); }}>
          <div>
            <div className="name">{emoji(p)} {p.name}</div>
            <div className="meta">{p.address}</div>
          </div>
        </button>
      ))}
      {onAddNew && query && (
        <button className="btn sm block add-new-place" style={{ marginTop: 8 }} disabled={disabled}
          onClick={() => { onAddNew(q.trim()); setQ(''); }}>
          🔎 '{q.trim()}' 새로 검색해서 추가
        </button>
      )}
      {!onAddNew && query && matches.length === 0 && <p className="hint">저장한 곳 중엔 없어요</p>}
    </div>
  );
}
