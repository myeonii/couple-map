'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { dayCount, todayYmd, formatYmd, nextDateLabel, dayHeading } from '@/lib/dday';
import Sheet from './Sheet';

export function CoupleEditSheet({ couple, members = [], userId, onClose, onSaved }) {
  const [name, setName] = useState(couple.name || '');
  const [start, setStart] = useState(couple.started_on || '');
  // 생일은 members.birthday: 각자 자기 것만 고칠 수 있음 (상대 생일은 보기만)
  const me = members.find((m) => m.user_id === userId);
  const [myBday, setMyBday] = useState(me?.birthday || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function save() {
    setBusy(true); setErr('');
    const row = { name: name.trim() || '우리', started_on: start || null };
    let { error } = await supabase.from('couples').update(row).eq('id', couple.id);
    // 내 생일은 바꿨을 때만 (DB 블록 실행 전이어도 이름·시작한 날은 저장되게)
    if (!error && (myBday || null) !== (me?.birthday || null)) {
      ({ error } = await supabase.from('members').update({ birthday: myBday || null }).eq('user_id', userId));
    }
    setBusy(false);
    if (error) {
      setErr(/birthday/.test(error.message)
        ? "생일을 저장하려면 schema.sql 맨 아래 '생일' 블록을 실행해 주세요"
        : /started_on/.test(error.message)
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
        <p className="hint">이 날을 1일로 세서 이름 옆에 며칠째인지 보여줘요. 100일 단위·주년은 캘린더에 🎉로 떠요</p>
      </div>
      <div className="field">
        <label>생일 <span style={{ fontWeight: 400 }}>· 양력, 캘린더에 매년 🎂로 떠요. 각자 자기 생일만 넣어요</span></label>
        <div className="bday-row">
          <span className="bday-who">나</span>
          <input className="input" type="date" max={todayYmd()} value={myBday} onChange={(e) => setMyBday(e.target.value)} />
        </div>
        {members.filter((m) => m.user_id !== userId).map((m) => (
          <div key={m.user_id} className="bday-row">
            <span className="bday-who">{m.nickname || '상대'}</span>
            <span className="bday-other">{m.birthday ? formatYmd(m.birthday) : '아직 안 넣었어요'}</span>
          </div>
        ))}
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
          <input className="input" maxLength={REPLY_MAX} placeholder="답글 남기기" value={text} enterKeyHint="send"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
          <button className="btn dark note-save" disabled={busy || !text.trim()} onClick={send}>
            {busy ? <span className="spinner" /> : '보내기'}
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

  // 지난 쪽지는 '붙이고 뗄 때' 기준으로 한 줄: 붙어 있는 쪽지를 고치면 새 줄을 쌓지 않고 그 줄 글만 바꿈
  // (붙인 시각 note_at은 그대로 둠 → 쪽지 구분·답글이 note_at으로 이어져 있어서). 새로 붙이려면 떼고 다시 붙이기
  const editing = !!(couple.note && couple.note_at);
  async function save(value) {
    setBusy(true); setErr('');
    const v = value.trim();
    const at = !v ? null : editing ? couple.note_at : new Date().toISOString();
    const { error } = await supabase.from('couples')
      .update({ note: v || null, note_by: v ? userId : null, note_at: at })
      .eq('id', couple.id);
    if (error) {
      setBusy(false);
      setErr(/note/.test(error.message) ? "DB 설정이 아직 안 됐어요. schema.sql 전체를 SQL Editor에서 실행해 주세요" : error.message);
      return;
    }
    // 지난 쪽지 (테이블이 아직 없으면 조용히 넘어감: 붙이기는 그대로 됨)
    if (v && editing) {
      const { data } = await supabase.from('notes').update({ body: v })
        .eq('couple_id', couple.id).eq('note_at', at).select('id');
      // 예전 쪽지라 지난 쪽지 줄이 없으면 그때 한 줄
      if (data && !data.length) await supabase.from('notes').insert({ couple_id: couple.id, body: v, note_at: at, created_by: couple.note_by || userId });
    } else if (v) await supabase.from('notes').insert({ couple_id: couple.id, body: v, note_at: at, created_by: userId });
    setBusy(false);
    onSaved(!v ? '쪽지를 뗐어요' : editing ? '쪽지를 수정했어요 📝' : '쪽지를 붙였어요 📝');
  }

  return (
    <Sheet title="쪽지 📝" onClose={onClose} compact>
      {/* 입력칸 오른쪽에 붙이기 버튼, 아래 한 줄에 쓴 사람·떼기·글자 수 → 키보드 위에 작게 */}
      <div className="note-row">
        <textarea className="textarea postit-input" maxLength={NOTE_MAX} autoFocus={!REPLIES_ON || !couple.note} value={text} rows={2}
          placeholder="예: 오늘 저녁 7시 홍대입구 2번 출구!"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!busy && text.trim() !== (couple.note || '')) save(text); } }}
          onChange={(e) => setText(e.target.value.replace(/\s*\n\s*/g, ' ').slice(0, NOTE_MAX))} />
        <button className="btn primary note-save" disabled={busy || text.trim() === (couple.note || '')} onClick={() => save(text)}>
          {busy ? <span className="spinner" /> : editing ? '수정' : '붙이기'}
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
      <NoteHistory couple={couple} userId={userId} members={members} />
    </Sheet>
  );
}

