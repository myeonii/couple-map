'use client';
import { useEffect, useState } from 'react';
import Sheet from './Sheet';
import ThemeIcon from './ThemeIcon';
import { supabase } from '@/lib/supabase';
import { THEMES, THEME_KEYS } from '@/lib/places';
import InstaLinks from './InstaLinks';
import AutoTextarea from './AutoTextarea';
import { VisitLine, Stars } from './VisitSheet';
import { summarizeVisits } from '@/lib/visits';
import { formatYmd } from '@/lib/dday';
import { wishLine } from '@/lib/tags';

const VISIT_PAGE = 3; // 상세 창에 바로 보일 방문 기록 수 (나머지는 '더 보기')

// panel: PC 지도 오른쪽 칸에 바로 보여 줄 때 (extra: 길찾기 줄 아래 붙일 버튼들)
export default function DetailSheet({ place, members, onClose, onChanged, onVisit, onShowMap, panel = false, extra = null,
  visits = [], visitsReady = false }) {
  const [memo, setMemo] = useState(place.memo || '');
  const sum = summarizeVisits(visits);
  const [showAllVisits, setShowAllVisits] = useState(false);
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
  const showMap = !!onShowMap && place.lat != null;

  return (
    <Sheet title={<span className="title-ti"><ThemeIcon theme={theme} size={20} />{t.label}</span>} onClose={onClose} panel={panel}>
      <div className="detail-title">{place.name}</div>
      <div className="detail-sub">
        {place.address}
        {who && <><br />{who}님이 저장 · {new Date(place.created_at).toLocaleDateString('ko-KR')}</>}
      </div>

      {/* 링크는 카카오맵 하나로 (예전에 네이버 링크로 저장한 곳도 카카오맵으로 열림) */}
      {/* onShowMap: 지도 밖(위시·캘린더·추억 등)에서 열었을 때만 — 앱 지도로 가서 이 핀 띄우기 */}
      <div className={`actions ${showMap ? '' : 'two'}`}>
        {showMap && <button onClick={() => onShowMap(place)}><span className="e">📍</span>지도에서 보기</button>}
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

      {place.status === 'visited' && (visitsReady ? (
        // 방문 기록 쌓기: 요약(몇 번·평균 별점) + 최근 방문부터 한 줄씩. 한 줄을 누르면 그 기록 고치기
        <div className="visit-box">
          <div className="visit-box-head">
            <span>
              다녀온 기록{visits.length > 0 && <> · {visits.length}번</>}
              {sum.avg != null && <span className="visit-avg"> · 평균 ★{sum.avg}</span>}
            </span>
            <button className="btn sm" onClick={() => onVisit(place)}>{visits.length ? '＋ 또 다녀왔어요' : '＋ 기록 남기기'}</button>
          </div>
          {visits.length === 0 && <span className="hint" style={{ margin: 0 }}>별점과 한줄평을 남겨 보세요</span>}
          {visits.slice(0, showAllVisits ? undefined : VISIT_PAGE).map((v) => (
            <button key={v.id} className="visit-row" onClick={() => onVisit(place, v)}>
              <span className="visit-row-date">{v.visited_on ? formatYmd(v.visited_on) : '날짜 없음'}</span>
              <Stars value={v.rating} size={13} />
              {v.review && <span className="visit-row-review">{v.review}</span>}
            </button>
          ))}
          {visits.length > VISIT_PAGE && !showAllVisits && (
            <button className="visit-more" onClick={() => setShowAllVisits(true)}>지난 방문 {visits.length - VISIT_PAGE}번 더 보기</button>
          )}
        </div>
      ) : (
        // visits 테이블이 아직 없을 때: 예전처럼 기록 하나
        <div className="visit-box">
          <div className="visit-box-head">
            <span>다녀온 기록</span>
            <button className="btn sm" onClick={() => onVisit(place)}>{place.rating || place.review ? '수정' : '＋ 기록 남기기'}</button>
          </div>
          {place.rating || place.review || place.visited_on
            ? <VisitLine place={place} size={15} />
            : <span className="hint" style={{ margin: 0 }}>별점과 한줄평을 남겨 보세요</span>}
        </div>
      ))}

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
        {/* 저장 버튼은 '메모' 제목 줄 오른쪽에: 고칠 때 칸 아래로 버튼이 끼어들어 화면이 밀리지 않게 */}
        <label className="label-row">
          <span>메모</span>
          {memo !== (place.memo || '') && (
            <button className="btn dark sm label-btn" disabled={busy}
              onClick={() => update({ memo: memo.trim() || null }, '메모를 저장했어요')}>저장</button>
          )}
        </label>
        <AutoTextarea minRows={2} value={memo} onChange={(e) => setMemo(e.target.value)}
          placeholder="웨이팅, 추천 메뉴, 휴무일 등" />
      </div>

      <InstaLinks urls={place.insta_urls || []} busy={busy}
        onSave={(insta_urls) => update({ insta_urls }, '인스타 링크를 저장했어요')} />

      {wishes.length > 0 && (
        <div className="field">
          <label>연결된 위시</label>
          {wishes.map((w) => (
            <div key={w.id} className={`linked-wish ${w.done ? 'done' : ''}`}>{w.done ? '✓ ' : '✍️ '}{wishLine(w.content)}</div>
          ))}
        </div>
      )}

      <button className="btn block danger" onClick={remove} disabled={busy}>삭제</button>
    </Sheet>
  );
}
