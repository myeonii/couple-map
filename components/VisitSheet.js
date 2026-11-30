'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { todayYmd, formatYmd } from '@/lib/dday';
import Sheet from './Sheet';

export function Stars({ value, size = 13 }) {
  if (!value) return null;
  return (
    <span className="stars" style={{ fontSize: size }} aria-label={`별점 ${value}점`}>
      {'★'.repeat(value)}<span className="off">{'★'.repeat(5 - value)}</span>
    </span>
  );
}

// 다녀온 기록 한 줄 요약: '★★★★☆ · 12.1 · 맛있었다'
export function VisitLine({ place, size }) {
  if (place.status !== 'visited' || !(place.rating || place.visited_on || place.review)) return null;
  return (
    <span className="visit-line">
      <Stars value={place.rating} size={size} />
      {place.visited_on && <span>{formatYmd(place.visited_on).slice(5)}</span>}
      {place.review && <span className="review">{place.review}</span>}
    </span>
  );
}

// 다녀옴 표시 + 날짜·별점·한줄평 기록 (이미 다녀온 곳이면 수정)
export default function VisitSheet({ place, onClose, onSaved }) {
  const already = place.status === 'visited';
  const [date, setDate] = useState(place.visited_on || todayYmd());
  const [rating, setRating] = useState(place.rating || 0);
  const [review, setReview] = useState(place.review || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function save() {
    setBusy(true); setErr('');
    const patch = { status: 'visited', visited_on: date || null, rating: rating || null, review: review.trim() || null };
    const { error } = await supabase.from('places').update(patch).eq('id', place.id);
    setBusy(false);
    if (error) {
      setErr(/visited_on|rating|review/.test(error.message)
        ? 'DB 설정이 아직 안 됐어요. schema.sql 맨 아래 \'다녀온 기록\' 블록을 실행해 주세요' : error.message);
      return;
    }
    onSaved(already ? '기록을 고쳤어요' : `'${place.name}' 다녀옴 🎉`, patch);
  }

  return (
    <Sheet title={already ? '다녀온 기록 수정' : '다녀왔어요 🎉'} onClose={onClose}>
      <div className="detail-title" style={{ fontSize: 18 }}>{place.name}</div>
      <div className="field" style={{ marginTop: 12 }}>
        <label>별점</label>
        <div className="star-pick">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} className={n <= rating ? 'on' : ''} aria-label={`${n}점`}
              onClick={() => setRating(rating === n ? 0 : n)}>★</button>
          ))}
          <span className="hint" style={{ margin: '0 0 0 6px' }}>{rating ? `${rating}점` : '선택 안 함'}</span>
        </div>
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
    </Sheet>
  );
}
