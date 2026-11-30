'use client';
import { useEffect, useState } from 'react';
import Sheet from './Sheet';
import ThemeIcon from './ThemeIcon';
import { supabase } from '@/lib/supabase';
import { THEMES, THEME_KEYS } from '@/lib/places';
import AutoTextarea from './AutoTextarea';

// onSaved(name, id) · onExisting(name, id): 이미 저장된 곳을 고르면 (있을 때만 호출, 없으면 에러 표시)
export default function AddSheet({ coupleId, userId, initialText = '', onClose, onSaved, onExisting }) {
  const [text, setText] = useState(initialText);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);   // { source, sourceUrl, candidates }
  const [pick, setPick] = useState(0);
  const [theme, setTheme] = useState('etc');
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => { if (initialText) analyze({ text: initialText }); /* eslint-disable-next-line */ }, []);

  async function analyze(payload) {
    setBusy(true); setErr(''); setResult(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/parse', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${session?.access_token || ''}` },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.error && !data.candidates) throw new Error(data.error);
      if (data.error) setErr(data.error);
      setResult(data);
      setQuery(data.query || '');
      setPick(0);
      if (data.candidates?.[0]) setTheme(data.candidates[0].theme);
      if (data.candidates && data.candidates.length === 0 && !data.error) setErr('검색 결과가 없어요. 이름을 바꿔서 검색해 보세요');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function pasteClipboard() {
    try {
      const t = await navigator.clipboard.readText();
      if (t) { setText(t); analyze({ text: t }); }
    } catch {
      setErr('붙여넣기 권한이 없어요. 입력칸을 길게 눌러 붙여넣어 주세요');
    }
  }

  function choose(i) {
    setPick(i);
    const c = result?.candidates?.[i];
    if (c) setTheme(c.theme);
  }

  async function save() {
    const c = result?.candidates?.[pick];
    if (!c) return;
    setBusy(true); setErr('');
    const { data, error } = await supabase.from('places').insert({
      couple_id: coupleId,
      source: result.source,
      source_url: result.sourceUrl || c.placeUrl,
      external_id: c.kakaoId,
      name: c.name,
      address: c.address,
      lat: c.lat,
      lng: c.lng,
      category: c.category,
      theme,
      region_sido: c.sido,
      region_sigungu: c.sigungu,
      memo: memo.trim() || null,
      created_by: userId,
    }).select('id').single();
    setBusy(false);
    if (error) {
      if (error.code === '23505' && onExisting) {
        const { data: ex } = await supabase.from('places').select('id').eq('couple_id', coupleId).eq('external_id', c.kakaoId).maybeSingle();
        if (ex) { onExisting(c.name, ex.id); return; }
      }
      setErr(error.code === '23505' ? '이미 저장된 곳이에요 💕' : error.message);
      return;
    }
    onSaved(c.name, data.id);
  }

  const cands = result?.candidates || [];

  return (
    <Sheet title="장소 추가" onClose={onClose}>
      {!result && (
        <>
          <div className="field">
            <label>네이버 지도 · 카카오맵 공유 링크</label>
            <textarea className="textarea" placeholder={'지도 앱에서 \'공유 → 링크 복사\' 후 붙여넣기\n예) https://naver.me/xxxx'}
              value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="row">
            <button className="btn" style={{ flex: 1 }} onClick={pasteClipboard} disabled={busy}>📋 붙여넣기</button>
            <button className="btn primary" style={{ flex: 1 }} disabled={!text.trim() || busy} onClick={() => analyze({ text })}>
              {busy ? <span className="spinner" /> : '불러오기'}
            </button>
          </div>
          <p className="hint" style={{ textAlign: 'center', margin: '18px 0 10px' }}>또는 이름으로 검색</p>
        </>
      )}

      <form className="row" style={{ marginBottom: 12 }}
        onSubmit={(e) => { e.preventDefault(); if (query.trim()) analyze({ q: query.trim() }); }}>
        <input className="input" placeholder="예: 연남동 파스타" value={query} onChange={(e) => setQuery(e.target.value)} enterKeyHint="search" />
        <button className="btn dark sm" style={{ height: 48 }} disabled={!query.trim() || busy}>검색</button>
      </form>

      {err && <div className="error">{err}</div>}
      {busy && result && <div style={{ display: 'grid', placeItems: 'center', padding: 20 }}><span className="spinner dark" /></div>}

      {cands.length > 0 && !busy && (
        <>
          <div className="field">
            <label>어느 곳인가요?</label>
            {cands.slice(0, 6).map((c, i) => (
              <button key={c.kakaoId} className={`cand ${pick === i ? 'on' : ''}`} onClick={() => choose(i)}>
                <span className="radio" />
                <span>
                  <div className="name">{c.name}</div>
                  <div className="meta">{c.address}</div>
                  <div className="meta">{c.category?.split(' > ').slice(-2).join(' · ')}</div>
                </span>
              </button>
            ))}
          </div>
          <div className="field">
            <label>테마</label>
            <div className="theme-pick">
              {THEME_KEYS.map((k) => (
                <button key={k} className={theme === k ? 'on' : ''} onClick={() => setTheme(k)}>
                  <span className="e"><ThemeIcon theme={k} size={22} /></span>{THEMES[k].label}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label>메모 (선택)</label>
            <AutoTextarea minRows={3} placeholder="예: 웨이팅 김, 크림파스타 추천" value={memo} onChange={(e) => setMemo(e.target.value)} />
          </div>
          <button className="btn primary block" onClick={save} disabled={busy}>저장하기</button>
        </>
      )}
    </Sheet>
  );
}
