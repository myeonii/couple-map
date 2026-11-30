'use client';
import { useState } from 'react';
import { parseInstaUrl, extractInstaUrls, extractInstaShareUrls } from '@/lib/insta';
import { supabase } from '@/lib/supabase';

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
// readOnly: 위시 읽기 모드처럼 미리보기만 (추가·삭제 없음)
export default function InstaLinks({ urls = [], onSave, busy, readOnly = false }) {
  const [input, setInput] = useState('');
  const [err, setErr] = useState('');

  const [resolving, setResolving] = useState(false);

  // 인스타 앱 공유 단축 링크(/share/…)는 서버에서 실제 게시물 주소로 바꿈
  async function resolveShare(shareUrl) {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/insta', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify({ url: shareUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!data.url) throw new Error(data.error || '인스타 링크를 읽지 못했어요');
    return data.url;
  }

  async function add() {
    if (resolving) return; // 엔터 연타 방지
    setErr('');
    const found = extractInstaUrls(input);
    const shares = extractInstaShareUrls(input);
    if (shares.length) {
      setResolving(true);
      try {
        for (const s of shares) {
          const u = await resolveShare(s);
          if (!found.includes(u)) found.push(u);
        }
      } catch (e) {
        setResolving(false); setErr(e.message); return;
      }
      setResolving(false);
    }
    if (found.length === 0) { setErr('인스타 게시물이나 릴스 링크가 아니에요 (instagram.com/p/… 또는 /reel/…)'); return; }
    const next = [...urls, ...found.filter((u) => !urls.includes(u))];
    if (next.length === urls.length) { setErr('이미 붙어 있는 링크예요'); return; }
    await onSave(next);
    setInput('');
  }

  return (
    <div className="field">
      <label>인스타 링크</label>
      {urls.map((u) => (
        <div key={u} className="insta-wrap">
          <Embed url={u} />
          {!readOnly && <button className="insta-del" aria-label="링크 삭제" disabled={busy}
            onClick={() => confirm('이 링크를 뗄까요?') && onSave(urls.filter((x) => x !== u))}>✕</button>}
        </div>
      ))}
      {!readOnly && (
        <>
          <div className="row">
            <input className="input" style={{ flex: 1 }} placeholder="인스타 공유 링크 붙여넣기" value={input}
              onChange={(e) => { setInput(e.target.value); setErr(''); }} onKeyDown={(e) => e.key === 'Enter' && add()} />
            <button className="btn sm dark" style={{ height: 'auto' }} disabled={busy || resolving || !input.trim()} onClick={add}>
              {resolving ? <span className="spinner" /> : '추가'}
            </button>
          </div>
          {err && <div className="error">{err}</div>}
          <p className="hint">공개 계정 게시물만 미리보기가 떠요</p>
        </>
      )}
    </div>
  );
}
