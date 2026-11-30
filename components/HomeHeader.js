'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { dayCount, todayYmd, formatYmd, nextDateLabel } from '@/lib/dday';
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
        <p className="hint">이 날을 1일로 세서 이름 옆에 며칠째인지 보여줘요</p>
      </div>
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" disabled={busy} onClick={save}>
        {busy ? <span className="spinner" /> : '저장'}
      </button>
    </Sheet>
  );
}

// 포스트잇(124×58px, 3줄)에 잘리지 않고 들어가는 글자 수.
// PC Chrome에서 가장 넓은 한글로 27자까지 들어가서, 폰 글꼴 여유를 두고 24자.
const NOTE_MAX = 24;

// 오늘의 한마디 쓰기 (24자, 줄바꿈 없이)
function NoteSheet({ couple, userId, writer, onClose, onSaved }) {
  const [text, setText] = useState((couple.note || '').replace(/\s*\n\s*/g, ' ').slice(0, NOTE_MAX));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function save(value) {
    setBusy(true); setErr('');
    const v = value.trim();
    const { error } = await supabase.from('couples')
      .update({ note: v || null, note_by: v ? userId : null, note_at: v ? new Date().toISOString() : null })
      .eq('id', couple.id);
    setBusy(false);
    if (error) {
      setErr(/note/.test(error.message) ? "DB 설정이 아직 안 됐어요. schema.sql 맨 아래 '오늘의 한마디' 블록을 실행해 주세요" : error.message);
      return;
    }
    onSaved(v ? '포스트잇을 붙였어요 📝' : '포스트잇을 뗐어요');
  }

  return (
    <Sheet title="오늘의 한마디 📝" onClose={onClose} compact>
      {/* 입력칸 오른쪽에 붙이기 버튼, 아래 한 줄에 쓴 사람·떼기·글자 수 → 키보드 위에 작게 */}
      <div className="note-row">
        <textarea className="textarea postit-input" maxLength={NOTE_MAX} autoFocus value={text} rows={2}
          placeholder="예: 오늘 저녁 7시 홍대입구 2번 출구!"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!busy && text.trim() !== (couple.note || '')) save(text); } }}
          onChange={(e) => setText(e.target.value.replace(/\s*\n\s*/g, ' ').slice(0, NOTE_MAX))} />
        <button className="btn primary note-save" disabled={busy || text.trim() === (couple.note || '')} onClick={() => save(text)}>
          {busy ? <span className="spinner" /> : '붙이기'}
        </button>
      </div>
      <div className="hint note-meta">
        <span>
          {couple.note && [writer, ago(couple.note_at)].filter(Boolean).join(' · ')}
          {couple.note && <button className="note-del" disabled={busy} onClick={() => save('')}>떼기</button>}
        </span>
        <span style={{ color: text.length >= NOTE_MAX ? '#c2492b' : undefined }}>{text.length}/{NOTE_MAX}</span>
      </div>
      {err && <div className="error">{err}</div>}
    </Sheet>
  );
}

function ago(iso) {
  if (!iso) return '';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.round(h / 24)}일 전`;
}

// 다음 데이트 날짜 고르기
function NextDateSheet({ couple, onClose, onSaved }) {
  const [date, setDate] = useState(couple.next_date || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function save(value) {
    setBusy(true); setErr('');
    const { error } = await supabase.from('couples').update({ next_date: value || null }).eq('id', couple.id);
    setBusy(false);
    if (error) {
      setErr(/next_date/.test(error.message) ? "DB 설정이 아직 안 됐어요. schema.sql 맨 아래 '다음 데이트' 블록을 실행해 주세요" : error.message);
      return;
    }
    onSaved(value ? '다음 데이트를 정했어요 💕' : '다음 데이트를 지웠어요');
  }

  return (
    <Sheet title="다음 데이트 💕" onClose={onClose}>
      <input className="input" type="date" min={todayYmd()} value={date} onChange={(e) => setDate(e.target.value)} />
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" style={{ marginTop: 12 }} disabled={busy || !date || date === couple.next_date}
        onClick={() => save(date)}>
        {busy ? <span className="spinner" /> : '저장'}
      </button>
      {couple.next_date && (
        <button className="btn block" style={{ marginTop: 8 }} disabled={busy} onClick={() => save('')}>지우기</button>
      )}
    </Sheet>
  );
}

export default function HomeHeader({ couple, members, userId, onNoteSaved }) {
  const [editing, setEditing] = useState(false);
  const [pickingDate, setPickingDate] = useState(false);
  const today = todayYmd();
  const next = nextDateLabel(couple.next_date, today); // 지났으면 null → '정하기' 안내
  const days = couple.started_on ? dayCount(couple.started_on, today) : null;
  const writer = couple.note_by && members.find((m) => m.user_id === couple.note_by)?.nickname;

  return (
    <header className="home-head">
      <div className="home-head-text">
        <div className="home-title-row">
          <h1 className="home-title">{couple.name || '우리'}</h1>
          <img className="home-bear" src="/bear-white.png" alt="" width={52} height={45} />
        </div>
        {/* 타이틀 밑 한 줄: ○일 · 다음 데이트 */}
        <div className="home-sub">
          {days != null && days > 0 && (
            <span className="home-days" title={`${formatYmd(couple.started_on)}부터`}>{days.toLocaleString()}일</span>
          )}
          <button className={`next-date ${next ? '' : 'unset'}`} onClick={() => setPickingDate(true)}>
            {next
              ? <>다음 데이트 {next.date} <b>{next.when}</b></>
              : '다음 데이트 정하기 ›'}
          </button>
        </div>
      </div>

      <button className={`postit ${couple.note ? '' : 'postit-empty'}`} onClick={() => setEditing(true)} aria-label="오늘의 한마디">
        {couple.note ? (
          <span className="postit-text">{couple.note}</span>
        ) : (
          <span className="postit-text">📝 한마디</span>
        )}
      </button>

      {editing && (
        <NoteSheet couple={couple} userId={userId} writer={writer} onClose={() => setEditing(false)}
          onSaved={(m) => { setEditing(false); onNoteSaved(m); }} />
      )}
      {pickingDate && (
        <NextDateSheet couple={couple} onClose={() => setPickingDate(false)}
          onSaved={(m) => { setPickingDate(false); onNoteSaved(m); }} />
      )}
    </header>
  );
}
