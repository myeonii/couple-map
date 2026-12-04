'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import useAddSignal from './useAddSignal';
import { todayYmd, specialDays, nextDateLabel } from '@/lib/dday';
import {
  monthGrid, shiftMonth, weekday, holidayName, SHIFT_KINDS, fillPattern, daysBetween, addDays, isOffKind, weekdayKind, inferCycleAnchor, cycleKind, personSlot, planLinks, nextBothOff, rangeDays, groupProposals, doneWishOn,
} from '@/lib/calendar';
import Sheet from './Sheet';
import { stripTags, wishLine } from '@/lib/tags';
import EasterArt from './EasterArt';
import AutoTextarea from './AutoTextarea';
import { Stars } from './VisitSheet';
import { visitsOnDay, planCoversPlace } from '@/lib/memories';
import ThemeIcon from './ThemeIcon';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const SETUP_MSG = "캘린더 DB 설정이 아직 안 됐어요. schema.sql 맨 아래 '캘린더' 블록을 실행해 주세요";
const MEMO_SETUP = "메모 DB 설정이 아직 안 됐어요. schema.sql 맨 아래 '캘린더 메모' 블록을 실행해 주세요";
const MEMO_MAX = 500; // 날짜 메모 글자 수 (day_memos.memo 제한과 같게)
// '직접 고르기'에서 고를 수 있는 것: 모닝·야간·비는 근무표 고정 패턴이라 빼고 휴가·대근만
const FREE_PICK = ['vacation', 'sub_morning', 'sub_night'];

// 대근은 칸에선 '대근', 창에선 '대근 모닝'처럼 (long)
const kindLabel = (k, long) => (SHIFT_KINDS[k]?.base && long ? `대근 ${SHIFT_KINDS[SHIFT_KINDS[k].base].label}` : SHIFT_KINDS[k]?.label);

function ShiftPill({ kind, small, label, long }) {
  if (!kind || !SHIFT_KINDS[kind]) return null;
  return <span className={`shift-pill ${kind} ${small ? 'sm' : ''}`}>{label || kindLabel(kind, long)}</span>;
}

// 개인 일정 색 (사람마다 고정: p0 분홍, p1 청록). 달력 칸과 날짜 창에서 같은 색
const personCls = (members, uid) => `p${personSlot(members.map((m) => m.user_id), uid)}`;

// 기념일 글자: 🎉 300일 · 🎉 1주년 · 🎂 도니 (long: 날짜 창 제목용 '도니 생일')
const specialText = (x, long) => (x.kind === 'birthday' ? `🎂 ${x.label}${long ? ' 생일' : ''}` : `🎉 ${x.label}`);

const md = (ymd) => `${+ymd.slice(5, 7)}월 ${+ymd.slice(8)}일 (${WEEK[weekday(ymd)]})`;

