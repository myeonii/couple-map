'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { todayYmd } from '@/lib/dday';
import {
  monthGrid, shiftMonth, weekday, holidayName, SHIFT_KINDS, fillPattern, daysBetween, addDays, isOffKind, weekdayKind, inferCycleAnchor, cycleKind, personSlot,
} from '@/lib/calendar';
import Sheet from './Sheet';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const SETUP_MSG = "캘린더 DB 설정이 아직 안 됐어요. schema.sql 맨 아래 '캘린더' 블록을 실행해 주세요";
// 교대 근무하는 사람이 고를 수 있는 근무 (평일 근무하는 사람은 '휴가' 켜고 끄기만)
const SHIFT_ORDER = ['morning', 'night', 'off', 'vacation'];

// 대근은 칸에선 '대근', 창에선 '대근 모닝'처럼 (long)
const kindLabel = (k, long) => (SHIFT_KINDS[k]?.base && long ? `대근 ${SHIFT_KINDS[SHIFT_KINDS[k].base].label}` : SHIFT_KINDS[k]?.label);

function ShiftPill({ kind, small, label, long }) {
  if (!kind || !SHIFT_KINDS[kind]) return null;
  return <span className={`shift-pill ${kind} ${small ? 'sm' : ''}`}>{label || kindLabel(kind, long)}</span>;
}

// 개인 일정 색 (사람마다 고정: p0 분홍, p1 청록). 달력 칸과 날짜 창에서 같은 색
const personCls = (members, uid) => `p${personSlot(members.map((m) => m.user_id), uid)}`;

const md = (ymd) => `${+ymd.slice(5, 7)}월 ${+ymd.slice(8)}일 (${WEEK[weekday(ymd)]})`;