// 지난 쪽지: 최근 NOTES_FIRST개를 한 번에 → 더 쌓였으면 맨 아래 '이전 날짜 더 불러오기'로 NOTES_MORE개씩 (날짜별로 접혀 있어 넉넉히 읽어도 짧음)
// 날짜마다 묶고, 한 줄씩. 답글은 💬 개수만, 줄을 누르면 글 전체·답글 펼침
const NOTES_FIRST = 60;
const NOTES_MORE = 60;
function NoteHistory({ couple, userId, members }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null);   // null = 아직 안 읽음
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [repliesOf, setRepliesOf] = useState({}); // note_at(ms) → 답글들
  const [openId, setOpenId] = useState(null);     // 답글 펼친 쪽지
  const [openDays, setOpenDays] = useState(() => new Set()); // 펼친 날짜 (오늘·어제는 늘 펼침)
  const [setupErr, setSetupErr] = useState(false);
  const nick = (id) => (id === userId ? '나' : members.find((m) => m.user_id === id)?.nickname || '상대');
  const key = (iso) => new Date(iso).getTime();

  async function loadMore() {
    if (loading) return;
    setLoading(true);
    const from = items?.length || 0;
    const size = from ? NOTES_MORE : NOTES_FIRST;
    // 지금 붙어 있는 쪽지는 위에 따로 보이니 빼고
    let q = supabase.from('notes').select('*').eq('couple_id', couple.id).order('note_at', { ascending: false });
    if (couple.note && couple.note_at) q = q.neq('note_at', couple.note_at);
    const { data, error } = await q.range(from, from + size - 1);
    if (error) { setSetupErr(true); setItems([]); setLoading(false); return; }
    const chunk = data || [];
    setItems([...(items || []), ...chunk]);
    setHasMore(chunk.length === size);
    if (chunk.length && REPLIES_ON) {
      const { data: rs } = await supabase.from('note_replies').select('*').eq('couple_id', couple.id)
        .in('note_at', chunk.map((h) => h.note_at)).order('created_at');
      const m = {};
      (rs || []).forEach((r) => { (m[key(r.note_at)] ||= []).push(r); });
      setRepliesOf((prev) => ({ ...prev, ...m }));
    }
    setLoading(false);
  }

  // 날짜별로 묶음: 제목은 '오늘'·'어제'·'12월 1일 (월)'(다른 해면 연도까지), 줄엔 붙인 시각만
  const today = todayYmd();
  const dayOf = (iso) => dayHeading(todayYmd(new Date(iso)), today);
  const timeOf = (iso) => {
    const d = new Date(iso), h = d.getHours();
    return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  return (
    <div className="note-history">
      <button className="note-history-toggle" onClick={() => { if (!open && items === null) loadMore(); setOpen(!open); }}>
        🗂 지난 쪽지 {open ? '접기' : '보기'}
      </button>
      {open && (
        setupErr ? <div className="hint">지난 쪽지를 남기려면 schema.sql 전체를 SQL Editor에서 실행해 주세요</div>
          : items === null ? <div className="hint">불러오는 중…</div>
            : items.length === 0 ? <div className="hint">아직 지난 쪽지가 없어요. 이제부터 붙이는 쪽지가 여기 쌓여요</div>
              : <>
                {items.map((h, i) => {
                  const rs = repliesOf[key(h.note_at)] || [];
                  const d = dayOf(h.note_at);
                  const showDay = i === 0 || dayOf(items[i - 1].note_at) !== d;
                  // 오늘·어제는 펼쳐 두고, 그 전 날짜는 접어 둠 → 날짜 줄을 눌러 펼치기
                  const recent = d === '오늘' || d === '어제';
                  const dayOpen = recent || openDays.has(d);
                  const n = items.filter((x) => dayOf(x.note_at) === d).length;
                  const opened = openId === h.id;
                  return (
                    <div key={h.id}>
                      {showDay && (recent ? <div className="note-month">{d}</div> : (
                        <button className="note-month note-day-toggle" aria-expanded={dayOpen}
                          onClick={() => setOpenDays((s) => { const t = new Set(s); if (t.has(d)) t.delete(d); else t.add(d); return t; })}>
                          {/* 화살표는 날짜 앞에: 접힘 ▸(옆) → 펼침 ▾(아래)로 돌아감 */}
                          <span className={`note-day-arrow ${dayOpen ? 'open' : ''}`} aria-hidden="true">▾</span>
                          <span className="note-day-label">{d}</span>
                          <span className="note-day-n">{n}개</span>
                        </button>
                      ))}
                      {dayOpen && <>
                      <button className={`note-past ${opened ? 'open' : ''}`} onClick={() => setOpenId(opened ? null : h.id)}
                        aria-expanded={opened}>
                        <span className="note-past-body">{h.body}</span>
                        <span className="note-past-meta">{nick(h.created_by)} · {timeOf(h.note_at)}{rs.length > 0 && <b> 💬{rs.length}</b>}</span>
                      </button>
                      {opened && rs.map((r) => (
                        <div key={r.id} className="note-past-reply"><b>{nick(r.created_by)}</b> {r.body}</div>
                      ))}
                      </>}
                    </div>
                  );
                })}
                {hasMore && (
                  // 접힌 날짜 줄과 헷갈리지 않게 큰 '더보기' 버튼 대신 작은 글자 줄
                  <button className="note-more" disabled={loading} onClick={loadMore}>
                    {loading ? '불러오는 중…' : '↓ 이전 날짜 더 불러오기'}
                  </button>
                )}
              </>
      )}
    </div>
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

export default function HomeHeader({ couple, members, userId, onNoteSaved, onOpenCalendar }) {
  const [editing, setEditing] = useState(false);
  const today = todayYmd();
  // 다음 데이트: 캘린더에서 데이트 날(하트)로 표시한 날 중 오늘 이후 가장 가까운 날 (직접 정하는 기능은 없앰)
  // 캘린더가 하트를 바꾸면 couples.next_date도 바뀌어 실시간으로 다시 읽음
  const [nextDay, setNextDay] = useState(null);
  useEffect(() => {
    supabase.from('plans').select('day').eq('is_date', true).gte('day', today).order('day').limit(1)
      .then(({ data }) => setNextDay(data?.[0]?.day || null));
  }, [couple.id, couple.next_date, today]);
  const next = nextDateLabel(nextDay, today);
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
        </div>
        {/* 타이틀 밑 한 줄: ○일 · 다음 데이트 */}
        <div className="home-sub">
          {days != null && days > 0 && (
            <span className="home-days" title={`${formatYmd(couple.started_on)}부터`}>{days.toLocaleString()}일</span>
          )}
          {/* 다음 데이트가 있으면 캘린더에서 그날 창까지 바로 (그날을 누른 것처럼) */}
          <button className={`next-date ${next ? '' : 'unset'}`} onClick={() => onOpenCalendar?.(next ? nextDay : null)}>
            {next
              ? <>다음 데이트 {next.date} <b>{next.when}</b></>
              : '캘린더에서 데이트 날 정하기 ›'}
          </button>
        </div>
      </div>

      <button className={`postit ${couple.note ? '' : 'postit-empty'}`} onClick={() => setEditing(true)} aria-label="쪽지">
        {couple.note ? (
          <span className="postit-text">{couple.note}</span>
        ) : (
          <span className="postit-text">📝 쪽지</span>
        )}
        {couple.note && replies.length > 0 && <span className="postit-badge">💬 {replies.length}</span>}
        {/* 새 쪽지: 상대가 붙였는데 내가 아직 답글을 안 달았으면 N */}
        {couple.note && couple.note_by && couple.note_by !== userId && !replies.some((r) => r.created_by === userId) && (
          <span className="postit-new" aria-label="새 쪽지">N</span>
        )}
      </button>

      {editing && (
        <NoteSheet couple={couple} userId={userId} writer={writer} members={members}
          replies={replies} repliesOk={repliesOk} onRepliesChanged={loadReplies} onClose={() => setEditing(false)}
          onSaved={(m) => { setEditing(false); onNoteSaved(m); }} />
      )}
    </header>
  );
}
