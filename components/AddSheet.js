'use client';
import { useEffect, useState } from 'react';
import Sheet from './Sheet';
import ThemeIcon from './ThemeIcon';
import { supabase } from '@/lib/supabase';
import { THEMES, THEME_KEYS } from '@/lib/places';
import AutoTextarea from './AutoTextarea';
import InstaLinks from './InstaLinks';

// onSaved(name, id) · onExisting(name, id): 이미 저장된 곳을 고르면 (있을 때만 호출, 없으면 에러 표시)
// side: 하단 ＋로 열 때. PC에선 위시 창처럼 오른쪽 칸 (메뉴를 가리지 않게). 위시 안에서 열 땐 보통 창
// initialCandidate: 지도 '이 근처 둘러보기'에서 고른 카카오 장소 → 검색 없이 바로 그 곳으로 (테마·메모만 고르고 저장)
export default function AddSheet({ coupleId, userId, initialText = '', initialCandidate = null, onClose, onSaved, onExisting, side = false }) {
  const [text, setText] = useState(initialCandidate?.name || initialText);
  const [result, setResult] = useState(null);   // { source, sourceUrl, candidates }
  const [pick, setPick] = useState(0);
  const [theme, setTheme] = useState('etc');
  const [memo, setMemo] = useState('');
  const [insta, setInsta] = useState([]); // 저장 전 붙인 인스타 링크
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (initialCandidate) {
      setResult({ source: 'kakao', sourceUrl: initialCandidate.placeUrl || null, candidates: [initialCandidate] });
      setTheme(initialCandidate.theme || 'etc');
    } else if (initialText) analyze({ text: initialText });
    /* eslint-disable-next-line */
  }, []);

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

  // 링크를 붙여넣으면 칸 내용을 그 링크로 바꾸고 '찾기'를 안 눌러도 바로 찾기
  // (카카오맵에서 링크 복사해 돌아왔을 때 원래 검색어를 지울 필요 없게)
  function onPaste(e) {
    const t = e.clipboardData?.getData('text') || '';
    if (/https?:\/\//i.test(t)) {
      e.preventDefault();
      setText(t);
      find(t);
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
      ...(insta.length ? { insta_urls: insta } : {}),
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
  const isUrl = /^https?:\/\//i.test(text.trim());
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
    // 저장 버튼은 스크롤 영역 밖 창 아래칸(footer)에: 스크롤해도 내용을 가리지 않고 늘 보임
    <Sheet side={side} title="장소 추가" onClose={onClose} footer={cands.length > 0 && !busy && (
      <button className="btn primary block" onClick={save} disabled={busy}>
        저장하기{cands[pick] ? ` · ${cands[pick].name}` : ''}
      </button>
    )}>
      {/* 링크·공유 문구·장소 이름 모두 이 한 칸에 */}
      <AutoTextarea minRows={2} placeholder={'지도 앱 공유 링크 붙여넣기 또는 장소 이름\n예) https://naver.me/xxxx · 연남동 파스타'}
        value={text} onChange={(e) => setText(e.target.value)} onPaste={onPaste} enterKeyHint="search"
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); find(); } }} />
      <button className="btn primary block" style={{ margin: '8px 0 12px' }} disabled={!text.trim() || busy} onClick={() => find()}>
        {busy ? <span className="spinner" /> : '찾기'}
      </button>

      {err && <div className="error">{err}</div>}

      {noResult && !isUrl && qText && (
        <div className="add-none">
          <div className="add-none-title">못 찾았어요 😢 이렇게 해 볼까요?</div>
          <a className="btn sm block" href={`https://map.kakao.com/?q=${encodeURIComponent(qText)}`} target="_blank" rel="noopener noreferrer">
            🗺️ 카카오맵에서 찾아보기 ›
          </a>
          <p className="hint">찾은 곳에서 <b>공유 → 링크 복사</b> 후 돌아와 입력칸에 붙여넣으면 바로 찾아요</p>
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
            {/* 목록에 원하는 곳이 없을 때도 같은 검색어로 카카오맵에서 찾아볼 수 있게 */}
            {!isUrl && qText && (
              <p className="hint" style={{ marginTop: 8 }}>
                찾는 곳이 없나요?{' '}
                <a href={`https://map.kakao.com/?q=${encodeURIComponent(qText)}`} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, textDecoration: 'underline' }}>
                  🗺️ 카카오맵에서 '{qText}' 찾아보기 ›
                </a>
                <br />찾은 곳에서 <b>공유 → 링크 복사</b> 후 입력칸에 붙여넣으면 바로 찾아요
              </p>
            )}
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
            <AutoTextarea minRows={2} placeholder="예: 웨이팅 김, 크림파스타 추천" value={memo} onChange={(e) => setMemo(e.target.value)} />
          </div>
          {/* 처음 저장할 때도 인스타 링크를 붙일 수 있게 (저장 전엔 창 안에만 모아 둠) */}
          <InstaLinks urls={insta} onSave={setInsta} busy={busy} />
        </>
      )}
    </Sheet>
  );
}