// 날짜를 누르면: 그날 근무 고치기 + "이때 이거 하자" 계획
function DaySheet({ day, coupleId, userId, members, shiftWorkerIds = [], baseOf = {}, shiftsOf, plans, places, nextDate,
  onClose, onChanged, onOpenPlace, onOpenWish, toast }) {
  const [title, setTitle] = useState('');
  const [placeId, setPlaceId] = useState('');
  const [wishId, setWishId] = useState('');
  const [myTitle, setMyTitle] = useState('');      // 개인 일정
  const [myWho, setMyWho] = useState(userId);
  const [wishes, setWishes] = useState([]);
  const [busy, setBusy] = useState(false);
  // 위시 붙이기용: 창을 열 때 위시 목록 (아직 안 한 것 먼저)
  useEffect(() => {
    supabase.from('wishes').select('id, content, done').order('created_at', { ascending: false })
      .then(({ data }) => setWishes((data || []).sort((a, b) => a.done - b.done)));
  }, []);
  const wishOf = (id) => wishes.find((w) => w.id === id);
  const short = (t, n = 24) => (t.length > n ? `${t.slice(0, n)}…` : t);
  // 할 일 글자로 관련 장소·위시 추천 (이미 붙인 종류는 빼고, 합쳐서 5개)
  const q = title.trim().toLowerCase();
  const suggestions = q.length < 1 ? [] : [
    ...(placeId ? [] : places.filter((p) => `${p.name} ${p.address || ''}`.toLowerCase().includes(q)).slice(0, 3)
      .map((p) => ({ kind: 'place', id: p.id, label: `📍 ${p.name}`, sub: p.region_sigungu || '' }))),
    ...(wishId ? [] : wishes.filter((w) => w.content.toLowerCase().includes(q)).slice(0, 3)
      .map((w) => ({ kind: 'wish', id: w.id, label: `${w.done ? '✓' : '✍️'} ${short(w.content.replace(/\s+/g, ' '), 30)}` }))),
  ].slice(0, 5);
  const nick = (m) => (m.user_id === userId ? '나' : m.nickname || '상대');
  const placeOf = (id) => places.find((p) => p.id === id);
  const sortedPlaces = useMemo(() => [...places].sort((a, b) => a.name.localeCompare(b.name)), [places]);
  const bothOff = members.length === 2 && members.every((m) => isOffKind(shiftsOf[m.user_id]));
  // 교대 근무하는 사람 (모르면 내가 아닌 사람으로 봄)
  const [freePick, setFreePick] = useState(false); // '직접 고르기' 펼침
  const isShifter = (m) => (shiftWorkerIds.length ? shiftWorkerIds.includes(m.user_id) : m.user_id !== userId);
  const shifters = members.filter(isShifter);
  const weekdayers = members.filter((m) => !isShifter(m));

  async function setShift(m, kind) {
    setBusy(true);
    const { error } = kind
      ? await supabase.from('shifts').upsert({ couple_id: coupleId, user_id: m.user_id, day, kind, updated_at: new Date().toISOString() })
      : await supabase.from('shifts').delete().eq('user_id', m.user_id).eq('day', day);
    setBusy(false);
    if (error) toast(/shifts/.test(error.message) ? SETUP_MSG : error.message);
    else onChanged();
  }

  async function addPlan() {
    const t = title.trim() || placeOf(placeId)?.name || wishOf(wishId)?.content.replace(/\s+/g, ' ');
    if (!t || busy) return;
    setBusy(true);
    const { error } = await supabase.from('plans')
      .insert({ couple_id: coupleId, day, title: t.slice(0, 60), place_id: placeId || null, wish_id: wishId || null, created_by: userId });
    setBusy(false);
    if (error) { toast(/plans/.test(error.message) ? SETUP_MSG : error.message); return; }
    setTitle(''); setPlaceId(''); setWishId('');
    onChanged();
  }

  async function addPersonal() {
    const t = myTitle.trim();
    if (!t || busy) return;
    setBusy(true);
    const { error } = await supabase.from('plans')
      .insert({ couple_id: coupleId, day, title: t.slice(0, 60), for_user: myWho, created_by: userId });
    setBusy(false);
    if (error) {
      toast(/for_user/.test(error.message) ? "개인 일정 DB 설정이 아직 안 됐어요. schema.sql 맨 아래 '캘린더 개인 일정' 블록을 실행해 주세요" : error.message);
      return;
    }
    setMyTitle('');
    onChanged();
  }

  async function removePlan(p) {
    if (!confirm(`'${p.title}'을(를) 지울까요?`)) return;
    const { error } = await supabase.from('plans').delete().eq('id', p.id);
    if (error) toast(error.message); else onChanged();
  }

  const hol = holidayName(day);
  const [mode, setMode] = useState('read'); // 먼저 읽기, '편집'을 눌러야 고치기
  const together = plans.filter((p) => !p.for_user && !p.is_date);
  const personal = plans.filter((p) => p.for_user);
  // 데이트 날: 캘린더에서 표시한 날(is_date) 또는 홈 헤더에서 정한 다음 데이트
  const datePlan = plans.find((p) => p.is_date);
  const isDateDay = !!datePlan || nextDate === day;

  // 홈 '다음 데이트'를 캘린더 데이트 날과 맞추기
  async function syncNextDate(turnedOn) {
    const today = todayYmd();
    let next = nextDate && nextDate >= today ? nextDate : null;
    if (turnedOn) {
      if (day >= today && (!next || day < next)) next = day;
    } else if (next === day) {
      const { data } = await supabase.from('plans').select('day').eq('is_date', true).gte('day', today)
        .neq('day', day).order('day').limit(1);
      next = data?.[0]?.day || null;
    } else return;
    if (next !== nextDate) await supabase.from('couples').update({ next_date: next }).eq('id', coupleId);
  }

  async function toggleDate() {
    if (busy) return;
    setBusy(true);
    const on = !isDateDay;
    const { error } = on
      ? await supabase.from('plans').insert({ couple_id: coupleId, day, title: '데이트', is_date: true, created_by: userId })
      : datePlan
        ? await supabase.from('plans').delete().eq('id', datePlan.id)
        : { error: null };
    if (error) {
      setBusy(false);
      toast(/is_date/.test(error.message) ? "데이트 날 DB 설정이 아직 안 됐어요. schema.sql 맨 아래 '캘린더 데이트 날' 블록을 실행해 주세요" : error.message);
      return;
    }
    await syncNextDate(on);
    setBusy(false);
    onChanged();
    toast(on ? '데이트 날로 표시했어요 💕' : '데이트 날 표시를 뺐어요');
  }

  // 같이 할 일 한 줄. 제목이 붙인 장소·위시 이름과 같으면 칩을 따로 달지 않고 제목에 아이콘만
  // 같이 할 일 한 줄: 글자는 제목 한 번만. 붙인 위시·장소는 제목 앞 아이콘(✍️ 📍)으로만, 장소가 있으면 눌러서 상세
  const planRow = (p, editable) => {
    const place = p.place_id && placeOf(p.place_id);
    const wish = p.wish_id && wishOf(p.wish_id);
    const icons = `${wish ? '✍️' : ''}${place ? '📍' : ''}`;
    const label = <>{icons && <span className="cal-plan-icons">{icons}</span>}{p.title}</>;
    return (
      <div key={p.id} className="cal-plan-item ours">
        {/* 위시가 붙은 일정은 위시 상세로, 장소만 붙은 일정은 장소 상세로 */}
        {wish && onOpenWish
          ? <button className="t cal-plan-link" onClick={() => onOpenWish(wish.id)}>{label} ›</button>
          : place
            ? <button className="t cal-plan-link" onClick={() => onOpenPlace(place)}>{label} ›</button>
            : <span className="t">{label}</span>}
        {editable && <button className="note-reply-x" aria-label="지우기" onClick={() => removePlan(p)}>✕</button>}
      </div>
    );
  };
  const personalRow = (p, editable) => {
    const m = members.find((x) => x.user_id === p.for_user);
    return (
      <div key={p.id} className={`cal-plan-item personal ${personCls(members, p.for_user)}`}>
        <b className="who">{m ? nick(m) : '?'}</b>
        <span className="t">{p.title}</span>
        {editable && <button className="note-reply-x" aria-label="지우기" onClick={() => removePlan(p)}>✕</button>}
      </div>
    );
  };

  // 제목 옆 하트: 누르면 데이트 날 켜고 끄기 (읽기·편집 둘 다)
  const head = (
    <span className="cal-sheet-title">
      {md(day)}{hol && <span className="cal-hol-title"> · {hol}</span>}
      <button className={`cal-heart-btn ${isDateDay ? 'on' : ''}`} aria-pressed={isDateDay} aria-label="데이트 날"
        disabled={busy} onClick={toggleDate}>
        {isDateDay ? '♥ 데이트' : '♡'}
      </button>
    </span>
  );
  const notes = (
    <>
      {bothOff && <div className="cal-both-note">💕 둘 다 쉬는 날이에요</div>}
    </>
  );

  if (mode === 'read') {
    const shiftSummary = [
      ...shifters.filter((m) => shiftsOf[m.user_id]).map((m) => (
        <span key={m.user_id} className="cal-read-shift">
          <b>{nick(m)}</b><ShiftPill kind={shiftsOf[m.user_id]} small long />
        </span>
      )),
      ...weekdayers.filter((m) => shiftsOf[m.user_id] === 'vacation').map((m) => (
        <span key={m.user_id} className="cal-read-shift"><b>{nick(m)}</b><ShiftPill kind="vacation" small /></span>
      )),
    ];
    const empty = together.length === 0 && personal.length === 0;
    return (
      <Sheet side title={head} onClose={onClose}>
        {notes}
        {shiftSummary.length > 0 && <div className="cal-read-shifts">{shiftSummary}</div>}
        {together.length > 0 && (
          <div className="field">
            <label>우리 일정</label>
            {together.map((p) => planRow(p, false))}
          </div>
        )}
        {personal.length > 0 && (
          <div className="field">
            <label>개인 일정</label>
            {personal.map((p) => personalRow(p, false))}
          </div>
        )}
        {empty && <p className="hint cal-read-empty">아직 이날 일정이 없어요</p>}
        <button className="btn dark block" style={{ marginTop: 6 }} onClick={() => setMode('edit')}>✏️ 편집</button>
      </Sheet>
    );
  }

  return (
    <Sheet side title={head} onClose={onClose}>
      {bothOff && <div className="cal-both-note">💕 둘 다 쉬는 날이에요</div>}

      <div className="field">
        {/* 한 줄: 교대 근무하는 사람은 모닝·야간·비·휴가 고르기, 평일 근무하는 사람은 '휴가' 켜고 끄기만 */}
        <label>근무 · 휴가</label>
        <div className="cal-shift-line">
          {shifters.map((m) => {
            const cur = shiftsOf[m.user_id];
            const base = baseOf[m.user_id]; // 패턴대로라면 원래 근무 (모르면 null)
            if (base && !freePick) {
              // 원래 쉬는 날이면 대근 모닝·야간, 원래 근무날이면 휴가. 끄면 원래대로
              const toggles = base === 'off' ? ['sub_morning', 'sub_night'] : ['vacation'];
              return (
                <div key={m.user_id} className="cal-shift-pick">
                  <b className="who">{nick(m)}</b>
                  <span className="cal-base">원래 <ShiftPill kind={base} small /></span>
                  {toggles.map((k) => (
                    <button key={k} disabled={busy} className={`cal-sub-toggle ${cur === k ? 'on' : ''}`} aria-pressed={cur === k}
                      onClick={() => setShift(m, cur === k ? base : k)}>
                      {k === 'vacation' ? '🌴 휴가' : `🔁 ${kindLabel(k, true)}`}
                    </button>
                  ))}
                </div>
              );
            }
            return (
              <div key={m.user_id} className={`cal-shift-pick ${cur ? 'has-pick' : ''}`}>
                <b className="who">{nick(m)}</b>
                {[...SHIFT_ORDER, 'sub_morning', 'sub_night'].map((k) => (
                  <button key={k} disabled={busy} className={cur === k ? 'on' : ''}
                    onClick={() => setShift(m, cur === k ? null : k)}>
                    <ShiftPill kind={k} small long />
                  </button>
                ))}
              </div>
            );
          })}
          {weekdayers.map((m) => {
            const on = shiftsOf[m.user_id] === 'vacation';
            return (
              // 끄면 그날 원래대로 (평일 근무 / 주말·공휴일 쉼)
              <button key={m.user_id} disabled={busy} className={`cal-vac-toggle ${on ? 'on' : ''}`} aria-pressed={on}
                onClick={() => setShift(m, on ? weekdayKind(day) : 'vacation')}>
                🌴 {nick(m)} 휴가
              </button>
            );
          })}
        </div>
        {shifters.length > 0 && (
          <p className="hint">
            {shifters.some((m) => baseOf[m.user_id]) && !freePick ? '대근·휴가를 끄면 원래 근무로 돌아가요 · ' : '한 번 더 누르면 비워요 · '}
            <button className="cal-free-link" onClick={() => setFreePick(!freePick)}>{freePick ? '간단히 보기' : '직접 고르기'}</button>
          </p>
        )}
      </div>

      <div className="field">
        <label>우리 일정</label>
        {together.map((p) => planRow(p, true))}
        {/* 한 줄: 할 일 + 📍 장소 · ✍️ 위시 (아이콘을 누르면 폰 기본 고르기 창) + 추가 */}
        {/* 입력칸 안에 붙인 장소·위시 칩 + 글자 (칩의 ✕로 빼기, 글자가 비었을 때 지우기 키로도 빠짐) */}
        <div className="todo-add">
          <div className="input todo-input">
            {placeId && <span className="place-chip">📍 {short(placeOf(placeId)?.name || '', 10)}<button className="chip-x" aria-label="장소 빼기" onClick={() => setPlaceId('')}>✕</button></span>}
            {wishId && <span className="place-chip wish-link">✍️ {short(wishOf(wishId)?.content || '', 10)}<button className="chip-x" aria-label="위시 빼기" onClick={() => setWishId('')}>✕</button></span>}
            <input maxLength={60} placeholder={placeId || wishId ? '할 일 (비우면 붙인 이름으로)' : '할 일 적기'} value={title}
              onChange={(e) => setTitle(e.target.value)} enterKeyHint="done"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); addPlan(); }
                if (e.key === 'Backspace' && !title) { if (wishId) setWishId(''); else if (placeId) setPlaceId(''); }
              }} />
          </div>
          <button className="btn primary sm todo-add-btn" disabled={busy || (!title.trim() && !placeId && !wishId)} onClick={addPlan}>추가</button>
        </div>
        {/* 할 일을 적으면 관련된 장소·위시가 아래 떠서 눌러 붙이기 */}
        {suggestions.length > 0 && (
          <div className="todo-search">
            {suggestions.map((r) => (
              <button key={r.kind + r.id} className="todo-search-item" onClick={() => {
                // 찾으려고 친 글자는 칩으로 바뀌니까 지움
                if (r.kind === 'place') setPlaceId(r.id); else setWishId(r.id);
                setTitle('');
              }}>
                <span>{r.label}</span>{r.sub && <span className="sub">{r.sub}</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="field">
        <label>개인 일정</label>
        {personal.map((p) => personalRow(p, true))}
        <div className="row">
          <div className="seg cal-who">
            {members.map((m) => (
              <button key={m.user_id} className={`${personCls(members, m.user_id)} ${myWho === m.user_id ? 'on' : ''}`} onClick={() => setMyWho(m.user_id)}>{nick(m)}</button>
            ))}
          </div>
          <input className="input" style={{ flex: 1 }} maxLength={60} placeholder="예: 회식, 병원, 친구 약속" value={myTitle}
            onChange={(e) => setMyTitle(e.target.value)} enterKeyHint="done"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); addPersonal(); } }} />
          <button className="btn dark sm" style={{ height: 48 }} disabled={busy || !myTitle.trim()} onClick={addPersonal}>추가</button>
        </div>
      </div>
      <button className="btn block" onClick={() => setMode('read')}>완료</button>
    </Sheet>
  );
}

