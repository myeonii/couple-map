'use client';
import { useState } from 'react';
import { parseInstaUrl, extractInstaUrls } from '@/lib/insta';

function Embed({ url }) {
  const [open, setOpen] = useState(false);
  const p = parseInstaUrl(url);
  if (!p) return null;
  return (
    <div className="insta-item">
      <div className="insta-row">
        <a href={p.url} target="_blank" rel="noopener noreferrer" className="insta-link">
          📷 {p.kind === 'reel' ? '릴스' : '게시물'} · {p.code}
        </a>
        <button className="btn sm" onClick={() => setOpen(!open)}>{open ? '접기' : '미리보기'}</button>
      </div>
      {open && (
        <iframe className="insta-embed" src={p.embed} title="인스타그램 미리보기" loading="lazy"
          sandbox="allow-scripts allow-same-origin allow-popups" referrerPolicy="strict-origin-when-cross-origin" />
      )}
    </div>
  );
}

// urls: 저장된 링크 배열, onSave(newUrls) → Promise
export default function InstaLinks({ urls = [], onSave, busy }) {
  const [input, setInput] = useState('');
  const [err, setErr] = useState('');

  async function add() {
    const found = extractInstaUrls(input);
    if (found.length === 0) { setErr('인스타 게시물이나 릴스 링크가 아니에요 (instagram.com/p/… 또는 /reel/…)'); return; }
    const next = [...urls, ...found.filter((u) => !urls.includes(u))];
    if (next.length === urls.length) { setErr('이미 붙어 있는 링크예요'); return; }
    setErr('');
    await onSave(next);
    setInput('');
  }

  return (
    <div className="field">
      <label>인스타 링크</label>
      {urls.map((u) => (
        <div key={u} className="insta-wrap">
          <Embed url={u} />
          <button className="insta-del" aria-label="링크 삭제" disabled={busy}
            onClick={() => confirm('이 링크를 뗄까요?') && onSave(urls.filter((x) => x !== u))}>✕</button>
        </div>
      ))}
      <div className="row">
        <input className="input" style={{ flex: 1 }} placeholder="인스타 공유 링크 붙여넣기" value={input}
          onChange={(e) => { setInput(e.target.value); setErr(''); }} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn sm dark" style={{ height: 'auto' }} disabled={busy || !input.trim()} onClick={add}>추가</button>
      </div>
      {err && <div className="error">{err}</div>}
      <p className="hint">공개 계정 게시물만 미리보기가 떠요</p>
    </div>
  );
}