// 날짜를 누르면: 그날 근무 고치기 + "이때 이거 하자" 계획
// dayVisits: 그날 다녀온 곳 [{ visit, place }] (방문 기록을 읽어서 보여 줌. 일정으로 따로 저장하지 않음)
// memo: 그날 메모 (day_memos, 아무 날에나 한 칸). 지난 날·오늘은 '일기', 앞으로 올 날은 '메모'로 보여 줌
// memoBy·memoAt: 마지막으로 쓴 사람·시각 (일기 아래 작게)
// doneWishes: 그날(또는 그 기간에) 해본 위시 (위시에 해본 날을 넣으면 자동으로. 일정으로 따로 저장하지 않음)
function DaySheet({ day, coupleId, userId, members, shiftWorkerIds = [], baseOf = {}, shiftsOf, plans, places, nextDate, specials = [], dayVisits = [], doneWishes = [], memo = '',
  memoBy, memoAt, onClose, onChanged, onOpenPlace, onOpenWish, toast }) {
  const [title, setTitle] = useState('');
  const [placeIds, setPlaceIds] = useState([]); // 우리 일정에 붙일 장소들
  const [wishIds, setWishIds] = useState([]);   // 우리 일정에 붙일 위시들
  const [myTitle, setMyTitle] = useState('');      // 개인 일정
  const [myWho, setMyWho] = useState(userId);
  const [memoText, setMemoText] = useState(memo); // 그날 메모 (수정 화면)
  // 추억에서 다른 달 날짜로 바로 오면 창이 그 달 메모를 읽기 전에 열림 → 메모가 늦게 오면 칸도 따라 채움
  // (안 그러면 빈 칸으로 '완료'를 눌러 메모가 지워짐). 이미 고치던 중이면 건드리지 않음
  const lastMemo = useRef(memo);
  useEffect(() => {
    setMemoText((t) => (t === lastMemo.current ? memo : t));
    lastMemo.current = memo;
  }, [memo]);
  const [wishes, setWishes] = useState([]);
  const [busy, setBusy] = useState(false);
  // 위시 붙이기용: 창을 열 때 위시 목록 (아직 안 한 것 먼저)
  useEffect(() => {
    supabase.from('wishes').select('id, content, done').order('created_at', { ascending: false })
      .then(({ data }) => setWishes((data || []).sort((a, b) => a.done - b.done)));
  }, []);
  const wishOf = (id) => wishes.find((w) => w.id === id);
  const short = (t, n = 24) => (t.length > n ? `${t.slice(0, n)}…` : t);
  // 할 일 글자로 관련 장소·위시 추천 (이미 붙인 것은 빼고, 합쳐서 5개). 여러 개 붙일 수 있음
  const q = title.trim().toLowerCase();
  // 이날 우리 일정에 이미 붙은 위시·장소 (같은 날 두 번 못 붙이게 후보에서 빼고, 추가할 때도 막음)
  const usedPlaces = new Set(), usedWishes = new Set();
  plans.filter((p) => !p.for_user && !p.is_date).forEach((p) => {
    const l = planLinks(p);
    l.placeIds.forEach((id) => usedPlaces.add(id));
    l.wishIds.forEach((id) => usedWishes.add(id));
  });
  const suggestions = q.length < 1 ? [] : [
    ...places.filter((p) => !placeIds.includes(p.id) && !usedPlaces.has(p.id) && `${p.name} ${p.address || ''}`.toLowerCase().includes(q)).slice(0, 3)
      .map((p) => ({ kind: 'place', id: p.id, label: `📍 ${p.name}`, sub: p.region_sigungu || '' })),
    ...wishes.filter((w) => !wishIds.includes(w.id) && !usedWishes.has(w.id) && w.content.toLowerCase().includes(q)).slice(0, 3)
      .map((w) => ({ kind: 'wish', id: w.id, label: `${w.done ? '✓' : '✍️'} ${short(wishLine(w.content), 30)}` })),
  ].slice(0, 5);
  const nick = (m) => (m.user_id === userId ? '나' : m.nickname || '상대');
  const placeOf = (id) => places.find((p) => p.id === id);
  const sortedPlaces = useMemo(() => [...places].sort((a, b) => a.name.localeCompare(b.name)), [places]);
  const bothOff = members.length === 2 && members.every((m) => isOffKind(shiftsOf[m.user_id]));
  // 교대 근무하는 사람 (모르면 내가 아닌 사람으로 봄)
  const isShifter = (m) => (shiftWorkerIds.length ? shiftWorkerIds.includes(m.user_id) : m.user_id !== userId);
  const shifters = members.filter(isShifter);
  const weekdayers = members.filter((m) => !isShifter(m));
  const diary = day <= todayYmd();
  const todoWord = day < todayYmd() ? '한 일' : '할 일'; // 입력칸 글자: 지난 날은 '한 일', 오늘·앞으로는 '할 일' // 지난 날·오늘이면 일기처럼 쓰게 예시 문구만 다르게
  const memoWriter = members.find((m) => m.user_id === memoBy);
  const memoDate = memoAt ? `${new Date(memoAt).getMonth() + 1}/${new Date(memoAt).getDate()}` : '';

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
    // 제목을 비우면 붙인 위시 이름들로 (장소는 날짜 창 상세에서만 보이게 제목에 안 넣음). 장소만 붙었으면 첫 장소 이름
    const names = wishIds.map((id) => wishOf(id)?.content).filter(Boolean).map(wishLine); // 일정 제목엔 #태그 빼고
    const t = title.trim() || names.join(' · ') || placeOf(placeIds[0])?.name;
    if (!t || busy) return;
    if (placeIds.some((id) => usedPlaces.has(id)) || wishIds.some((id) => usedWishes.has(id))) {
      toast('이미 이날 일정에 붙어 있는 위시·장소예요'); return;
    }
    setBusy(true);
    // 첫 번째 것은 예전 한 개짜리 칸에도 (DB 블록 실행 전이어도 하나씩은 붙게). 여러 개일 때만 새 칸까지 씀
    const row = { couple_id: coupleId, day, title: t.slice(0, 60), place_id: placeIds[0] || null, wish_id: wishIds[0] || null, created_by: userId };
    if (placeIds.length > 1 || wishIds.length > 1) Object.assign(row, { place_ids: placeIds, wish_ids: wishIds });
    const { error } = await supabase.from('plans').insert(row);
    setBusy(false);
    if (error) {
      toast(/place_ids|wish_ids/.test(error.message) ? "여러 개 붙이기 DB 설정이 아직 안 됐어요. schema.sql 맨 아래 '우리 일정 여러 개 붙이기' 블록을 실행해 주세요"
        : /plans/.test(error.message) ? SETUP_MSG : error.message);
      return;
    }
    setTitle(''); setPlaceIds([]); setWishIds([]);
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
  const [mode, setMode] = useState('read'); // 먼저 읽기, '수정'을 눌러야 고치기
  const together = plans.filter((p) => !p.for_user && !p.is_date);
  const personal = plans.filter((p) => p.for_user);
  // 데이트 날: 캘린더에서 표시한 날(is_date)만 (홈 '다음 데이트'는 이걸 보고 정해짐)
  const datePlan = plans.find((p) => p.is_date);
  const isDateDay = !!datePlan;

  // 홈 '다음 데이트'를 캘린더 데이트 날과 맞추기
  async function syncNextDate() {
    // 하트를 바꾼 뒤 데이트 날 중 오늘 이후 가장 가까운 날로 다시 계산 (couples.next_date가 바뀌면 홈이 실시간으로 다시 읽음)
    const today = todayYmd();
    const { data } = await supabase.from('plans').select('day').eq('is_date', true).gte('day', today).order('day').limit(1);
    const next = data?.[0]?.day || null;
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
    await syncNextDate();
    setBusy(false);
    onChanged();
    toast(on ? '데이트 날로 표시했어요 💕' : '데이트 날 표시를 뺐어요');
  }

  // 같이 할 일 한 줄: 붙은 게 하나거나 제목이 붙인 것 이름 그대로면 제목을 눌러 그 상세로(앞에 ✍️/📍 하나)
  // 그 밖에 붙은 위시·장소는 제목 아래 칩마다 눌러서 각 상세로 (제목과 같은 칩은 다시 안 띄움)
  // hidePlaces: 읽기 화면에서 그날 다녀온 곳 id들 → 그 장소는 일정 줄에서 빼고 '다녀온 곳'에만 (별점과 함께)
  const planRow = (p, editable, hidePlaces = null) => {
    const { placeIds: pIds, wishIds: wIds } = planLinks(p);
    const ps = pIds.filter((id) => !hidePlaces?.has(id)).map(placeOf).filter(Boolean);
    const ws = wIds.map(wishOf).filter(Boolean);
    const openWish = (w) => onOpenWish && onOpenWish(w.id);
    // 제목이 붙인 위시·장소 이름 그대로면 그게 '주인공': 제목을 눌러 그 상세로, 나머지만 아래 칩으로
    // (위시+장소를 같이 제안하면 제목 = 위시 글이라, 제목과 같은 칩이 한 번 더 뜨던 것 막기)
    const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const tt = norm(p.title);
    const mainWish = ws.find((w) => norm(wishLine(w.content)) === tt) || null;
    const mainPlace = mainWish ? null : ps.find((pl) => norm(pl.name) === tt) || null;
    const main = mainWish
      ? { icon: '✍️', open: () => openWish(mainWish) }
      : mainPlace
        ? { icon: '📍', open: () => onOpenPlace(mainPlace) }
        : ps.length + ws.length === 1
          ? (ws[0] ? { icon: '✍️', open: () => openWish(ws[0]) } : { icon: '📍', open: () => onOpenPlace(ps[0]) })
          : null;
    const restW = main && ps.length + ws.length === 1 ? [] : ws.filter((w) => w !== mainWish);
    const restP = main && ps.length + ws.length === 1 ? [] : ps.filter((pl) => pl !== mainPlace);
    return (
      <div key={p.id} className={`cal-plan-item ours ${p.pending ? 'pending' : ''}`}>
        <div className="t">
          {p.pending && <span className="cal-plan-pending">💌 {p.created_by === userId ? '내 제안 · 기다리는 중' : '제안 · 달력 아래에서 답해 주세요'}</span>}
          {main
            ? <button className="cal-plan-link" onClick={main.open}><span className="cal-plan-icons">{main.icon}</span>{p.title} ›</button>
            : <span>{p.title}</span>}
          {restW.length + restP.length > 0 && (
            <div className="cal-plan-links">
              {restW.map((w) => <button key={w.id} className="cal-plan-chip" onClick={() => openWish(w)}>✍️ {short(wishLine(w.content), 14)} ›</button>)}
              {restP.map((pl) => <button key={pl.id} className="cal-plan-chip" onClick={() => onOpenPlace(pl)}>📍 {short(pl.name, 14)} ›</button>)}
            </div>
          )}
        </div>
        {editable && <button className="note-reply-x" aria-label="지우기" onClick={() => removePlan(p)}>✕</button>}
      </div>
    );
  };
  // 개인 일정: 사람마다 한 틀에 모아서 (이름 한 번 + 그 사람 일정들)
  const personalGroups = (editable) => {
    const uids = [...new Set(personal.map((p) => p.for_user))];
    return uids.map((uid) => {
      const m = members.find((x) => x.user_id === uid);
      return (
        <div key={uid} className={`cal-plan-item personal ${personCls(members, uid)}`}>
          <b className="who">{m ? nick(m) : '?'}</b>
          <div className="cal-person-items">
            {personal.filter((p) => p.for_user === uid).map((p) => (
              <div key={p.id} className="cal-person-item">
                <span className="t">{p.title}</span>
                {editable && <button className="note-reply-x" aria-label="지우기" onClick={() => removePlan(p)}>✕</button>}
              </div>
            ))}
          </div>
        </div>
      );
    });
  };

  // 제목 옆 하트: 누르면 데이트 날 켜고 끄기 (읽기·수정 둘 다)
  const head = (
    <span className="cal-sheet-title">
      {md(day)}{hol && <span className="cal-hol-title"> · {hol}</span>}
      {specials.map((x) => <span key={x.label} className="cal-special-title"> · {specialText(x, true)}</span>)}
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
    // 예전에 하트 제목으로 적어 둔 한 줄 (기본 제목 '데이트'면 안 보여 줌). 이제는 메모 칸에 씀
    const dateNote = datePlan && datePlan.title && datePlan.title.trim() !== '데이트' ? datePlan.title : '';
    // 우리 일정 중 그날 다 다녀온 건 '다녀온 곳'(별점·한줄평)에만 보여 줌 (수정 화면에선 그대로 보여서 지울 수 있음)
    const visitedIds = new Set(dayVisits.map(({ place }) => place.id));
    const done = (p) => {
      const { placeIds: ids, wishIds: ws } = planLinks(p);
      if (ws.length) return false; // 위시도 붙은 일정은 남김
      if (ids.length) return ids.every((id) => visitedIds.has(id));
      return dayVisits.some(({ place }) => planCoversPlace(p, place)); // 장소 없이 이름만 적은 일정
    };
    const togetherLeft = together.filter((p) => p.pending || !done(p));
    const empty = togetherLeft.length === 0 && personal.length === 0 && dayVisits.length === 0 && doneWishes.length === 0 && !memo && !dateNote;
    return (
      // 수정 버튼은 창 아래칸(footer)에 고정 (위시 상세와 같이)
      <Sheet side title={head} onClose={onClose}
        footer={<button className="btn dark block" onClick={() => setMode('edit')}>✏️ 수정</button>}>
        {notes}
        {dateNote && <div className="cal-date-note">💕 {dateNote}</div>}
        {shiftSummary.length > 0 && <div className="cal-read-shifts">{shiftSummary}</div>}
        {togetherLeft.length > 0 && (
          <div className="field">
            <label>우리 일정</label>
            {togetherLeft.map((p) => planRow(p, false, visitedIds))}
          </div>
        )}
        {dayVisits.length > 0 && (
          <div className="field">
            <label>다녀온 곳</label>
            {dayVisits.map(({ visit, place }) => (
              <button key={visit.id} className="cal-plan-item visit" onClick={() => onOpenPlace(place)}>
                <ThemeIcon theme={place.theme} size={15} />
                <span className="cal-visit-body">
                  <span className="cal-visit-name">{place.name}</span>
                  {(Number(visit.rating) > 0 || visit.review) && (
                    <span className="cal-visit-sub">
                      {Number(visit.rating) > 0 && <><Stars value={visit.rating} size={11} /> {Number(visit.rating).toFixed(1)}</>}
                      {visit.review && <span className="cal-visit-review">{visit.review}</span>}
                    </span>
                  )}
                </span>
                <span className="cal-visit-go">›</span>
              </button>
            ))}
          </div>
        )}
        {doneWishes.length > 0 && (
          <div className="field">
            <label>해본 위시</label>
            {doneWishes.map((w) => (
              <button key={w.id} className="cal-plan-item done-wish" onClick={() => onOpenWish && onOpenWish(w.id)}>
                <span className="cal-done-wish-check" aria-hidden>{w.kind === 'watch' ? '🎬' : '✓'}</span>
                <span className="cal-visit-body">
                  <span className="cal-visit-name">{wishLine(w.content)}</span>
                  {w.done_until && w.done_until > w.done_on && (
                    <span className="cal-visit-sub">{+w.done_on.slice(5, 7)}/{+w.done_on.slice(8)} ~ {+w.done_until.slice(5, 7)}/{+w.done_until.slice(8)}</span>
                  )}
                </span>
                <span className="cal-visit-go">›</span>
              </button>
            ))}
          </div>
        )}
        {personal.length > 0 && (
          <div className="field">
            <label>개인 일정</label>
            {personalGroups(false)}
          </div>
        )}
        {/* 그날 있었던 일을 다 본 다음 마무리로 읽게 맨 아래 */}
        {memo && (
          <div className="field">
            <label>📝 메모</label>
            <div className="cal-memo">
              {memo}
              {(memoWriter || memoDate) && (
                <span className="cal-memo-by">{[memoWriter && nick(memoWriter), memoDate].filter(Boolean).join(' · ')}</span>
              )}
            </div>
          </div>
        )}
        {empty &&<p className="hint cal-read-empty">아직 이날 일정이 없어요</p>}
      </Sheet>
    );
  }

  // 그날 메모 저장: 적으면 넣거나 고치고, 비우면 지움
  async function saveMemo() {
    const t = memoText.trim().slice(0, MEMO_MAX);
    if (busy) return false;
    if (t === memo) return true;
    setBusy(true);
    const { error } = t
      ? await supabase.from('day_memos').upsert({ couple_id: coupleId, day, memo: t, updated_by: userId, updated_at: new Date().toISOString() })
      : await supabase.from('day_memos').delete().eq('couple_id', coupleId).eq('day', day);
    setBusy(false);
    if (error) { toast(/day_memos/.test(error.message) ? MEMO_SETUP : error.message); return false; }
    onChanged();
    toast(t ? '메모를 남겼어요 📝' : '메모를 지웠어요');
    return true;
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
            if (base) {
              // 원래 쉬는 날이면 대근 모닝·야간, 원래 근무날이면 휴가. 끄면 원래대로
              const toggles = base === 'off' ? ['sub_morning', 'sub_night'] : ['vacation'];
              return (
                <div key={m.user_id} className="cal-shift-pick">
                  <b className="who">{nick(m)}</b>
                  {/* '원래' 글자는 작은 폰에서 '나 휴가'가 다음 줄로 밀려서 뺌 (알약만, 읽기용 이름은 남김) */}
                  <span className="cal-base" aria-label="원래 근무"><ShiftPill kind={base} small /></span>
                  {toggles.map((k) => (
                    <button key={k} disabled={busy} className={`cal-sub-toggle ${k === 'vacation' ? 'vac' : ''} ${cur === k ? 'on' : ''}`} aria-pressed={cur === k}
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
                {/* 모닝·야간·비는 근무표(고정 패턴)에서 오니 여기선 휴가·대근만. 끄면 원래 근무로 (모르면 비움) */}
                {FREE_PICK.map((k) => (
                  <button key={k} disabled={busy} className={cur === k ? 'on' : ''}
                    onClick={() => setShift(m, cur === k ? (base || null) : k)}>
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
          <p className="hint">{shifters.some((m) => baseOf[m.user_id]) ? '대근·휴가를 끄면 원래 근무로 돌아가요' : '한 번 더 누르면 원래대로 돌아가요'}</p>
        )}
      </div>

      <div className="field">
        <label>우리 일정</label>
        {together.map((p) => planRow(p, true))}
        {/* 한 줄: 할 일 + 📍 장소 · ✍️ 위시 (아이콘을 누르면 폰 기본 고르기 창) + 추가 */}
        {/* 입력칸 안에 붙인 장소·위시 칩 + 글자 (칩의 ✕로 빼기, 글자가 비었을 때 지우기 키로도 빠짐) */}
        <div className="todo-add">
          <div className="input todo-input">
            {placeIds.map((id) => <span key={id} className="place-chip">📍 {short(placeOf(id)?.name || '', 10)}<button className="chip-x" aria-label="장소 빼기" onClick={() => setPlaceIds(placeIds.filter((x) => x !== id))}>✕</button></span>)}
            {wishIds.map((id) => <span key={id} className="place-chip wish-link">✍️ {short(wishLine(wishOf(id)?.content), 10)}<button className="chip-x" aria-label="위시 빼기" onClick={() => setWishIds(wishIds.filter((x) => x !== id))}>✕</button></span>)}
            <input maxLength={60} placeholder={placeIds.length || wishIds.length ? `${todoWord} (비우면 붙인 이름으로) · 더 붙이려면 이름 입력` : `${todoWord} 적기`} value={title}
              onChange={(e) => setTitle(e.target.value)} enterKeyHint="done"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); addPlan(); }
                if (e.key === 'Backspace' && !title) { if (wishIds.length) setWishIds(wishIds.slice(0, -1)); else if (placeIds.length) setPlaceIds(placeIds.slice(0, -1)); }
              }} />
          </div>
          <button className="btn primary sm todo-add-btn" disabled={busy || (!title.trim() && !placeIds.length && !wishIds.length)} onClick={addPlan}>추가</button>
        </div>
        {/* 할 일을 적으면 관련된 장소·위시가 아래 떠서 눌러 붙이기 */}
        {suggestions.length > 0 && (
          <div className="todo-search">
            {suggestions.map((r) => (
              <button key={r.kind + r.id} className="todo-search-item" onClick={() => {
                // 찾으려고 친 글자는 칩으로 바뀌니까 지움
                if (r.kind === 'place') setPlaceIds([...placeIds, r.id]); else setWishIds([...wishIds, r.id]);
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
        {personalGroups(true)}
        {/* 우리 일정 줄과 같은 모양: 누구 토글·입력칸·추가 버튼 높이를 맞춤 */}
        <div className="todo-add">
          <div className="seg cal-who">
            {members.map((m) => (
              <button key={m.user_id} className={`${personCls(members, m.user_id)} ${myWho === m.user_id ? 'on' : ''}`} onClick={() => setMyWho(m.user_id)}>{nick(m)}</button>
            ))}
          </div>
          <input className="input" maxLength={60} placeholder="예: 회식, 병원, 약속" value={myTitle}
            onChange={(e) => setMyTitle(e.target.value)} enterKeyHint="done"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); addPersonal(); } }} />
          <button className="btn primary sm todo-add-btn" disabled={busy || !myTitle.trim()} onClick={addPersonal}>추가</button>
        </div>
      </div>
      {/* 아무 날에나 둘이 같이 쓰는 한 칸 (추억 타임라인에도 보임). 일정까지 다 적은 뒤 마무리로 쓰게 맨 아래 */}
      <div className="field">
        <label>📝 메모 <span style={{ fontWeight: 400 }}>· {memoText.length}/{MEMO_MAX}</span></label>
        <AutoTextarea minRows={diary ? 3 : 2} maxLength={MEMO_MAX} value={memoText}
          placeholder={diary ? '이날 어땠어요? 둘이 같이 써요' : '예: 7시 예약, 우산 챙기기'}
          onChange={(e) => setMemoText(e.target.value)} disabled={busy} />
        {memoText.trim() !== memo && (
          <button className="btn sm dark block" style={{ marginTop: 8 }} disabled={busy} onClick={saveMemo}>
            {memoText.trim() ? '메모 저장' : '메모 지우기'}
          </button>
        )}
      </div>

      {/* 연회색이면 창 바탕에 묻혀서 진하게 (위 '추가' 버튼의 포인트색과는 구분) */}
      {/* 메모를 적어 두고 저장을 안 눌렀어도 완료로 같이 저장 */}
      <button className="btn dark block" disabled={busy} onClick={async () => {
        if (memoText.trim() !== memo && !(await saveMemo())) return;
        setMode('read');
      }}>완료</button>
    </Sheet>
  );
}

// 근무 채우기 (설정 화면에서 열림): 3일씩 모닝 → 비 → 야간 → 비, 모닝 첫날만 고르면 됨
// 근무표는 교대 근무하는 한 사람 것만 있음 → 고르지 않고 이미 근무표가 있는 사람, 없으면 상대로 채움
// 고른 모닝 첫날이 든 달 1일부터 1년 뒤 그 달 말까지. 손으로 고친 날(대근·휴가)은 그대로, 원래 근무 칸은 새로 덮어씀
// 채우기 전에 고른 달 1일부터 뒤쪽 원래 근무를 지우고 채움 → 모닝 첫날을 잘못 골랐다가 다시 채워도 바로잡힘
const handEdited = (k) => k === 'vacation' || String(k).startsWith('sub_');
export function FillSheet({ coupleId, userId, members, onClose, onDone, toast }) {
  const [whoId, setWhoId] = useState(members.find((m) => m.user_id !== userId)?.user_id || userId);
  useEffect(() => {
    supabase.from('shifts').select('user_id').in('kind', ['morning', 'night']).limit(1)
      .then(({ data }) => { if (data?.[0]) setWhoId(data[0].user_id); });
  }, []);
  const partner = members.find((m) => m.user_id === whoId); // 채울 사람
  const [anchor, setAnchor] = useState(todayYmd());
  const [busy, setBusy] = useState(false);
  const nickOf = (m) => (m.user_id === userId ? '나' : m.nickname || '상대');
  const name = partner ? nickOf(partner) : '상대';
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(anchor);
  // 모닝 첫날이 든 달 1일부터 (그날 앞쪽 날도 같은 주기로 거꾸로 채움) 12달 뒤 그 달 말까지
  const from = ok ? `${anchor.slice(0, 7)}-01` : null;
  const end = ok ? shiftMonth(+anchor.slice(0, 4), +anchor.slice(5, 7), 13) : null;
  const to = end ? addDays(`${end.year}-${String(end.month).padStart(2, '0')}-01`, -1) : null;
  const days = ok ? daysBetween(from, to) + 1 : 0;
  const label = (ymd) => `${+ymd.slice(2, 4)}.${+ymd.slice(5, 7)}.${+ymd.slice(8, 10)}`;

  async function save() {
    if (!partner || !ok || busy) return;
    if (!confirm(`${name}의 근무를 ${label(from)}부터 ${label(to)}까지 채울까요?\n대근·휴가로 고친 날은 그대로 둬요.`)) return;
    setBusy(true);
    const { data: had, error: e1 } = await supabase.from('shifts').select('day, kind').eq('user_id', partner.user_id).gte('day', from).lte('day', to);
    if (e1) { setBusy(false); toast(/shifts/.test(e1.message) ? SETUP_MSG : e1.message); return; }
    const keep = new Set((had || []).filter((r) => handEdited(r.kind)).map((r) => r.day));
    // 다시 채울 때 예전에 더 멀리까지 채워 둔 원래 근무가 남지 않게, 고른 달 1일부터 뒤쪽 원래 근무는 먼저 지움 (대근·휴가는 남김)
    const { error: e2 } = await supabase.from('shifts').delete()
      .eq('user_id', partner.user_id).gte('day', from).not('kind', 'in', '(vacation,sub_morning,sub_night)');
    if (e2) { setBusy(false); toast(/shifts/.test(e2.message) ? SETUP_MSG : e2.message); return; }
    const now = new Date().toISOString();
    const rows = fillPattern('cycle', from, days, anchor)
      .filter((r) => !keep.has(r.day))
      .map((r) => ({ couple_id: coupleId, user_id: partner.user_id, day: r.day, kind: r.kind, updated_at: now }));
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await supabase.from('shifts').upsert(rows.slice(i, i + 200));
      if (error) { setBusy(false); toast(/shifts/.test(error.message) ? SETUP_MSG : error.message); return; }
    }
    setBusy(false);
    onDone(`${name} 근무 ${rows.length}일을 채웠어요 🗓️`);
  }

  return (
    <Sheet title={`${name} 근무 채우기`} onClose={onClose}>
      {!partner ? (
        <p className="hint">아직 상대가 연결되지 않았어요</p>
      ) : (
        <>
          <div className="field">
            <label>모닝 첫날</label>
            <input className="input" type="date" value={anchor} onChange={(e) => setAnchor(e.target.value)} />
            <p className="hint">· 3일씩 모닝 → 비 → 야간 → 비로 채워요. </p>
            {ok && <p className="hint">· 대근·휴가로 고친 날은 그대로 둬요</p>}
          </div>
          <button className="btn primary block" disabled={busy || !ok} onClick={save}>
            {busy ? <span className="spinner" /> : '채우기'}
          </button>        </>
      )}
    </Sheet>
  );
}

// 티켓은 캘린더에 안 보여 줌 (위시 탭 '🎫 티켓'에서만)
// 제안: "나 이날 이거 하고 싶어!" → 상대가 좋아(우리 일정으로) / 다음에(→ 위시에 넣기 | 거절하기). 보낸 사람은 취소만
// plans.pending = true 인 우리 일정이 제안. created_by = 제안한 사람
const PROPOSE_SETUP = "제안 DB 설정이 아직 안 됐어요. schema.sql 맨 아래 '제안' 블록을 실행해 주세요";

// 하고 싶은 것 칸에 치면: 저장한 장소·아직 안 한 위시를 찾아 아래에 띄움 (고르면 그걸로 제안, 안 고르면 친 글 그대로)
// 하루 또는 기간(여행 등): 기간이면 날짜마다 제안 줄을 하나씩, 보낸 시각을 똑같이 넣어 한 제안으로 묶이게 (groupProposals)
// wish: 위시 상세 '💌 제안하기'에서 열면 그 위시를 미리 골라 둠
const PROPOSE_MAX_DAYS = 14;
export function ProposeSheet({ coupleId, userId, places = [], wish = null, toast, onClose, onSent }) {
  const today = todayYmd();
  const [day, setDay] = useState(addDays(today, 1));
  const [mode, setMode] = useState('one'); // one: 하루 | range: 기간
  const [until, setUntil] = useState('');
  const [title, setTitle] = useState('');
  const [pick, setPick] = useState(wish ? { kind: 'wish', id: wish.id } : null); // { kind: 'wish' | 'place', id }
  const [wishes, setWishes] = useState(wish ? [wish] : []);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // 볼 것(영화·드라마, kind 'watch')은 제안 후보에서 뺌. kind 칸이 아직 없는 DB도 되게 * 로 읽음
    supabase.from('wishes').select('*').eq('done', false).order('created_at', { ascending: false })
      .then(({ data }) => setWishes((data || []).filter((w) => w.kind !== 'watch').concat(wish && !(data || []).some((w) => w.id === wish.id) ? [wish] : [])));
  }, [wish]);
  const days = mode === 'range' ? rangeDays(day, until, PROPOSE_MAX_DAYS) : [day];
  // 지난 날엔 제안 못 보냄 (iOS 날짜 고르기는 min을 무시해서 여기서 막음). 오늘은 됨
  const pastDay = !!day && day < today;
  const rangeOk = !pastDay && (mode === 'one' || (until && until > day && daysBetween(day, until) < PROPOSE_MAX_DAYS));
  const wishText = (w) => stripTags(w.content).replace(/\s+/g, ' ').trim();
  // 둘 중 하나만: 장소·위시를 고르면 그게 입력칸 자리를 대신함 / 칸에 적으면 새로 제안
  const pickedWish = pick?.kind === 'wish' ? wishes.find((w) => w.id === pick.id) : null;
  const pickedPlace = pick?.kind === 'place' ? places.find((p) => p.id === pick.id) : null;
  const picked = pickedWish || pickedPlace;
  // 위시에 후보 장소가 붙어 있으면 '어디서?'로 하나 골라 같이 제안 (안 골라도 됨)
  const wishPlaces = (pickedWish?.place_ids || []).map((id) => places.find((p) => p.id === id)).filter(Boolean);
  const [at, setAt] = useState(null);
  useEffect(() => { setAt(null); }, [pick?.id]); // 장소는 늘 안 고른 채로 시작 (고를 때만 같이 제안)
  const pickedText = pickedWish ? wishText(pickedWish) : pickedPlace?.name;
  const q = title.trim().toLowerCase();
  const suggestions = !q ? [] : [
    ...places.filter((p) => `${p.name} ${p.address || ''}`.toLowerCase().includes(q)).slice(0, 3)
      .map((p) => ({ kind: 'place', id: p.id, theme: p.theme, label: p.name, sub: p.region_sigungu || '' })),
    ...wishes.filter((w) => wishText(w).toLowerCase().includes(q)).slice(0, 3)
      .map((w) => ({ kind: 'wish', id: w.id, label: wishText(w) })),
  ].slice(0, 5);

  async function send() {
    const t = picked ? pickedText : title.trim();
    if (!t || !day || !rangeOk || busy) return;
    setBusy(true);
    const sentAt = new Date().toISOString(); // 기간이면 줄마다 같은 시각 → 한 제안으로 묶임
    const { error } = await supabase.from('plans').insert(days.map((d) => ({
      couple_id: coupleId, day: d, title: t.slice(0, 60), pending: true, created_by: userId, created_at: sentAt,
      wish_id: pickedWish?.id || null, place_id: pickedPlace?.id || (pickedWish && at) || null,
    })));
    setBusy(false);
    if (error) { toast(/pending/.test(error.message) ? PROPOSE_SETUP : error.message); return; }
    toast('제안을 보냈어요 💌');
    onSent();
  }

  return (
    <Sheet side title="💌 이날 이거 하고 싶어!" onClose={onClose}>
      <div className="field">
        <div className="propose-label">
          <span>날짜</span>
          <span className="seg propose-seg">
            <button type="button" className={mode === 'one' ? 'on' : ''} onClick={() => setMode('one')}>하루</button>
            <button type="button" className={mode === 'range' ? 'on' : ''} onClick={() => setMode('range')}>기간</button>
          </span>
        </div>
        {mode === 'one' ? (
          <input className="input" type="date" value={day} min={today} onChange={(e) => setDay(e.target.value)} />
        ) : (
          <div className="propose-range">
            <input className="input" type="date" value={day} min={today} aria-label="시작 날"
              onChange={(e) => { setDay(e.target.value); if (until && until <= e.target.value) setUntil(''); }} />
            <span>~</span>
            <input className="input" type="date" value={until} min={day ? addDays(day, 1) : today} aria-label="끝 날"
              onChange={(e) => setUntil(e.target.value)} />
          </div>
        )}
        {pastDay && <div className="hint propose-warn">지난 날엔 제안할 수 없어요. 오늘이나 그 뒤로 골라 주세요</div>}
        {mode === 'range' && until && !pastDay && !rangeOk && <div className="hint">기간은 {PROPOSE_MAX_DAYS}일까지 제안할 수 있어요</div>}
      </div>
      <div className="field">
        <label>하고 싶은 것</label>
        {picked ? (
          <div className="input propose-picked">
            <span className="propose-picked-text">
              {pickedPlace ? <ThemeIcon theme={pickedPlace.theme} size={15} /> : '✍️'} {pickedText}
            </span>
            <button className="chip-x" aria-label="고른 것 풀기" onClick={() => setPick(null)}>✕</button>
          </div>
        ) : null}
        {picked && wishPlaces.length > 0 ? (
          <div className="propose-at">
            <div className="hint">어디서? <span>(안 골라도 돼요)</span></div>
            <div className="propose-at-chips">
              {wishPlaces.map((pl) => (
                <button key={pl.id} className={`chip ${at === pl.id ? 'on' : ''}`} onClick={() => setAt(at === pl.id ? null : pl.id)}>
                  <ThemeIcon theme={pl.theme} size={13} /> {pl.name}
                </button>
              ))}
            </div>
          </div>
        ) : !picked ? (
          <>
            <input className="input" maxLength={60} placeholder="예: 한강에서 피크닉" value={title}
              onChange={(e) => setTitle(e.target.value)} />
            {!q && <div className="hint propose-hint">저장한 장소·위시는 이름을 치면 찾아져요</div>}
            {!q && wishes.length > 0 && (
              <div className="propose-quick">
                <div className="hint">위시에서 고르기</div>
                <div className="propose-at-chips">
                  {wishes.slice(0, 4).map((w) => (
                    <button key={w.id} type="button" className="chip" onClick={() => setPick({ kind: 'wish', id: w.id })}>
                      ✍️ {wishText(w).length > 12 ? `${wishText(w).slice(0, 12)}…` : wishText(w)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {suggestions.length > 0 && (
              <div className="todo-search">
                {suggestions.map((r) => (
                  <button key={r.kind + r.id} className="todo-search-item" onClick={() => { setPick({ kind: r.kind, id: r.id }); setTitle(''); }}>
                    <span>{r.kind === 'place' ? <ThemeIcon theme={r.theme} size={14} /> : '✍️'} {r.label}</span>
                    {r.sub && <span className="sub">{r.sub}</span>}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : null}
      </div>
      <button className="btn primary block" disabled={busy || !day || !rangeOk || (!picked && !title.trim())} onClick={send}>
        {busy ? <span className="spinner" /> : '제안 보내기 💌'}
      </button>
    </Sheet>
  );
}

// 달력 아래 한 줄: 받은 제안(좋아·다음에) > 보낸 제안(기다리는 중·취소) > 제안하기 버튼
function ProposeBar({ coupleId, userId, members, places, refreshKey, toast, onChanged }) {
  const [list, setList] = useState([]);
  const [composing, setComposing] = useState(false);
  const [busy, setBusy] = useState(false);
  const today = todayYmd();
  const nick = (id) => members.find((m) => m.user_id === id)?.nickname || '상대';

  // 기간 제안이 이미 시작됐어도 같이 묶이게 한 달 앞부터 읽고, 끝 날이 지난 제안만 뺌
  useEffect(() => {
    supabase.from('plans').select('*').eq('pending', true).gte('day', addDays(today, -31)).order('day')
      .then(({ data, error }) => setList(error ? [] : groupProposals(data || []).filter((g) => g.to >= today)));
  }, [refreshKey, today]);

  const incoming = list.filter((g) => g.created_by !== userId);
  const outgoing = list.filter((g) => g.created_by === userId);
  const one = (d) => `${+d.slice(5, 7)}.${+d.slice(8)}(${WEEK[weekday(d)]})`;
  // 제안 하나(묶음)의 날짜: 하루면 12.5(토), 기간이면 12.5~7 (달이 바뀌면 12.30~1.2)
  const short = (g) => g.from === g.to ? one(g.from)
    : `${+g.from.slice(5, 7)}.${+g.from.slice(8)}~${g.to.slice(5, 7) === g.from.slice(5, 7) ? '' : `${+g.to.slice(5, 7)}.`}${+g.to.slice(8)}`;

  async function run(fn, msg) {
    if (busy) return;
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) { toast(error.message); return; }
    toast(msg);
    onChanged();
  }
  const accept = (g) => run(() => supabase.from('plans').update({ pending: false }).in('id', g.ids), `${short(g)} 우리 일정에 넣었어요 💕`);
  // 다음에: 위시로 옮기고 제안은 지움 (이미 위시가 붙은 제안이면 위시는 그대로)
  const later = (g) => run(async () => {
    const p = g.first;
    const links = planLinks(p);
    if (!links.wishIds.length) {
      // 장소로 제안한 거면 위시에도 그 장소를 붙여 둠
      const row = { couple_id: coupleId, content: p.title, created_by: p.created_by };
      if (links.placeIds.length) row.place_ids = links.placeIds;
      const { error } = await supabase.from('wishes').insert(row);
      if (error) return { error };
    }
    return supabase.from('plans').delete().in('id', g.ids);
  }, '위시에 넣어 뒀어요 ✍️');
  const cancel = (g) => run(() => supabase.from('plans').delete().in('id', g.ids), '제안을 취소했어요');
  // 거절하기: 위시에도 안 넣고 제안만 지움 (붙어 있던 위시는 그대로)
  const reject = (g) => run(() => supabase.from('plans').delete().in('id', g.ids), '제안을 거절했어요');
  const [asking, setAsking] = useState(null); // '다음에'를 누른 제안 → 위시에 넣기 / 거절하기 묻는 창

  const p = incoming[0] || outgoing[0];
  // 위시로 제안하면서 장소도 골랐으면 제목 뒤에 '· 장소' (제목이 곧 장소 이름이면 생략)
  const what = (g) => {
    const pl = g.first.place_id && places.find((x) => x.id === g.first.place_id);
    return pl && pl.name !== g.title ? `${g.title} · ${pl.name}` : g.title;
  };
  return (
    <div className="cal-propose">
      {incoming[0] ? (
        <>
          <span className="cal-propose-text">💌 <b>{nick(p.created_by)}</b> {short(p)} {what(p)}{incoming.length > 1 ? ` 외 ${incoming.length - 1}` : ''}</span>
          <button className="btn primary sm" disabled={busy} onClick={() => accept(p)}>좋아</button>
          <button className="btn sm" disabled={busy} onClick={() => setAsking(p)}>다음에</button>
          {/* 받은 제안이 있어도 나도 제안할 수 있게 */}
          <button className="btn sm" onClick={() => setComposing(true)} aria-label="나도 제안하기">＋</button>
        </>
      ) : outgoing[0] ? (
        <>
          <span className="cal-propose-text">💌 {short(p)} {what(p)} <span className="cal-propose-wait">· 기다리는 중</span></span>
          <button className="btn sm" disabled={busy} onClick={() => cancel(p)}>취소</button>
          <button className="btn sm" onClick={() => setComposing(true)} aria-label="제안 더 하기">＋</button>
        </>
      ) : (
        <button className="cal-propose-new" onClick={() => setComposing(true)}>💌 이날 이거 하고 싶어! <b>제안하기 ›</b></button>
      )}
      {composing && (
        <ProposeSheet coupleId={coupleId} userId={userId} places={places} toast={toast}
          onClose={() => setComposing(false)} onSent={() => { setComposing(false); onChanged(); }} />
      )}
      {asking && (
        <Sheet compact title="다음에 할까요?" onClose={() => setAsking(null)}>
          <div className="propose-ask-text">💌 {short(asking)} {what(asking)}</div>
          <div className="propose-ask-btns">
            <button className="btn primary block" disabled={busy} onClick={() => { later(asking); setAsking(null); }}>
              위시에 넣기
            </button>
            <button className="btn block" disabled={busy} onClick={() => { reject(asking); setAsking(null); }}>거절하기</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

// 하단 ＋로 여는 날짜 고르기: 오늘·내일·다음 데이트는 한 번에, 그 밖은 날짜 칸에서 → 그날 창 열기
function PickDaySheet({ onPick, onClose }) {
  const today = todayYmd();
  const [day, setDay] = useState(today);
  // 다음 데이트: 홈과 같은 기준 (♥ 데이트 날 중 오늘 이후 가장 가까운 날). 없으면 칩을 안 보여 줌
  const [nextDay, setNextDay] = useState(null);
  useEffect(() => {
    supabase.from('plans').select('day').eq('is_date', true).gte('day', today).order('day').limit(1)
      .then(({ data }) => setNextDay(data?.[0]?.day || null));
  }, [today]);
  const nextLabel = nextDateLabel(nextDay, today);
  const quick = [['오늘', today], ['내일', addDays(today, 1)]];
  if (nextLabel) quick.push([`♥ 다음 데이트 ${nextLabel.date}`, nextDay]);
  return (
    // side: PC에선 위시 창처럼 오른쪽 칸 (메뉴를 가리지 않게, 고른 뒤 뜨는 그날 창과 같은 자리)
    <Sheet compact side title="어느 날에 추가할까요?" onClose={onClose}
      footer={<button className="btn primary block" disabled={!day} onClick={() => onPick(day)}>이날 일정 보기</button>}>
      <div className="chips" style={{ marginBottom: 10 }}>
        {quick.map(([label, d]) => (
          <button key={label} className={`chip ${day === d ? 'on' : ''}`} onClick={() => onPick(d)}>{label}</button>
        ))}
      </div>
      <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="날짜" />
    </Sheet>
  );
}

// visits: 방문 기록 (다녀온 곳을 그날 칸·창에 자동으로). focusDay: 열자마자 그 날짜 창 열기 (추억에서 눌러 왔을 때)
export default function CalendarView({ coupleId, userId, members, places, visits = [], nextDate, startedOn, toast, onOpenSettings, onOpenPlace, onOpenWish, addSignal, resetSignal, focusDay, onFocused, dayOnly, onDayClose }) {
  const today = todayYmd();
  const [ym, setYm] = useState({ year: +today.slice(0, 4), month: +today.slice(5, 7) });
  const grid = useMemo(() => monthGrid(ym.year, ym.month), [ym]);
  const first = grid[0].ymd, last = grid[grid.length - 1].ymd;
  const [shifts, setShifts] = useState([]);
  const [plans, setPlans] = useState([]);
  const [memos, setMemos] = useState({}); // 날짜 → 메모
  const [doneWishes, setDoneWishes] = useState([]); // 이 달에 걸친 해본 위시 (위시에 해본 날을 넣으면 캘린더에도)
  const [ok, setOk] = useState(true);
  const [openDay, setOpenDay] = useState(null);
  // 하단 ＋ → 날짜 고르기 → 그날 창 (거기서 일정 추가). 달력도 그 달로 옮김
  const [picking, setPicking] = useState(false);
  useAddSignal(addSignal, () => { setOpenDay(null); setPicking(true); });
  useAddSignal(resetSignal, () => { setOpenDay(null); setPicking(false); }); // 캘린더 탭을 다시 누르면 창 닫기
  const openPicked = (d) => {
    setPicking(false);
    setSlide(''); setYm({ year: +d.slice(0, 4), month: +d.slice(5, 7) });
    setOpenDay(d);
  };
  // 추억에서 날짜를 눌러 왔으면 그 달로 옮기고 그날 창 열기
  useEffect(() => {
    if (!focusDay) return;
    setSlide(''); setYm({ year: +focusDay.slice(0, 4), month: +focusDay.slice(5, 7) });
    setOpenDay(focusDay);
    onFocused?.();
  }, [focusDay, onFocused]);

  // 달을 빨리 바꾸면(추억에서 지난 날짜로 바로 올 때 등) 앞 달 응답이 늦게 와서 덮어쓰지 않게, 마지막 요청만 반영
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    // 해본 위시: 해본 날(기간이면 끝 날)이 이 달 칸에 걸리는 것 (* 로 읽어 칸이 아직 없는 DB도 되게)
    const doneQ = () => supabase.from('wishes').select('*').eq('done', true).not('done_on', 'is', null)
      .lte('done_on', last).gte('done_on', addDays(first, -60));
    const [s, p, mm, dw] = await Promise.all([
      supabase.from('shifts').select('user_id, day, kind').gte('day', first).lte('day', last),
      supabase.from('plans').select('*').gte('day', first).lte('day', last).order('created_at'),
      supabase.from('day_memos').select('day, memo, updated_by, updated_at').gte('day', first).lte('day', last),
      doneQ(),
    ]);
    if (seq !== loadSeq.current) return;
    setOk(!s.error && !p.error);
    setShifts(s.data || []);
    setPlans(p.data || []);
    setDoneWishes(dw.data || []); // done_on 칸이 아직 없으면 빈 채로
    setMemos(Object.fromEntries((mm.data || []).map((r) => [r.day, r]))); // 메모 테이블이 아직 없으면 빈 채로
  }, [first, last]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const ch = supabase.channel(`calendar-${coupleId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shifts', filter: `couple_id=eq.${coupleId}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'plans', filter: `couple_id=eq.${coupleId}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'day_memos', filter: `couple_id=eq.${coupleId}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wishes', filter: `couple_id=eq.${coupleId}` }, () => load())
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
  // 근무표는 교대 근무하는 한 사람 것만 있음 → 그 사람 근무를 둘 다(본인 포함) 캘린더에서 봄
  const shownWorkers = shiftWorkers;
  // 교대 근무하는 사람마다 근무표에서 찾은 패턴 기준일 → 날짜별 '원래 근무'
  const anchors = useMemo(() => Object.fromEntries(shiftWorkers.map((m) =>
    [m.user_id, inferCycleAnchor(shifts.filter((s) => s.user_id === m.user_id).sort((a, b) => a.day.localeCompare(b.day)))])),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [shifts, members]);
  const plansOf = (d) => plans.filter((p) => p.day === d);
  // 그날 해본 위시. 같은 날 우리 일정에 이미 붙은 위시는 일정 줄에 있으니 한 번 더 안 띄움
  const doneWishesOf = (d) => {
    const linked = new Set(plansOf(d).filter((p) => !p.for_user && !p.pending).flatMap((p) => planLinks(p).wishIds));
    return doneWishes.filter((w) => doneWishOn(w, d) && !linked.has(w.id));
  };
  // 기념일: 100일 단위·주년(시작한 날 기준), 생일(members.birthday, 양력)
  const bdList = members.map((m) => ({ name: m.nickname || (m.user_id === userId ? '나' : '상대'), ymd: m.birthday }));
  const specialsOf = (d) => specialDays(d, startedOn, bdList);
  // 응원 그림을 누르면: 앞으로 둘 다 쉬는 가장 가까운 날
  async function cheer() {
    const t = todayYmd();
    const { data } = await supabase.from('shifts').select('user_id, day, kind').gte('day', t).lte('day', addDays(t, 120));
    const d = nextBothOff(data || [], members.map((m) => m.user_id), shiftWorkers.map((m) => m.user_id), t);
    if (!d) return { text: '120일 안엔 둘 다 쉬는 날이 안 보여요 😢 근무표를 채워 볼까요?' };
    if (d === t) return { text: '오늘 둘 다 쉬어요! 뭐 할까요? 💕' };
    const n = daysBetween(t, d);
    return { text: <>다음에 둘 다 쉬는 날은 <mark className="easter-mark">{md(d)}</mark>!<br />{n === 1 ? '바로 내일이에요' : `${n}일 남았어요`} 💕</>, action: { label: '그날 보기', onClick: () => {
      setSlide(''); setYm({ year: +d.slice(0, 4), month: +d.slice(5, 7) }); setOpenDay(d);
    } } };
  }
  const placeOnly = (p) => {
    const { placeIds, wishIds } = planLinks(p);
    return !wishIds.length && placeIds.length > 0 && placeIds.some((id) => places.find((x) => x.id === id)?.name === p.title);
  };
  // 티켓은 날짜 지정(공연·예약)만, 그 시작날 하루에만 (기간 내내 깔지 않음). 유효기간 티켓은 안 보여 줌
  const bothOff = (d) => members.length === 2 && members.every((m) => isOffKind(byDay[d]?.[m.user_id]));
  const nickOf = (m) => (m.user_id === userId ? '나' : m.nickname || '상대');
  // 달 넘기기: 화살표·옆으로 밀기 둘 다. slide는 넘어온 쪽에서 미끄러져 들어오는 효과 방향
  const [slide, setSlide] = useState('');
  const go = (delta) => { setSlide(delta > 0 ? 'from-right' : 'from-left'); setYm(shiftMonth(ym.year, ym.month, delta)); };
  const touch = useRef(null);
  const swipe = {
    onTouchStart: (e) => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY }; },
    onTouchEnd: (e) => {
      const s = touch.current; touch.current = null;
      if (!s) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - s.x, dy = t.clientY - s.y;
      // 옆으로 50px 넘게, 위아래보다 확실히 옆으로 민 경우만 (날짜 누르기·세로 스크롤과 안 헷갈리게)
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
    },
  };

  const daySheet = openDay && (
        <DaySheet key={`day-${openDay}`} day={openDay} coupleId={coupleId} userId={userId} members={members}
          shiftWorkerIds={shownWorkers.map((m) => m.user_id)}
          baseOf={Object.fromEntries(Object.entries(anchors).map(([u, a]) => [u, a ? cycleKind(a, openDay) : null]))}
          shiftsOf={byDay[openDay] || {}} plans={plansOf(openDay)} places={places} specials={specialsOf(openDay)}
          dayVisits={visitsOnDay(visits, places, openDay)} doneWishes={doneWishesOf(openDay)} memo={memos[openDay]?.memo || ''}
          memoBy={memos[openDay]?.updated_by} memoAt={memos[openDay]?.updated_at}
          nextDate={nextDate} onClose={() => { setOpenDay(null); if (dayOnly) onDayClose?.(); }} onChanged={load}
          onOpenPlace={onOpenPlace} onOpenWish={onOpenWish} toast={toast} />
  );
  // 추억 타임라인에서 날짜를 누르면: 캘린더로 넘어가지 않고 그날 창만 띄움
  if (dayOnly) return daySheet || null;

  return (
    <div className="screen cal-screen">
      <div className="topbar">
        <div className="cal-head">
          <h1 className="plan-title">캘린더 <EasterArt className="title-art" src="/cheer.png" width={98} height={38} onTap={cheer} /></h1>
          <button className="cal-gear" onClick={onOpenSettings} aria-label="설정">⚙️</button>
        </div>
        <div className="cal-nav">
          <button onClick={() => go(-1)} aria-label="이전 달">‹</button>
          <b>{ym.year}.{String(ym.month).padStart(2, '0')}</b>
          <button onClick={() => go(1)} aria-label="다음 달">›</button>
          <button className="cal-today" onClick={() => { setSlide(''); setYm({ year: +today.slice(0, 4), month: +today.slice(5, 7) }); }}>오늘</button>
        </div>
        <div className="cal-week">
          {WEEK.map((w, i) => <span key={w} className={i === 0 ? 'sun' : i === 6 ? 'sat' : ''}>{w}</span>)}
        </div>
      </div>

      {!ok && <div className="error" style={{ margin: '8px 16px' }}>{SETUP_MSG}</div>}

      <div key={`${ym.year}-${ym.month}`} className={`cal-grid ${slide}`} {...swipe}>
        {grid.map(({ ymd, day, inMonth }) => {
          const wd = weekday(ymd), hol = holidayName(ymd), sp = specialsOf(ymd);
          const ps = plansOf(ymd);
          // 데이트 날은 막대 대신 날짜 옆 꽉 찬 하트, 둘 다 쉬는 날은 칸 바탕색만
          const isDate = ps.some((p) => p.is_date);
          // 날짜 옆 🌴는 평일 근무하는 사람 휴가만 (교대 근무하는 사람은 근무 자리에 '휴가' 알약)
          const vacs = members.filter((m) => !shiftWorkers.includes(m) && byDay[ymd]?.[m.user_id] === 'vacation');
          // 장소만 붙이고 제목을 안 적은 우리 일정(제목 = 장소 이름)은 칸에 안 띄움. 날짜를 누르면 보임
          const shown = ps.filter((p) => !p.for_user && !p.is_date && !placeOnly(p));
          // 답을 기다리는 제안(분홍 테두리)은 우리 일정 줄과 따로 그 위에 한 줄 (일정이 있어도 +n에 안 묻히게)
          const asks = shown.filter((p) => p.pending);
          // 다녀온 곳(방문 기록)은 칸엔 안 띄우고 날짜를 눌렀을 때 그날 창에서만
          // 해본 위시도 다녀온 곳처럼 칸엔 안 띄우고 날짜를 눌렀을 때 그날 창에서만
          const items = shown.filter((p) => !p.pending).map((p) => ({ k: 'plan', t: p.title }));
          // 개인 일정: 칸에선 사람 색 점만 (.cal-personal). 내용은 날짜를 누르면
          const personal = ps.filter((p) => p.for_user).map((p) => {
            const m = members.find((x) => x.user_id === p.for_user);
            return { k: personCls(members, p.for_user), t: `${m ? nickOf(m) : ''} ${p.title}`.trim() };
          });
          return (
            <button key={ymd} className={`cal-cell ${inMonth ? '' : 'out'} ${ymd === today ? 'today' : ''} ${bothOff(ymd) ? 'both-off' : ''}`}
              onClick={() => setOpenDay(ymd)}>
              <div className="cal-date">
                {/* 생일·기념일은 칸이 좁아 글자 대신 날짜 숫자를 분홍으로 칠함 (무슨 날인지는 날짜를 누르면 창 제목에) */}
                <span className={`${wd === 0 || hol ? 'sun' : wd === 6 ? 'sat' : ''} ${sp.length ? `cal-num-sp ${sp.some((x) => x.kind === 'birthday') ? 'birthday' : ''}` : ''}`}
                  aria-label={sp.length ? `${day}일 ${sp.map((x) => specialText(x, true)).join(', ')}` : undefined}>{day}</span>
                {/* 색만으론 무슨 날인지 몰라서 아이콘 하나만 (글자는 칸이 좁아 뺌) */}
                {sp.length > 0 && <span className="cal-date-sp" aria-hidden>{sp.some((x) => x.kind === 'birthday') ? '🎂' : '🎉'}</span>}
                {isDate && <span className="cal-date-heart" aria-label="데이트">♥</span>}
                {/* 휴가는 칸을 차지하지 않게 날짜 옆 야자수 하나만 (둘 다여도 하나, 누가 쉬는지는 날짜를 누르면 보임) */}
                {vacs.length > 0 && (
                  <span className="cal-date-vac" aria-label={`${vacs.map(nickOf).join('·')} 휴가`}>🌴</span>
                )}
                {/* 메모가 있는 날: 날짜 옆 작은 점 (내용은 날짜를 누르면) */}
                {memos[ymd] && <span className="cal-date-memo" aria-label="메모 있음" />}
                {hol && <span className="cal-hol">{hol}</span>}
              </div>
              {/* 교대 근무하는 사람은 휴가도 근무 자리에 초록 '휴가' 알약으로 */}
              {shownWorkers.map((m) => <ShiftPill key={m.user_id} kind={byDay[ymd]?.[m.user_id]} />)}
              {/* 우리 일정은 늘 한 줄 (여러 개면 줄 끝에 +n), 그 아래 개인 일정은 사람마다 점 하나 (꼭 보이게) */}
              {asks.length > 0 && ( // 칸이 좁아 💌 대신 분홍 테두리로만
                <div className="cal-bar plan pending one">
                  <span className="cal-bar-t">{asks[0].title}</span>
                  {asks.length > 1 && <span className="cal-bar-n">+{asks.length - 1}</span>}
                </div>
              )}
              {items.length > 0 && (
                <div className={`cal-bar ${items[0].k} one`}>
                  <span className="cal-bar-t">{items[0].t}</span>
                  {items.length > 1 && <span className="cal-bar-n">+{items.length - 1}</span>}
                </div>
              )}
              {personal.length > 0 && (
                <div className="cal-personal" aria-label={personal.map((it) => it.t).join(', ')}>
                  {/* 사람마다 점 하나만 (같은 사람 두 번째부터 dup → 숨김) */}
                  {personal.map((it, i) => <div key={i} className={`cal-bar personal ${it.k} ${personal.findIndex((x) => x.k === it.k) < i ? 'dup' : ''}`}>{it.t}</div>)}
                </div>
              )}
            </button>
          );
        })}
      </div>
      {/* 달력 아래 여백 (하단 탭에 마지막 줄이 가리지 않게) */}
      <div className="cal-foot">
        <ProposeBar coupleId={coupleId} userId={userId} members={members} places={places} refreshKey={plans} toast={toast} onChanged={load} />
      </div>

      {daySheet}
      {picking && <PickDaySheet onPick={openPicked} onClose={() => setPicking(false)} />}
    </div>
  );
}
