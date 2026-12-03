'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { todayYmd, formatYmd } from '@/lib/dday';
import Sheet from './Sheet';
import { placePatchFrom, roundHalf } from '@/lib/visits';

// 별 하나가 얼마나 찼는지 (0 ~ 1, 3.8점이면 네 번째 별이 0.8만큼)
const fillOf = (value, i) => Math.max(0, Math.min(1, value - i));

// 별 표시: ★★★★☆ (3.8처럼 소수점이면 그만큼만 칠함)
export function Stars({ value, size = 13 }) {
  const v = Number(value) || 0;
  if (!v) return null;
  return (
    <span className="stars" style={{ fontSize: size }} aria-label={`별점 ${v}점`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="star">★<span className="fill" style={{ width: `${fillOf(v, i) * 100}%` }}>★</span></span>
      ))}
    </span>
  );
}

// 별 왼쪽 반을 누르면 0.5, 오른쪽 반을 누르면 1점. 같은 점수를 다시 누르면 지우기
// 옆 [− 3.5 ＋]로 0.1점씩 더 섬세하게 (3.8점처럼). 별을 먼저 골라야 켜짐
const STEP_HINT = '별을 누른 뒤 −·＋로 0.1점씩';
function StarPicker({ value, onChange }) {
  const pick = (n) => onChange(value === n ? 0 : n);
  const step = (d) => onChange(Math.min(5, Math.max(0.1, Math.round((value + d) * 10) / 10)));
  return (
    <div className="star-pick">
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="star big">
          ★<span className="fill" style={{ width: `${fillOf(value, i) * 100}%` }}>★</span>
          <button className="half left" aria-label={`${i + 0.5}점`} onClick={() => pick(i + 0.5)} />
          <button className="half right" aria-label={`${i + 1}점`} onClick={() => pick(i + 1)} />
        </span>
      ))}
      <span className="star-fine" title={STEP_HINT}>
        <button className="star-step" disabled={!value || value <= 0.1} onClick={() => step(-0.1)} aria-label="0.1점 내리기">−</button>
        <span className="star-val">{value ? `${value.toFixed(1)}점` : '선택 안 함'}</span>
        <button className="star-step" disabled={!value || value >= 5} onClick={() => step(0.1)} aria-label="0.1점 올리기">＋</button>
      </span>
    </div>
  );
}

// 다녀온 기록 한 줄 요약: '★★★★☆ · 12.1 · 3번 · 맛있었다' (별점은 평균, 날짜·한줄평은 최근, 'N번'은 두 번 이상일 때)
export function VisitLine({ place, size }) {
  if (place.status !== 'visited' || !(place.rating || place.visited_on || place.review)) return null;
  return (
    <span className="visit-line">
      <Stars value={place.rating} size={size} />
      {place.visited_on && <span>{formatYmd(place.visited_on).slice(5)}</span>}
      {place.visit_count > 1 && <span className="visit-n">{place.visit_count}번</span>}
      {place.review && <span className="review">{place.review}</span>}
    </span>
  );
}

const VISITS_HINT = "같은 곳 기록을 쌓으려면 schema.sql 맨 아래 '방문 기록 쌓기' 블록을 실행해 주세요";

