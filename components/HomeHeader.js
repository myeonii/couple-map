'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { dayCount, nextAnniversary, todayYmd, formatYmd } from '@/lib/dday';
import { KINDS, nextBooking, bookingStatus, badgeText } from '@/lib/booking';
import Sheet from './Sheet';

export function CoupleEditSheet({ couple, onClose, onSaved }) {
  const [name, setName] = useState(couple.name || '');
  const [start, setStart] = useState(couple.started_on || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function save() {
    setBusy(true); setErr('');
    const { error } = await supabase.from('couples')
      .update({ name: name.trim() || '우리', started_on: start || null }).eq('id', couple.id);
    setBusy(false);
    if (error) {
      setErr(/started_on/.test(error.message)
        ? 'DB에 started_on 컬럼이 아직 없어요. schema.sql 맨 아래 블록을 실행해 주세요'
        : error.message);
    } else onSaved();
  }

  return (
    <Sheet title="우리 공간 꾸미기" onClose={onClose}>
      <div className="field">
        <label>타이틀</label>
        <input className="input" maxLength={30} placeholder="예: 우리 데이트 지도" value={name}
          onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label>우리 시작한 날</label>
        <input className="input" type="date" max={todayYmd()} value={start} onChange={(e) => setStart(e.target.value)} />
        <p className="hint">이 날을 1일로 세서 디데이와 다음 기념일을 보여줘요</p>
      </div>
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" disabled={busy} onClick={save}>
        {busy ? <span className="spinner" /> : '저장'}
      </button>
    </Sheet>
  );
}

export default function HomeHeader({ couple, members, onEdit, bookings = [], onBooking }) {
  const today = todayYmd();
  const days = couple.started_on ? dayCount(couple.started_on, today) : null;
  const next = couple.started_on ? nextAnniversary(couple.started_on, today) : null;
  const names = members.map((m) => m.nickname).filter(Boolean);
  const nb = nextBooking(bookings, today);
  const nbSt = nb && bookingStatus(nb, today);

  return (
    <header className="home-head">
      <div className="home-top">
        <span className="home-names">{names.length ? names.join(' 💕 ') : '우리 갈 곳'}</span>
        <button className="home-edit" onClick={onEdit} aria-label="타이틀과 시작한 날 수정">✎</button>
      </div>
      <div className="home-title-row">
        <h1 className="home-title" onClick={onEdit}>{couple.name || '우리'}</h1>
        {days != null && days > 0
          ? <button className="dday-pill" onClick={onEdit} title={`${formatYmd(couple.started_on)}부터`}>💕 {days.toLocaleString()}일</button>
          : <button className="dday-pill ghost" onClick={onEdit}>＋ 시작한 날</button>}
      </div>

      {(next || nb) && (
        <div className="home-stats">
          {nb && (
            <button className={`booking-chip ${nbSt.phase === 'ongoing' || nbSt.dLeft <= 3 ? 'soon' : ''}`} onClick={onBooking}>
              {(KINDS[nb.kind] || KINDS.etc).emoji} <span className="t">{nb.title}</span> <b>{badgeText(nbSt)}</b>
            </button>
          )}
          {next && <span className="next-anniv">🎉 {next.label} {next.dLeft === 0 ? 'D-DAY' : `D-${next.dLeft}`}</span>}
        </div>
      )}
    </header>
  );
}
