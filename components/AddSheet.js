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
      if (t) { setText(t); find(t); }
    } catch {
      setErr('붙여넣기 권한이 없어요. 입력칸을 길게 눌러 붙여넣어 주세요');
    }
  }

  // 한 칸에서: 링크가 들어 있으면 링크 해석, 아니면 이름으로 검색
  function find(value = text) {
    const v = value.trim();
    if (!v || busy) return;
    // 링크나 여러 줄짜리 공유 문구는 서버가 이름·주소를 뽑아 씀
    analyze(/https?:\/\//i.test(v) || v.includes('\n') ? { text: v } : { q: v.slice(0, 80) });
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
      // 네이버 링크로 넣어도 카카오맵 장소 링크로 저장 (어디서 넣었는지는 source에 남음)
      source_url: c.placeUrl || result.sourceUrl,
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
  // 검색 결과가 없을 때: 카카오맵에서 찾아 공유 링크 가져오기 / 이름만으로 저장
  const noResult = !!result && !busy && cands.length === 0;
  const qText = text.trim().split(/\r?\n/)[0].slice(0, 40);
  async function saveNameOnly() {
    if (!qText || busy) return;
    setBusy(true); setErr('');
    const { data, error } = await supabase.from('places').insert({
      couple_id: coupleId, source: 'manual', name: qText, theme, memo: memo.trim() || null, created_by: userId,
    }).select('id').single();
    setBusy(false);
    if (error) { setErr(error.message); return; }
    onSaved(qText, data.id);
  }

  return (
    <Sheet title="장소 추가" onClose={onClose}>
      {/* 링크·공유 문구·장소 이름 모두 이 한 칸에 */}
      <AutoTextarea minRows={2} placeholder={'지도 앱 공유 링크 붙여넣기 또는 장소 이름\n예) https://naver.me/xxxx · 연남동 파스타'}
        value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="search"
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); find(); } }} />
      <div className="row" style={{ margin: '8px 0 12px' }}>
        <button className="btn" style={{ flex: 1 }} onClick={pasteClipboard} disabled={busy}>📋 붙여넣기</button>
        <button className="btn primary" style={{ flex: 1 }} disabled={!text.trim() || busy} onClick={() => find()}>
          {busy ? <span className="spinner" /> : '찾기'}
        </button>
      </div>

      {err && <div className="error">{err}</div>}

      {noResult && /^https?:\/\//i.test(text.trim()) === false && qText && (
        <div className="add-none">
          <div className="add-none-title">못 찾았어요 😢 이렇게 해 볼까요?</div>
          <a className="btn sm block" href={`https://map.kakao.com/?q=${encodeURIComponent(qText)}`} target="_blank" rel="noopener noreferrer">
            🗺️ 카카오맵에서 찾아보기 ›
          </a>
          <p className="hint">찾은 곳에서 <b>공유 → 링크 복사</b> 후 돌아와 <b>📋 붙여넣기</b>를 누르면 돼요</p>
          <button className="btn sm block" disabled={busy} onClick={saveNameOnly}>📝 '{qText}' 이름만으로 저장 (지도엔 안 떠요)</button>
        </div>
      )}

      {cands.length > 0 && !busy && (
        <>
          <div className="field">
            <label>어느 곳인가요? <span style={{ fontWeight: 400 }}>· {Math.min(cands.length, 6)}곳</span></label>
            {/* 후보는 한 줄씩, 많으면 이 안에서만 스크롤 (저장 버튼까지 안 내려가도 되게) */}
            <div className="cand-list">
              {cands.slice(0, 6).map((c, i) => (
                <button key={c.kakaoId} className={`cand compact ${pick === i ? 'on' : ''}`} onClick={() => choose(i)}>
                  <span className="radio" />
                  <span className="cand-body">
                    <span className="name">{c.name}</span>
                    <span className="meta">{[c.sigungu || c.address, c.category?.split(' > ').slice(-1)[0]].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
              ))}
            </div>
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
          {/* 저장 버튼은 창 아래에 붙어 있음 (스크롤 안 내려도 보이게) */}
          <div className="add-save-bar">
            <button className="btn primary block" onClick={save} disabled={busy}>
              저장하기{cands[pick] ? ` · ${cands[pick].name}` : ''}
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