// 방문 기록 한 번: 새로 쌓기(visit 없음) 또는 그 기록 고치기·지우기
// 저장하면 장소의 요약 칸(최근 날짜·평균 별점·최근 한줄평)도 다시 맞춤
// visitsReady=false: visits 테이블이 아직 없음 → 예전처럼 장소 칸 하나에 덮어씀
// date: 새 기록의 처음 날짜 (위시를 해본 날로 열 때). 없으면 오늘
export default function VisitSheet({ place, visit = null, visits = [], visitsReady = false, date: startDate = null, onClose, onSaved }) {
  const already = place.status === 'visited';
  // 테이블이 없을 땐 예전처럼 장소 칸을 고치는 화면
  const legacy = !visitsReady;
  const src = visit || (legacy && already ? place : null);
  const [date, setDate] = useState(src?.visited_on || startDate || todayYmd());
  const [rating, setRating] = useState(Number(src?.rating) || 0);
  const [review, setReview] = useState(src?.review || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const fields = () => ({ visited_on: date || null, rating: rating || null, review: review.trim() || null });

  // 바뀐 기록 목록으로 장소 요약 칸 맞추기
  async function syncPlace(next) {
    let patch = { status: 'visited', ...placePatchFrom(next) };
    let { error } = await supabase.from('places').update(patch).eq('id', place.id);
    // '별점 0.1 단위' 블록을 아직 안 돌린 DB: 요약 별점만 예전처럼 0.5 단위로 맞춰 다시
    if (error && /rating_check/.test(error.message) && patch.rating != null) {
      patch = { ...patch, rating: roundHalf(patch.rating) };
      ({ error } = await supabase.from('places').update(patch).eq('id', place.id));
    }
    if (error) throw error;
    return patch;
  }

  async function save() {
    setBusy(true); setErr('');
    try {
      if (legacy) {
        const patch = { status: 'visited', ...fields() };
        const { error } = await supabase.from('places').update(patch).eq('id', place.id);
        if (error) throw error;
        onSaved(already ? '기록을 고쳤어요' : `'${place.name}' 다녀옴 🎉`, patch);
        return;
      }
      let next;
      if (visit) {
        const { error } = await supabase.from('visits').update(fields()).eq('id', visit.id);
        if (error) throw error;
        next = visits.map((v) => (v.id === visit.id ? { ...v, ...fields() } : v));
      } else {
        const { data, error } = await supabase.from('visits')
          .insert({ couple_id: place.couple_id, place_id: place.id, ...fields() }).select('*').single();
        if (error) throw error;
        next = [...visits, data];
      }
      const patch = await syncPlace(next);
      onSaved(visit ? '기록을 고쳤어요' : already ? `${next.length}번째 방문을 남겼어요 🎉` : `'${place.name}' 다녀옴 🎉`, patch);
    } catch (error) {
      setErr(/rating_check/.test(error.message)
        ? "별점을 0.1 단위로 저장하려면 schema.sql 맨 아래 '별점 0.1 단위' 블록을 실행해 주세요"
        : /visits/.test(error.message) ? VISITS_HINT
        : /visited_on|rating|review|smallint|integer/.test(error.message)
          ? 'DB 설정이 아직 안 됐어요. schema.sql 맨 아래 \'다녀온 기록\'·\'별점 0.5점\' 블록을 실행해 주세요' : error.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm('이 방문 기록을 지울까요?')) return;
    setBusy(true); setErr('');
    try {
      const { error } = await supabase.from('visits').delete().eq('id', visit.id);
      if (error) throw error;
      const patch = await syncPlace(visits.filter((v) => v.id !== visit.id));
      onSaved('기록을 지웠어요', patch);
    } catch (error) {
      setErr(error.message);
    } finally {
      setBusy(false);
    }
  }

  const title = visit || (legacy && already) ? '방문 기록 수정' : already ? '또 다녀왔어요 🎉' : '다녀왔어요 🎉';
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="detail-title" style={{ fontSize: 18 }}>{place.name}</div>
      {!visit && already && !legacy && <p className="hint" style={{ margin: '4px 2px 0' }}>{visits.length + 1}번째 방문으로 쌓여요</p>}
      {legacy && already && <p className="hint" style={{ margin: '4px 2px 0' }}>{VISITS_HINT}</p>}
      <div className="field" style={{ marginTop: 12 }}>
        <label>별점</label>
        <StarPicker value={rating} onChange={setRating} />
      </div>
      <div className="field">
        <label>한줄평 <span style={{ fontWeight: 400 }}>· {review.length}/100</span></label>
        <input className="input" maxLength={100} placeholder="예: 파스타 최고, 웨이팅 30분은 각오" value={review}
          onChange={(e) => setReview(e.target.value)} />
      </div>
      <div className="field">
        <label>다녀온 날짜</label>
        <input className="input" type="date" max={todayYmd()} value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" disabled={busy} onClick={save}>
        {busy ? <span className="spinner" /> : '저장'}
      </button>
      {visit && <button className="btn block danger" style={{ marginTop: 8 }} disabled={busy} onClick={remove}>이 기록 지우기</button>}
    </Sheet>
  );
}
