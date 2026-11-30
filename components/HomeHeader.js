'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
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

// 포스트잇 답글: schema.sql '포스트잇 답글' 블록을 실행한 뒤 true로 켜기 (그 전엔 화면에도 안 보이고 DB도 안 부름)
const REPLIES_ON = true;
const REPLY_MAX = 60;
const REPLY_SETUP = "답글 DB 설정이 아직 안 됐어요. schema.sql 맨 아래 '포스트잇 답글' 블록을 실행해 주세요";

// 지금 붙어 있는 한마디에 달린 답글들 (한마디를 새로 붙이면 답글도 새로 시작)
function NoteReplies({ couple, userId, members, replies, repliesOk, onChanged }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const nick = (id) => (id === userId ? '나' : members.find((m) => m.user_id === id)?.nickname || '상대');

  async function send() {
    const v = text.trim();
    if (!v || busy) return;
    setBusy(true); setErr('');
    const { error } = await supabase.from('note_replies')
      .insert({ couple_id: couple.id, note_at: couple.note_at, body: v.slice(0, REPLY_MAX), created_by: userId });
    setBusy(false);
    if (error) { setErr(/note_replies/.test(error.message) ? REPLY_SETUP : error.message); return; }
    setText('');
    onChanged();
  }

  async function remove(r) {
    if (!confirm('이 답글을 지울까요?')) return;
    const { error } = await supabase.from('note_replies').delete().eq('id', r.id);
    if (error) setErr(error.message); else onChanged();
  }

  return (
    <div className="note-replies">
      <div className="note-replies-title">💬 답글 {replies.length > 0 && replies.length}</div>
      {!repliesOk && <div className="error">{REPLY_SETUP}</div>}
      {replies.map((r) => (
        <div key={r.id} className={`note-reply ${r.created_by === userId ? 'mine' : ''}`}>
          <b>{nick(r.created_by)}</b>
          <span className="body">{r.body}</span>
          <span className="when">{ago(r.created_at)}</span>
          {r.created_by === userId && <button className="note-reply-x" aria-label="답글 지우기" onClick={() => remove(r)}>✕</button>}
        </div>
      ))}
      {repliesOk && (
        <div className="note-row" style={{ marginTop: 8 }}>
          <input className="input" maxLength={REPLY_MAX} placeholder="답글 달기" value={text} enterKeyHint="send"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
          <button className="btn dark note-save" disabled={busy || !text.trim()} onClick={send}>
            {busy ? <span className="spinner" /> : '달기'}
          </button>
        </div>
      )}
      {err && <div className="error">{err}</div>}
    </div>
  );
}

// 오늘의 한마디 쓰기 (24자, 줄바꿈 없이) + 붙어 있으면 아래에 답글
function NoteSheet({ couple, userId, writer, members, replies, repliesOk, onRepliesChanged, onClose, onSaved }) {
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
        <textarea className="textarea postit-input" maxLength={NOTE_MAX} autoFocus={!REPLIES_ON || !couple.note} value={text} rows={2}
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
      {REPLIES_ON && couple.note && couple.note_at && (
        <NoteReplies couple={couple} userId={userId} members={members} replies={replies} repliesOk={repliesOk}
          onChanged={onRepliesChanged} />
      )}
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

  // 포스트잇 답글: 지금 한마디(note_at)에 달린 것만. 테이블이 아직 없으면 repliesOk=false
  const [replies, setReplies] = useState([]);
  const [repliesOk, setRepliesOk] = useState(true);
  const loadReplies = useCallback(async () => {
    if (!REPLIES_ON || !couple.note || !couple.note_at) { setReplies([]); return; }
    const { data, error } = await supabase.from('note_replies').select('*')
      .eq('couple_id', couple.id).eq('note_at', couple.note_at).order('created_at');
    setRepliesOk(!error);
    setReplies(error ? [] : data || []);
  }, [couple.id, couple.note, couple.note_at]);
  const loadRef = useRef(loadReplies);
  loadRef.current = loadReplies;
  useEffect(() => { loadReplies(); }, [loadReplies]);
  useEffect(() => {
    if (!REPLIES_ON) return;
    const ch = supabase.channel(`note-replies-${couple.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'note_replies', filter: `couple_id=eq.${couple.id}` },
        () => loadRef.current())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [couple.id]);

  return (
    <header className="home-head">
      <div className="home-head-text">
        <div className="home-title-row">
          {/* 두 색: 첫 단어는 주황, 나머지는 검정 (띄어쓰기가 없으면 전부 검정) */}
          <h1 className="home-title">{(() => {
            const name = couple.name || '우리';
            const i = name.indexOf(' ');
            return i > 0 ? <><span className="home-title-accent">{name.slice(0, i)}</span>{name.slice(i)}</> : name;
          })()}</h1>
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
        {couple.note && replies.length > 0 && <span className="postit-badge">💬 {replies.length}</span>}
      </button>

      {editing && (
        <NoteSheet couple={couple} userId={userId} writer={writer} members={members}
          replies={replies} repliesOk={repliesOk} onRepliesChanged={loadReplies} onClose={() => setEditing(false)}
          onSaved={(m) => { setEditing(false); onNoteSaved(m); }} />
      )}
      {pickingDate && (
        <NextDateSheet couple={couple} onClose={() => setPickingDate(false)}
          onSaved={(m) => { setPickingDate(false); onNoteSaved(m); }} />
      )}
    </header>
  );
}