// 근무를 패턴으로 몇 달치 한 번에 채우기 (설정 화면에서 열림)
export function FillSheet({ coupleId, userId, members, onClose, onDone, toast, from }) {
  const [who, setWho] = useState(members.find((m) => m.user_id !== userId)?.user_id || userId);
  const [pattern, setPattern] = useState(who === userId ? 'weekday' : 'cycle');
  const [anchor, setAnchor] = useState(todayYmd());
  const [months, setMonths] = useState(6);
  const [busy, setBusy] = useState(false);
  const nick = (m) => (m.user_id === userId ? '나' : m.nickname || '상대');
  const end = shiftMonth(+from.slice(0, 4), +from.slice(5, 7), months); // months달 뒤 1일의 전날까지
  const to = addDays(`${end.year}-${String(end.month).padStart(2, '0')}-01`, -1);
  const days = daysBetween(from, to) + 1;

  async function save() {
    if (pattern === 'cycle' && !anchor) return;
    if (!confirm(`${nick(members.find((m) => m.user_id === who))}의 근무를 ${from.slice(5).replace('-', '/')}부터 ${to.slice(5).replace('-', '/')}까지 ${days}일 채울까요?\n이미 넣은 날도 덮어써요.`)) return;
    setBusy(true);
    const now = new Date().toISOString();
    const rows = fillPattern(pattern, from, days, anchor).map((r) => ({ couple_id: coupleId, user_id: who, day: r.day, kind: r.kind, updated_at: now }));
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await supabase.from('shifts').upsert(rows.slice(i, i + 200));
      if (error) { setBusy(false); toast(/shifts/.test(error.message) ? SETUP_MSG : error.message); return; }
    }
    setBusy(false);
    onDone(`${days}일 근무를 채웠어요 🗓️`);
  }

  return (
    <Sheet title="근무 채우기" onClose={onClose}>
      <div className="field">
        <label>누구 근무</label>
        <div className="seg">
          {members.map((m) => (
            <button key={m.user_id} className={who === m.user_id ? 'on' : ''}
              onClick={() => { setWho(m.user_id); setPattern(m.user_id === userId ? 'weekday' : 'cycle'); }}>{nick(m)}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>패턴</label>
        <button className={`cand ${pattern === 'cycle' ? 'on' : ''}`} onClick={() => setPattern('cycle')}>
          <span className="radio" />
          <span><div className="name">3일씩 모닝 → 비 → 야간 → 비</div><div className="meta">12일마다 반복</div></span>
        </button>
        <button className={`cand ${pattern === 'weekday' ? 'on' : ''}`} onClick={() => setPattern('weekday')}>
          <span className="radio" />
          <span><div className="name">평일 근무 · 주말·공휴일 쉼</div><div className="meta">대체공휴일 포함</div></span>
        </button>
      </div>
      {pattern === 'cycle' && (
        <div className="field">
          <label>모닝 첫날 (아무 주기나 하나)</label>
          <input className="input" type="date" value={anchor} onChange={(e) => setAnchor(e.target.value)} />
          <p className="hint">예: 9일·10일·11일이 모닝이면 9일</p>
        </div>
      )}
      <div className="field">
        <label>기간</label>
        <div className="seg">
          {[3, 6, 12].map((n) => <button key={n} className={months === n ? 'on' : ''} onClick={() => setMonths(n)}>{n}개월</button>)}
        </div>
        <p className="hint">{from.slice(0, 7).replace('-', '년 ')}월부터 {days}일 · 하루씩 바뀐 날은 날짜를 눌러 고치면 돼요</p>
      </div>
      <button className="btn primary block" disabled={busy || (pattern === 'cycle' && !anchor)} onClick={save}>
        {busy ? <span className="spinner" /> : '채우기'}
      </button>
    </Sheet>
  );
}

// 티켓은 캘린더에 안 보여 줌 (위시 탭 '🎫 티켓'에서만)
export default function CalendarView({ coupleId, userId, members, places, nextDate, toast, onOpenSettings, onOpenPlace, onOpenWish }) {
  const today = todayYmd();
  const [ym, setYm] = useState({ year: +today.slice(0, 4), month: +today.slice(5, 7) });
  const grid = useMemo(() => monthGrid(ym.year, ym.month), [ym]);
  const first = grid[0].ymd, last = grid[grid.length - 1].ymd;
  const [shifts, setShifts] = useState([]);
  const [plans, setPlans] = useState([]);
  const [ok, setOk] = useState(true);
  const [openDay, setOpenDay] = useState(null);

  const load = useCallback(async () => {
    const [s, p] = await Promise.all([
      supabase.from('shifts').select('user_id, day, kind').gte('day', first).lte('day', last),
      supabase.from('plans').select('*').gte('day', first).lte('day', last).order('created_at'),
    ]);
    setOk(!s.error && !p.error);
    setShifts(s.data || []);
    setPlans(p.data || []);
  }, [first, last]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const ch = supabase.channel(`calendar-${coupleId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shifts', filter: `couple_id=eq.${coupleId}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'plans', filter: `couple_id=eq.${coupleId}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [coupleId, load]);

  // 날짜 → { user_id: kind }
  const byDay = useMemo(() => {
    const m = {};
    shifts.forEach((s) => { (m[s.day] ||= {})[s.user_id] = s.kind; });
    return m;
  }, [shifts]);
  // 칸에는 교대 근무(모닝·야간이 있는 사람)만 크게 보여 줌. 평일 근무하는 사람은 '둘 다 쉼' 표시에만 씀
  const shiftWorkers = members.filter((m) => shifts.some((s) => s.user_id === m.user_id && ['morning', 'night', 'sub_morning', 'sub_night'].includes(s.kind)));
  // 교대 근무하는 사람마다 근무표에서 찾은 패턴 기준일 → 날짜별 '원래 근무'
  const anchors = useMemo(() => Object.fromEntries(shiftWorkers.map((m) =>
    [m.user_id, inferCycleAnchor(shifts.filter((s) => s.user_id === m.user_id).sort((a, b) => a.day.localeCompare(b.day)))])),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [shifts, members]);
  const plansOf = (d) => plans.filter((p) => p.day === d);
  // 티켓은 날짜 지정(공연·예약)만, 그 시작날 하루에만 (기간 내내 깔지 않음). 유효기간 티켓은 안 보여 줌
  const bothOff = (d) => members.length === 2 && members.every((m) => isOffKind(byDay[d]?.[m.user_id]));
  const nickOf = (m) => (m.user_id === userId ? '나' : m.nickname || '상대');
  const go = (delta) => setYm(shiftMonth(ym.year, ym.month, delta));

  return (
    <div className="screen">
      <div className="topbar">
        <div className="cal-head">
          <h1 className="plan-title">캘린더 <img className="title-art" src="/cheer.png" alt="" width={98} height={38} /></h1>
          <button className="cal-gear" onClick={onOpenSettings} aria-label="설정">⚙️</button>
        </div>
        <div className="cal-nav">
          <button onClick={() => go(-1)} aria-label="이전 달">‹</button>
          <b>{ym.year}.{String(ym.month).padStart(2, '0')}</b>
          <button onClick={() => go(1)} aria-label="다음 달">›</button>
          <button className="cal-today" onClick={() => setYm({ year: +today.slice(0, 4), month: +today.slice(5, 7) })}>오늘</button>
        </div>
        <div className="cal-week">
          {WEEK.map((w, i) => <span key={w} className={i === 0 ? 'sun' : i === 6 ? 'sat' : ''}>{w}</span>)}
        </div>
      </div>

      {!ok && <div className="error" style={{ margin: '8px 16px' }}>{SETUP_MSG}</div>}

      <div className="cal-grid">
        {grid.map(({ ymd, day, inMonth }) => {
          const wd = weekday(ymd), hol = holidayName(ymd);
          const ps = plansOf(ymd);
          // 데이트 날은 막대 대신 날짜 옆 꽉 찬 하트, 둘 다 쉬는 날은 칸 바탕색만
          const isDate = nextDate === ymd || ps.some((p) => p.is_date);
          const vacs = members.filter((m) => byDay[ymd]?.[m.user_id] === 'vacation');
          const items = [
            ...ps.filter((p) => !p.for_user && !p.is_date).map((p) => ({ k: 'plan', t: p.title })),
            ...ps.filter((p) => p.for_user).map((p) => {
              const m = members.find((x) => x.user_id === p.for_user);
              return { k: `personal ${personCls(members, p.for_user)}`, t: `${m ? nickOf(m) : ''} ${p.title}`.trim() };
            }),
          ];
          return (
            <button key={ymd} className={`cal-cell ${inMonth ? '' : 'out'} ${ymd === today ? 'today' : ''} ${bothOff(ymd) ? 'both-off' : ''}`}
              onClick={() => setOpenDay(ymd)}>
              <div className="cal-date">
                <span className={wd === 0 || hol ? 'sun' : wd === 6 ? 'sat' : ''}>{day}</span>
                {isDate && <span className="cal-date-heart" aria-label="데이트">♥</span>}
                {/* 휴가는 칸을 차지하지 않게 날짜 옆 야자수만 (누가 쉬는지는 날짜를 누르면 보임) */}
                {vacs.length > 0 && (
                  <span className="cal-date-vac" aria-label={`${vacs.map(nickOf).join('·')} 휴가`}>{'🌴'.repeat(vacs.length)}</span>
                )}
                {hol && <span className="cal-hol">{hol}</span>}
              </div>
              {shiftWorkers.map((m) => byDay[ymd]?.[m.user_id] !== 'vacation' && <ShiftPill key={m.user_id} kind={byDay[ymd]?.[m.user_id]} />)}
              {items.slice(0, 2).map((it, i) => <div key={i} className={`cal-bar ${it.k}`}>{it.t}</div>)}
              {items.length > 2 && <div className="cal-more">+{items.length - 2}</div>}
            </button>
          );
        })}
      </div>
      {/* 달력 아래 여백 (하단 탭에 마지막 줄이 가리지 않게) */}
      <div className="cal-foot" />

      {openDay && (
        <DaySheet key={`day-${openDay}`} day={openDay} coupleId={coupleId} userId={userId} members={members}
          shiftWorkerIds={shiftWorkers.map((m) => m.user_id)}
          baseOf={Object.fromEntries(Object.entries(anchors).map(([u, a]) => [u, a ? cycleKind(a, openDay) : null]))}
          shiftsOf={byDay[openDay] || {}} plans={plansOf(openDay)} places={places}
          nextDate={nextDate} onClose={() => setOpenDay(null)} onChanged={load}
          onOpenPlace={onOpenPlace} onOpenWish={onOpenWish} toast={toast} />
      )}
    </div>
  );
}
