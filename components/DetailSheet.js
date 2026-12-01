'use client';
import { useEffect, useState } from 'react';
import Sheet from './Sheet';
import ThemeIcon from './ThemeIcon';
import { supabase } from '@/lib/supabase';
import { THEMES, THEME_KEYS } from '@/lib/places';
import InstaLinks from './InstaLinks';
import AutoTextarea from './AutoTextarea';
import { VisitLine } from './VisitSheet';

// panel: PC 지도 오른쪽 칸에 바로 보여 줄 때 (extra: 길찾기 줄 아래 붙일 버튼들)
export default function DetailSheet({ place, members, onClose, onChanged, onVisit, panel = false, extra = null }) {
  const [memo, setMemo] = useState(place.memo || '');
  const [theme, setTheme] = useState(place.theme);
  const [busy, setBusy] = useState(false);
  const t = THEMES[theme] || THEMES.etc;
  const who = members.find((m) => m.user_id === place.created_by)?.nickname;
  const [wishes, setWishes] = useState([]);

  useEffect(() => {
    supabase.from('wishes').select('id, content, done').contains('place_ids', [place.id])
      .order('created_at', { ascending: false })
      .then(({ data }) => setWishes(data || []));
  }, [place.id]);

  async function update(patch, msg) {
    setBusy(true);
    const { error } = await supabase.from('places').update(patch).eq('id', place.id);
    setBusy(false);
    if (error) alert(error.message); else onChanged(msg);
  }

  async function remove() {
    if (!confirm(`'${place.name}'을(를) 삭제할까요? 되돌릴 수 없어요.`)) return;
    setBusy(true);
    const { error } = await supabase.from('places').delete().eq('id', place.id);
    setBusy(false);
    if (error) alert(error.message); else { onChanged('삭제했어요'); onClose(); }
  }

  const route = place.lat != null
    ? `https://map.kakao.com/link/to/${encodeURIComponent(place.name)},${place.lat},${place.lng}`
    : null;
  const kakaoView = place.external_id ? `https://place.map.kakao.com/${place.external_id}` : null;

  return (
    <Sheet title={<span className="title-ti"><ThemeIcon theme={theme} size={20} />{t.label}</span>} onClose={onClose} panel={panel}>
      <div className="detail-title">{place.name}</div>
      <div className="detail-sub">
        {place.address}
        {who && <><br />{who}님이 저장 · {new Date(place.created_at).toLocaleDateString('ko-KR')}</>}
      </div>

      {/* 링크는 카카오맵 하나로 (예전에 네이버 링크로 저장한 곳도 카카오맵으로 열림) */}
      <div className="actions two">
        {kakaoView
          ? <a href={kakaoView} target="_blank" rel="noopener noreferrer"><span className="e">🗺️</span>카카오맵</a>
          : place.source_url
            ? <a href={place.source_url} target="_blank" rel="noopener noreferrer"><span className="e">🔗</span>원본 링크</a>
            : <span />}
        {route ? <a href={route} target="_blank" rel="noopener noreferrer"><span className="e">🚗</span>길찾기</a> : <span />}
      </div>
      {extra}

      <button className={`btn block ${place.status === 'visited' ? '' : 'primary'}`} disabled={busy}
        onClick={() => (place.status === 'visited'
          ? update({ status: 'want' }, '가고싶음으로 바꿨어요')
          : onVisit(place))}>
        {place.status === 'visited' ? '↩︎ 다시 가고싶음으로' : '✅ 다녀왔어요'}
      </button>

      {place.status === 'visited' && (
        <div className="visit-box">
          <div className="visit-box-head">
            <span>다녀온 기록</span>
            <button className="btn sm" onClick={() => onVisit(place)}>{place.rating || place.review ? '수정' : '＋ 기록 남기기'}</button>
          </div>
          {place.rating || place.review || place.visited_on
            ? <VisitLine place={place} size={15} />
            : <span className="hint" style={{ margin: 0 }}>별점과 한줄평을 남겨 보세요</span>}
        </div>
      )}

      <div className="field" style={{ marginTop: 18 }}>
        <label>테마</label>
        <div className="theme-pick">
          {THEME_KEYS.map((k) => (
            <button key={k} className={theme === k ? 'on' : ''}
              onClick={() => { setTheme(k); update({ theme: k }, '테마를 바꿨어요'); }}>
              <span className="e"><ThemeIcon theme={k} size={22} /></span>{THEMES[k].label}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label>메모</label>
        <AutoTextarea minRows={4} value={memo} onChange={(e) => setMemo(e.target.value)}
          placeholder="웨이팅, 추천 메뉴, 휴무일 등" />
        {memo !== (place.memo || '') && (
          <button className="btn dark sm" style={{ marginTop: 8 }} disabled={busy}
            onClick={() => update({ memo: memo.trim() || null }, '메모를 저장했어요')}>메모 저장</button>
        )}
      </div>

      <InstaLinks urls={place.insta_urls || []} busy={busy}
        onSave={(insta_urls) => update({ insta_urls }, '인스타 링크를 저장했어요')} />

      {wishes.length > 0 && (
        <div className="field">
          <label>연결된 위시</label>
          {wishes.map((w) => (
            <div key={w.id} className={`linked-wish ${w.done ? 'done' : ''}`}>{w.done ? '✓ ' : '✍️ '}{w.content}</div>
          ))}
        </div>
      )}

      <button className="btn block danger" onClick={remove} disabled={busy}>삭제</button>
    </Sheet>
  );
}
