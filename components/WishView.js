'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import Sheet from './Sheet';
import { planLinks, dayRuns, addDays, daysBetween, groupProposals } from '@/lib/calendar';
import { ProposeSheet } from './CalendarView';
import InstaLinks from './InstaLinks';
import AddSheet from './AddSheet';
import useAddSignal from './useAddSignal';
import TabIcon from './TabIcon';
import ViewSwitch from './ViewSwitch';
import PlacePicker from './PlacePicker';
import { BookingSheet } from './BookingView';
import { bookingStatus, badgeText, KINDS } from '@/lib/booking';
import { todayYmd, shortYmd } from '@/lib/dday';
import { wishDoneRange, doneRangeLabel } from '@/lib/memories';
import { isWatch, guessWishKind } from '@/lib/wishes';

const KIND_HINT = "볼 것을 나누려면 schema.sql 맨 아래 '위시 볼 것' 블록을 실행해 주세요";
const noKindCol = (error) => /kind/.test(error?.message || '');
const WATCH_PLACEHOLDER = '같이 보고 싶은 걸 적어요\n예: 흑백요리사 정주행 #예능';

const DONE_ON_HINT = "해본 날을 남기려면 schema.sql 맨 아래 '위시 해본 날' 블록을 실행해 주세요";
const noDoneOnCol = (error) => /done_on/.test(error?.message || '');
const UNTIL_HINT = "기간으로 남기려면 schema.sql 맨 아래 '위시 해본 기간' 블록을 실행해 주세요";
const noUntilCol = (error) => /done_until/.test(error?.message || '');
const MEMO_HINT = "메모를 남기려면 schema.sql 맨 아래 '위시 메모' 블록을 실행해 주세요";
const noMemoCol = (error) => /memo/.test(error?.message || '');
const MEMO_PLACEHOLDER = '준비물, 예산, 가고 싶은 시기 등';
import { extractTags, stripTags, countTags, topTags } from '@/lib/tags';
import TagTextarea from './TagTextarea';
import AutoTextarea from './AutoTextarea';

// 이어지는 날 묶음 표시: 하루면 '1.1', 여러 날이면 '1.1~1.3'
const runLabel = (r, today) => (r.from === r.to ? shortYmd(r.from, today) : `${shortYmd(r.from, today)}~${shortYmd(r.to, today)}`);
const PAGE = 5;  // 위시 목록 처음에 보여 줄 개수
const MORE = 10; // '더보기' 한 번에 더 보여 줄 수
// 위 입력칸·＋ 등록 창 같은 안내 (두 줄 칸에 맞게 짧게)
const WISH_PLACEHOLDER = '같이 할 걸 적어요\n예: 강릉 기차여행 #여행';
const MAX_RUN = 31; // 기간으로 한 번에 넣을 수 있는 최대 날 수
const TOP_TAGS = 5;  // 필터 줄에 바로 보일 태그 수 (나머지는 '태그 전부' 창에서)
const TAG_SEARCH_FROM = 12; // 태그가 이만큼 넘으면 '태그 전부' 창에 찾기 칸

// 태그 전부 보기: 여러 줄로 개수와 함께. 많으면 위에 찾기 칸
function TagAllSheet({ counts, active, onPick, onClose }) {
  const [q, setQ] = useState('');
  const list = q.trim() ? counts.filter(([t]) => t.includes(q.trim().replace(/^#/, ''))) : counts;
  return (
    <Sheet side title={`태그 ${counts.length}개`} onClose={onClose}>
      {counts.length > TAG_SEARCH_FROM && (
        <input className="input" style={{ marginBottom: 12 }} placeholder="태그 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      <div className="tag-all">
        <button className={`chip ${active === 'all' ? 'on' : ''}`} onClick={() => onPick('all')}>전체</button>
        {list.map(([t, n]) => (
          <button key={t} className={`chip ${active === t ? 'on' : ''}`} onClick={() => onPick(t)}>
            #{t} <span className="n">{n}</span>
          </button>
        ))}
      </div>
      {list.length === 0 && <p className="hint">'{q}' 태그가 없어요</p>}
    </Sheet>
  );
}

function fmtDate(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
}

// 위시를 누르면 먼저 읽기 모드, '수정'을 눌러야 수정 모드
// isNew(하단 ＋): 같은 수정 화면으로 새 위시. 장소·인스타·할 날은 창 안에 모아 두고 '위시 추가'에서 한꺼번에 저장
//   티켓은 위시가 있어야 붙으니, 티켓 등록을 누르면 먼저 저장하고 onCreated(id, { booking: true })
// initialKind: 새 위시를 '볼 것' 화면에서 열면 'watch'로 시작
function EditSheet({ wish, isNew = false, initialKind = 'do', onCreated, allTags = [], places, coupleId, userId, onPlaceAdded, onChanged, toast, bookings = [], onBooking, onOpenPlace, writer,
  plans = [], onPlanChanged }) {
  const [mode, setMode] = useState(isNew ? 'edit' : 'read');
  const [text, setText] = useState(wish?.content || '');
  // 종류: 할 것(do) | 볼 것(watch). 새 위시는 글을 보고 짐작해 두되, 직접 고르면 그대로
  const [wkind, setWkind] = useState(isNew ? initialKind : wish?.kind || 'do');
  const [kindTouched, setKindTouched] = useState(false);
  const watch = wkind === 'watch';
  const onText = (v) => { setText(v); if (isNew && !kindTouched) setWkind(initialKind === 'watch' ? 'watch' : guessWishKind(v)); };
  const [placeIds, setPlaceIds] = useState(wish?.place_ids || []);
  const [insta, setInsta] = useState(wish?.insta_urls || []);
  const [doneOn, setDoneOn] = useState(wish?.done_on || '');
  const [doneUntil, setDoneUntil] = useState(wish?.done_until || ''); // 기간으로 해봤으면 끝 날 (여행 등)
  const [doneMode, setDoneMode] = useState(wish?.done_until ? 'range' : 'one'); // 해본 날: 하루 | 기간
  const [memo, setMemo] = useState(wish?.memo || '');
  const [newDays, setNewDays] = useState([]); // 새 위시: 저장 전 고른 할 날
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(false);
  // 수정 화면은 다른 폼처럼 한 번에 저장: 글·종류·장소·메모·인스타·할 날·해본 날을 화면에만 바꿔 두고
  // 아래 '저장'(새 위시는 '위시 추가')을 눌러야 DB에 씀. 티켓 등록만 따로 창이라 바로 저장됨
  const [addedDays, setAddedDays] = useState([]);     // 기존 위시: 저장 전 넣은 할 날
  const [removedDays, setRemovedDays] = useState([]); // 기존 위시: 저장 전 뺀 할 날
  const setErrFrom = (error) => setErr(noUntilCol(error) ? UNTIL_HINT : noDoneOnCol(error) ? DONE_ON_HINT : noMemoCol(error) ? MEMO_HINT : noKindCol(error) ? KIND_HINT : error.message);
  const changeKind = (k) => { setKindTouched(true); setWkind(k); };
  // 할 날: 캘린더 우리 일정(plans)에 날짜마다 한 줄씩 (DB 칸 추가 없이 캘린더와 같이 씀)
  // 여러 날·기간 가능. 이어지는 날은 '1.1~1.3'으로 묶어서 보여 줌
  const today = todayYmd();
  // 제안(pending)은 '할 날'에 안 섞고 따로 '제안 중'으로
  const savedDays = plans.filter((p) => !p.pending).map((p) => p.day);
  const curDays = isNew ? newDays : [...savedDays.filter((d) => !removedDays.includes(d)), ...addedDays];
  const runs = dayRuns(curDays);
  const proposed = isNew ? [] : groupProposals(plans.filter((p) => p.pending)); // 기간 제안은 한 칩으로
  // 이 위시로 바로 제안 보내기: 아래 '💌 제안하기' → 캘린더와 같은 제안 창(이 위시를 미리 골라 둠, 하루·기간)
  const [proposing, setProposing] = useState(false);
  const [addMode, setAddMode] = useState('one'); // one: 하루 | range: 기간
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const planErr = (error) => setErr(/plans/.test(error.message) ? "캘린더 DB 설정이 아직 안 됐어요. schema.sql의 '캘린더' 블록을 실행해 주세요" : error.message);

  function addDays_() {
    const end = addMode === 'range' && to ? to : from;
    if (!from || end < from) return;
    const n = daysBetween(from, end) + 1;
    if (n > MAX_RUN) { setErr(`기간은 ${MAX_RUN}일까지 넣을 수 있어요`); return; }
    const have = new Set([...curDays, ...plans.filter((p) => p.pending).map((p) => p.day)]);
    const days = Array.from({ length: n }, (_, i) => addDays(from, i)).filter((d) => !have.has(d));
    if (!days.length) { toast('이미 넣은 날이에요'); return; }
    if (isNew) setNewDays([...newDays, ...days].sort());
    else {
      const back = days.filter((d) => removedDays.includes(d)); // 뺐다가 다시 넣은 날은 원래대로
      setRemovedDays(removedDays.filter((d) => !back.includes(d)));
      setAddedDays([...addedDays, ...days.filter((d) => !back.includes(d))].sort());
    }
    setFrom(''); setTo('');
  }
  function removeRun(r) {
    if (isNew) { setNewDays(newDays.filter((d) => !r.days.includes(d))); return; }
    setAddedDays(addedDays.filter((d) => !r.days.includes(d)));
    setRemovedDays([...new Set([...removedDays, ...r.days.filter((d) => savedDays.includes(d))])]);
  }
  // 해본 날·기간 바꾸기: 시작 날을 끝 날 뒤로 옮기면 끝 날은 비움
  function changeDone(from, until) {
    setDoneOn(from);
    setDoneUntil(until && from && until > from ? until : '');
  }
  const changePlaces = (ids) => setPlaceIds(ids);
  // 새 장소 저장(또는 이미 있던 곳) → 목록 새로고침 → 이 위시에 붙여 둠 (위시 저장은 아래 버튼으로)
  async function linkNew(name, id, existed) {
    setAdding(false);
    await onPlaceAdded();
    if (placeIds.includes(id)) { toast(`'${name}'은(는) 이미 연결돼 있어요`); return; }
    setPlaceIds([...placeIds, id]);
    toast(existed ? `이미 저장된 '${name}'을(를) 붙였어요` : `'${name}' 저장하고 붙였어요 💕`);
  }
  const changeInsta = (urls) => setInsta(urls);

  // 기존 위시: 바뀐 게 있는지 (없으면 '저장' 버튼을 끔, 닫을 때 묻지 않음)
  const sameList = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
  const dirty = !isNew && !!wish && (
    text.trim() !== wish.content || wkind !== (wish.kind || 'do')
    || !sameList(placeIds, wish.place_ids) || !sameList(insta, wish.insta_urls)
    || memo.trim() !== (wish.memo || '')
    || (doneOn || '') !== (wish.done_on || '') || (doneUntil || '') !== (wish.done_until || '')
    || addedDays.length > 0 || removedDays.length > 0);
  // 닫기: 저장 안 한 게 있으면 한 번 묻기
  const close = () => { if (dirty && !confirm('저장 안 한 내용이 있어요. 닫을까요?')) return; onChanged(null); };

  // 기존 위시 한 번에 저장: 위시 칸들 → 할 날(넣은 날은 일정 추가, 뺀 날은 이 위시만 빼거나 일정 지우기)
  async function saveAll() {
    const content = text.trim();
    if (!content || busy) return;
    const f = { content, updated_at: new Date().toISOString() };
    if (!sameList(placeIds, wish.place_ids)) f.place_ids = placeIds;
    if (!sameList(insta, wish.insta_urls)) f.insta_urls = insta;
    if (memo.trim() !== (wish.memo || '')) f.memo = memo.trim() || null;
    if (wkind !== (wish.kind || 'do')) f.kind = wkind;
    if ((doneOn || '') !== (wish.done_on || '')) f.done_on = doneOn || null;
    if ((doneUntil || '') !== (wish.done_until || '')) f.done_until = doneUntil || null; // 기간을 건드릴 때만 (블록 실행 전 DB도 되게)
    setBusy(true); setErr('');
    const { error } = await supabase.from('wishes').update(f).eq('id', wish.id);
    if (error) { setBusy(false); setErrFrom(error); return; }
    let planFail = null;
    if (addedDays.length) {
      const title = stripTags(content).replace(/\s+/g, ' ').trim().slice(0, 60) || '위시';
      const { error: pe } = await supabase.from('plans')
        .insert(addedDays.map((day) => ({ couple_id: coupleId, day, title, wish_id: wish.id, created_by: userId })));
      if (pe) planFail = pe;
    }
    // 뺀 날: 이 위시만 붙은 일정은 지우고, 다른 위시·장소도 붙은 일정은 이 위시만 뺌
    for (const p of plans.filter((x) => !x.pending && removedDays.includes(x.day))) {
      if (planFail) break;
      const links = planLinks(p);
      const shared = links.wishIds.length + links.placeIds.length > 1;
      const rest = links.wishIds.filter((x) => x !== wish.id);
      const { error: pe } = shared
        ? await supabase.from('plans').update({ wish_id: rest[0] || null, wish_ids: rest }).eq('id', p.id)
        : await supabase.from('plans').delete().eq('id', p.id);
      if (pe) planFail = pe;
    }
    setBusy(false);
    if (addedDays.length || removedDays.length) onPlanChanged();
    if (planFail) { planErr(planFail); return; }
    onChanged('저장했어요');
  }
  // 새 위시 저장: 글·장소·인스타 → 위시 한 줄, 고른 할 날 → 캘린더 우리 일정. 만든 id를 돌려줌
  async function create() {
    const content = text.trim();
    if (!content) { setErr(watch ? '보고 싶은 걸 먼저 적어 주세요' : '할 걸 먼저 적어 주세요'); return null; }
    setBusy(true); setErr('');
    const row = { couple_id: coupleId, content };
    if (watch) row.kind = 'watch'; // 할 것은 기본값이라 안 넣음 (블록 실행 전 DB도 되게)
    if (!watch && placeIds.length) row.place_ids = placeIds;
    if (insta.length) row.insta_urls = insta;
    if (memo.trim()) row.memo = memo.trim();
    const { data, error } = await supabase.from('wishes').insert(row).select('id').single();
    if (error) { setBusy(false); setErr(noKindCol(error) ? KIND_HINT : noMemoCol(error) ? MEMO_HINT : error.message); return null; }
    if (newDays.length) {
      const title = stripTags(content).replace(/\s+/g, ' ').trim().slice(0, 60) || '위시';
      const { error: pe } = await supabase.from('plans')
        .insert(newDays.map((day) => ({ couple_id: coupleId, day, title, wish_id: data.id, created_by: userId })));
      if (pe) toast('위시는 추가했지만 할 날은 못 넣었어요. 위시를 눌러 다시 넣어 주세요');
    }
    setBusy(false);
    return data.id;
  }
  async function createAnd(opts) {
    const id = await create();
    if (id) onCreated(id, opts);
  }
  async function remove() {
    if (!confirm('이 위시를 지울까요?')) return;
    setBusy(true);
    const { error } = await supabase.from('wishes').delete().eq('id', wish.id);
    setBusy(false);
    if (error) setErr(error.message); else onChanged('지웠어요');
  }

  if (mode === 'read') {
    const linked = placeIds.map((id) => places.find((p) => p.id === id)).filter(Boolean);
    return (
      // 수정 버튼은 창 아래칸(footer)에 고정: 스크롤 끝에 묻히거나 아래쪽에 가리지 않게
      <Sheet side title={watch ? (wish.done ? '본 것 ✓' : '🎬 볼 것') : wish.done ? '해본 위시 ✓' : '위시'} onClose={() => onChanged(null)}
        footer={wish.done || watch ? <button className="btn dark block" onClick={() => setMode('edit')}>✏️ 수정</button> : (
          <div className="wish-foot-btns">
            <button className="btn" onClick={() => setProposing(true)}>💌 제안하기</button>
            <button className="btn dark" onClick={() => setMode('edit')}>✏️ 수정</button>
          </div>
        )}>
        {extractTags(wish.content).length > 0 && (
          <div className="wish-tags" style={{ margin: '0 0 8px' }}>
            {extractTags(wish.content).map((t) => <span key={t} className="wish-tag">#{t}</span>)}
          </div>
        )}
        {/* 읽기 글은 입력칸처럼 안 보이게 박스 없이. 그래도 누르면 바로 수정 화면으로 */}
        <div className="wish-read" role="button" tabIndex={0} onClick={() => setMode('edit')}>{stripTags(wish.content)}</div>
        <div className="hint" style={{ margin: '6px 2px 14px' }}>{[writer, fmtDate(wish.created_at)].filter(Boolean).join(' · ')}</div>
        {/* 읽기: 날짜만 보여 줌 (넣고 빼기·해본 날 바꾸기는 '수정'에서) */}
        {!wish.done && runs.length > 0 && (
          <div className="field wish-done-on">
            <label>{watch ? '볼 날' : '할 날'}</label>
            <div className="wish-runs">
              {runs.map((r) => <span key={r.from} className="wish-run">📅 {runLabel(r, today)}</span>)}
            </div>
          </div>
        )}
        {/* 보낸 제안: 읽기엔 칩만 (보내기는 아래 '💌 제안하기') */}
        {!wish.done && proposed.length > 0 && (
          <div className="field">
            <div className="wish-runs">
              {proposed.map((g) => <span key={g.key} className="wish-run proposed">💌 {runLabel(g, today)} 제안 중</span>)}
            </div>
          </div>
        )}
        {proposing && (
          <ProposeSheet coupleId={coupleId} userId={userId} places={places} wish={wish} toast={toast}
            onClose={() => setProposing(false)} onSent={() => { setProposing(false); onPlanChanged(); }} />
        )}
        {wish.done && doneOn && (
          <div className="field wish-done-on">
            <label>✓ {watch ? '본 날' : '해본 날'}</label>
            <div className="wish-runs"><span className="wish-run done">✓ {doneRangeLabel(doneOn, doneUntil) || shortYmd(doneOn, today)}</span></div>
          </div>
        )}
        {wish.memo && (
          <div className="field">
            <label>메모</label>
            <div className="wish-memo" role="button" tabIndex={0} onClick={() => setMode('edit')}>{wish.memo}</div>
          </div>
        )}
        {err && <div className="error">{err}</div>}
        {linked.length > 0 && (
          <div className="field">
            <label>장소</label>
            <div className="wish-tags" style={{ marginTop: 0 }}>
              {linked.map((p) => <button key={p.id} className="place-chip" onClick={() => onOpenPlace(p)}>📍 {p.name}</button>)}
            </div>
          </div>
        )}
        {bookings.length > 0 && (
          <div className="field">
            <label>티켓</label>
            <div className="wish-tags" style={{ marginTop: 0 }}>
              {bookings.map((b) => <BookingChip key={b.id} b={b} onClick={() => onBooking(b)} />)}
            </div>
          </div>
        )}
        {insta.length > 0 && <InstaLinks urls={insta} readOnly />}
      </Sheet>
    );
  }

  return (
    // 다른 폼처럼 아래 버튼 하나로 저장 (새 위시는 '위시 추가', 수정은 '저장')
    <Sheet side title={isNew ? '위시 추가' : '위시 수정'} onClose={close}
      footer={isNew ? (
        <button className="btn primary block" disabled={busy || !text.trim()} onClick={() => createAnd()}>
          {busy ? <span className="spinner" /> : watch ? '볼 것 추가' : '위시 추가'}
        </button>
      ) : (
        <button className="btn primary block" disabled={busy || !dirty || !text.trim()} onClick={saveAll}>
          {busy ? <span className="spinner" /> : '저장'}
        </button>
      )}>
      {/* 종류: 할 것(같이 나가서 할 일) | 볼 것(영화·드라마 등). 새 위시는 글을 보고 미리 골라 둠 */}
      <div className="seg wish-kind-seg">
        <button type="button" className={!watch ? 'on' : ''} disabled={busy} onClick={() => changeKind('do')}><TabIcon name="wish" />할 것</button>
        <button type="button" className={watch ? 'on' : ''} disabled={busy} onClick={() => changeKind('watch')}><TabIcon name="tv" />볼 것</button>
      </div>
      {/* 키보드는 칸을 눌렀을 때만 (＋로 창이 열릴 때 저절로 올라오지 않게) */}
      <TagTextarea minRows={2} className="wish-input" value={text} onValue={onText} allTags={allTags}
        placeholder={isNew ? (watch ? WATCH_PLACEHOLDER : WISH_PLACEHOLDER) : undefined} />
      <div style={{ height: 14 }} />
      {/* 볼 것은 장소 없이 (집에서 보는 거라). 할 날·메모·인스타·티켓(영화 예매)은 같이 */}
      {!watch && <PlacePicker places={places} value={placeIds} onChange={changePlaces} disabled={busy} onAddNew={(q) => setAdding({ q })} />}
      <div className="field">
        <label>메모</label>
        <AutoTextarea minRows={2} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={MEMO_PLACEHOLDER} />
      </div>
      <InstaLinks urls={insta} onSave={changeInsta} busy={busy} />
      {!wish?.done && (
        <div className="field wish-done-on">
          <label htmlFor="wish-plan-day">{watch ? '볼 날' : '할 날'}</label>
          {runs.length > 0 && (
            <div className="wish-runs">
              {runs.map((r) => (
                <span key={r.from} className="wish-run">📅 {runLabel(r, today)}
                  <button className="chip-x" aria-label="이 날 빼기" disabled={busy} onClick={() => removeRun(r)}>✕</button>
                </span>
              ))}
            </div>
          )}
          <div className="seg wish-run-mode">
            <button className={addMode === 'one' ? 'on' : ''} onClick={() => setAddMode('one')}>하루</button>
            <button className={addMode === 'range' ? 'on' : ''} onClick={() => setAddMode('range')}>기간</button>
          </div>
          <div className="wish-plan-row">
            <input id="wish-plan-day" className="input" type="date" value={from} min={today} disabled={busy}
              onChange={(e) => { setFrom(e.target.value); if (to && to < e.target.value) setTo(''); }} />
            {addMode === 'range' && <>
              <span className="wish-run-tilde">~</span>
              <input className="input" type="date" value={to} min={from || today} disabled={busy} aria-label="끝나는 날"
                onChange={(e) => setTo(e.target.value)} />
            </>}
            <button className="btn primary sm" disabled={busy || !from || (addMode === 'range' && !to)} onClick={addDays_}>추가</button>
          </div>
        </div>
      )}
      {wish?.done && (
        <div className="field wish-done-on">
          <label htmlFor="wish-done-on">✓ {watch ? '본 날' : '해본 날'}</label>
          {/* 여행처럼 며칠에 걸쳐 했으면 '기간' */}
          <div className="seg wish-run-mode">
            <button className={doneMode === 'one' ? 'on' : ''} onClick={() => { setDoneMode('one'); if (doneUntil) changeDone(doneOn, ''); }}>하루</button>
            <button className={doneMode === 'range' ? 'on' : ''} onClick={() => setDoneMode('range')}>기간</button>
          </div>
          <div className="wish-plan-row">
            <input id="wish-done-on" className="input" type="date" value={doneOn} max={todayYmd()} disabled={busy}
              onChange={(e) => changeDone(e.target.value, doneUntil)} />
            {doneMode === 'range' && <>
              <span className="wish-run-tilde">~</span>
              <input className="input" type="date" value={doneUntil} min={doneOn || undefined} max={todayYmd()} disabled={busy || !doneOn} aria-label="끝난 날"
                onChange={(e) => changeDone(doneOn, e.target.value)} />
            </>}
          </div>
        </div>
      )}
      <div className="field">
        <label>연결된 티켓 {bookings.length > 0 && <span style={{ fontWeight: 400 }}>· {bookings.length}개</span>}</label>
        {bookings.length > 0 && (
          <div className="wish-tags" style={{ margin: '0 0 8px' }}>
            {bookings.map((b) => <BookingChip key={b.id} b={b} onClick={() => onBooking(b)} />)}
          </div>
        )}
        {/* 새 위시면 먼저 저장하고 티켓 창 (티켓은 위시 id가 있어야 붙음) */}
        <button className="btn sm block add-new-place" disabled={busy || (isNew && !text.trim())}
          onClick={() => (isNew ? createAnd({ booking: true }) : onBooking({ wish_id: wish.id }))}>
          ＋ 이 위시로 티켓 등록{isNew ? ' (위시 먼저 저장)' : ''}
        </button>
      </div>
      {err && <div className="error">{err}</div>}
      {!isNew && <button className="btn block danger" disabled={busy} onClick={remove}>삭제</button>}
      {adding && (
        <AddSheet coupleId={coupleId} userId={userId} initialText={adding?.q || ''} onClose={() => setAdding(false)}
          onSaved={(name, id) => linkNew(name, id, false)}
          onExisting={(name, id) => linkNew(name, id, true)} />
      )}
    </Sheet>
  );
}

// 위시 카드 밀어서 지우기: 왼쪽으로 반 넘게 밀면 카드가 줄고 오른쪽에 빨간 '삭제'가 드러나고, 그걸 눌러야 지워짐
// 열린 동안 카드를 누르면 상세 대신 닫힘. 세로 스크롤과 헷갈리지 않게 처음 움직인 방향으로 가로/세로를 정함
const SWIPE_W = 84;
function SwipeRow({ open, onOpen, onClose, onDelete, children }) {
  const [dx, setDx] = useState(null); // 미는 중 위치 (null: 손 뗌 → 열림/닫힘 자리로 스르륵)
  const start = useRef(null);
  const onTouchStart = (e) => {
    const t = e.touches[0];
    start.current = { x: t.clientX, y: t.clientY, base: open ? -SWIPE_W : 0, lock: null };
  };
  const onTouchMove = (e) => {
    const s = start.current;
    if (!s) return;
    const t = e.touches[0];
    const mx = t.clientX - s.x, my = t.clientY - s.y;
    if (!s.lock && (Math.abs(mx) > 8 || Math.abs(my) > 8)) s.lock = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
    if (s.lock !== 'x') return;
    setDx(Math.max(-SWIPE_W - 24, Math.min(0, s.base + mx)));
  };
  const onTouchEnd = () => {
    const s = start.current;
    start.current = null;
    if (!s || s.lock !== 'x' || dx === null) { setDx(null); return; }
    const willOpen = dx < -SWIPE_W / 2;
    setDx(null);
    if (willOpen) onOpen(); else onClose();
  };
  const x = dx ?? (open ? -SWIPE_W : 0);
  return (
    <div className="wish-swipe">
      {/* 카드는 밀리는 대신 오른쪽이 줄어듦 (둥근 모서리 그대로) → 옆에 떨어진 둥근 빨간 버튼 */}
      {x < 0 && (
        <button className="wish-swipe-del" style={{ width: SWIPE_W - 8, opacity: Math.min(1, -x / SWIPE_W) }} onClick={onDelete}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
          </svg>
          삭제
        </button>
      )}
      <div className={`wish-swipe-front ${dx === null ? 'snap' : ''}`} style={{ marginRight: x ? -x : undefined }}
        onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}
        onClickCapture={(e) => { if (open) { e.stopPropagation(); e.preventDefault(); onClose(); } }}>
        {children}
      </div>
    </div>
  );
}

function BookingChip({ b, onClick }) {
  const st = bookingStatus(b, todayYmd());
  return (
    <button className="place-chip booking-link" onClick={onClick}>
      {(KINDS[b.kind] || KINDS.etc).emoji} {b.title} <b>{badgeText(st)}</b>
    </button>
  );
}

// focusWishId: 다른 화면(캘린더 우리 일정)에서 눌러 들어온 위시 → 불러오면 그 위시 상세를 바로 엶
export default function WishView({ coupleId, userId, members, places, onOpenPlace, onPlaceAdded, toast, switcher,
  bookings = [], onReloadBookings, focusWishId, onFocused, addSignal, resetSignal, initialView = 'todo', onWishDone }) {
  const [bookingSheet, setBookingSheet] = useState(null);
  // 하단 ＋ → 다른 탭처럼 아래에서 위시 등록 창 (화면 위 입력칸으로 바로 쓰는 것도 그대로)
  const [composing, setComposing] = useState(false);
  useAddSignal(addSignal, () => { setEditingId(null); setComposing(true); });
  const bookingsOf = (wid) => bookings.filter((b) => b.wish_id === wid);
  const [wishes, setWishes] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState(initialView); // todo | done (추억에서 '위시 해봤어요'를 누르고 오면 done)
  const [kind, setKind] = useState('do'); // do: 할 것 | watch: 볼 것 (영화·드라마 등은 따로 모아 봄)
  const [swiped, setSwiped] = useState(null); // 왼쪽으로 밀어 '삭제'가 드러난 위시 id (한 번에 하나)
  const [tag, setTag] = useState('all'); // 태그 칩 (#여행 등)
  const [tagSheet, setTagSheet] = useState(false); // '태그 전부' 창
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('wishes').select('*').order('created_at', { ascending: false });
    if (error) toast('위시를 불러오지 못했어요. wishes 테이블을 만들었는지 확인해 주세요');
    setWishes(data || []);
    setLoaded(true);
  }, [toast]);

  // 위시가 붙은 앞으로의 캘린더 일정 (위시 id → 일정들, 날짜순)
  const [plans, setPlans] = useState({});
  const loadPlans = useCallback(async () => {
    // 우리 일정 하나에 위시가 여러 개 붙을 수 있어서 (wish_ids) 앞으로의 일정을 다 받아 위시마다 찾음
    const { data } = await supabase.from('plans').select('*').is('for_user', null).gte('day', todayYmd()).order('day');
    const m = {};
    (data || []).forEach((p) => planLinks(p).wishIds.forEach((wid) => { (m[wid] ||= []).push(p); })); // 위시마다 앞으로의 일정들 (날짜순)
    setPlans(m);
  }, []);

  useEffect(() => {
    load();
    loadPlans();
    const ch = supabase
      .channel(`wishes-${coupleId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wishes', filter: `couple_id=eq.${coupleId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'plans', filter: `couple_id=eq.${coupleId}` }, loadPlans)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [coupleId, load, loadPlans]);

  // 위 입력칸에서 글만 바로 추가 (장소·날짜까지 넣으려면 하단 ＋)
  async function add() {
    const content = draft.trim();
    if (!content) return;
    // 볼 것 화면에서 적으면 볼 것, 할 것 화면에선 글을 보고 짐작 (영화·드라마면 볼 것으로 옮기고 알려 줌)
    const k = kind === 'watch' ? 'watch' : guessWishKind(content);
    setBusy(true);
    const { error } = await supabase.from('wishes').insert({ couple_id: coupleId, content, ...(k === 'watch' ? { kind: 'watch' } : {}) });
    setBusy(false);
    if (error) { toast(noKindCol(error) ? KIND_HINT : error.message); return; }
    setDraft('');
    setView('todo');
    if (k !== kind) { setKind(k); toast('영화·드라마 같아서 🎬 볼 것에 넣었어요 (위시를 눌러 바꿀 수 있어요)'); }
    load();
  }
  // 밀어서 지우기: 왼쪽으로 밀면 드러나는 '삭제'를 눌러야 지워짐 (실수로 밀어도 바로 안 지워지게)
  async function removeWish(w) {
    setSwiped(null);
    setWishes((ws) => ws.filter((x) => x.id !== w.id));
    const { error } = await supabase.from('wishes').delete().eq('id', w.id);
    if (error) { toast(error.message); load(); return; }
    toast('위시를 지웠어요');
  }

  // 해봤어요를 누르면 '해본 날'은 이 위시의 할 날(캘린더 일정)로: 지난 것 중 가장 최근, 없으면 앞으로 가장 가까운, 그것도 없으면 오늘
  //   이어진 날(1.1~1.3)이면 기간 전체로. 날짜는 위시를 눌러 바꿀 수 있음. 되돌리면 비움
  async function planDaysOf(id) {
    const q = (or) => supabase.from('plans').select('day, pending').or(or).is('for_user', null);
    let { data, error } = await q(`wish_id.eq.${id},wish_ids.cs.{${id}}`);
    if (error) ({ data } = await q(`wish_id.eq.${id}`)); // 여러 개 칸(wish_ids)이 아직 없는 DB
    return (data || []).filter((p) => !p.pending).map((p) => p.day);
  }
  async function toggle(w) {
    const range = w.done ? null : wishDoneRange(await planDaysOf(w.id), todayYmd());
    const fields = { done: !w.done, done_on: range ? range.from : null };
    if (range?.to || w.done_until) fields.done_until = range?.to || null; // 기간이 있을 때만 (블록 실행 전 DB도 되게)
    setWishes((ws) => ws.map((x) => (x.id === w.id ? { ...x, ...fields } : x)));
    const upd = (f) => supabase.from('wishes').update(f).eq('id', w.id);
    let { error } = await upd(fields);
    if (error && noUntilCol(error)) { delete fields.done_until; ({ error } = await upd(fields)); } // 기간 칸이 아직 없으면 시작 날만
    let noCol = false;
    if (error && noDoneOnCol(error)) { noCol = true; ({ error } = await upd({ done: fields.done })); } // DB 칸이 아직 없으면 날짜 없이
    if (error) { toast(error.message); load(); return; }
    if (w.done) { toast(isWatch(w) ? '다시 볼 것으로 옮겼어요' : '다시 할 것으로 옮겼어요'); return; }
    if (isWatch(w)) { toast('봤어요 🎬 본 날은 위시를 눌러 바꿀 수 있어요'); return; }
    // 붙인 장소가 있으면 그곳들도 다녀옴으로: 장소마다 방문 기록 창(별점·한줄평)이 차례로 뜸
    const linked = (w.place_ids || []).filter((id) => placeOf(id));
    if (linked.length) {
      toast(`해봤어요 🎉 ${linked.length > 1 ? `붙인 ${linked.length}곳` : '붙인 곳'} 별점도 남겨 주세요 (닫으면 건너뛰어요)`);
      onWishDone?.(w, fields.done_on);
    } else toast(noCol ? `해봤어요 🎉 (${DONE_ON_HINT})`
      : fields.done_on !== todayYmd() || fields.done_until ? `해봤어요 🎉 등록한 날(${doneRangeLabel(fields.done_on, fields.done_until) || shortYmd(fields.done_on, todayYmd())})로 남겼어요`
        : '해봤어요 🎉 날짜는 위시를 눌러 바꿀 수 있어요');
  }

  const nick = (uid) => members.find((m) => m.user_id === uid)?.nickname || '';
  const placeOf = (id) => places.find((p) => p.id === id);
  // 할 것 / 볼 것 중 지금 보는 쪽만
  const ofKind = wishes.filter((w) => (kind === 'watch') === isWatch(w));
  // 할 것: 할 날이 정해진 것(임박한 순)을 위로, 나머지는 원래 순서(최근에 적은 순)
  const nextDay = (w) => plans[w.id]?.[0]?.day || '';
  const todo = ofKind.filter((w) => !w.done)
    .sort((a, b) => (nextDay(a) && nextDay(b) ? nextDay(a).localeCompare(nextDay(b)) : nextDay(a) ? -1 : nextDay(b) ? 1 : 0));
  // 해본 것은 최근에 해본 순 (날짜 없는 예전 것은 뒤로)
  const done = ofKind.filter((w) => w.done)
    .sort((a, b) => (b.done_on || '').localeCompare(a.done_on || ''));
  const today = todayYmd();
  const inView = view === 'todo' ? todo : done;
  // 태그(#여행 등)로 거르기: 지금 보는 목록(할·볼 것/해본 것)에서 쓴 태그만 칩으로
  const tagCounts = countTags(inView, (w) => w.content);
  const activeTag = tagCounts.some(([t]) => t === tag) ? tag : 'all';
  const shown = activeTag === 'all' ? inView : inView.filter((w) => extractTags(w.content).includes(activeTag));
  const editing = wishes.find((w) => w.id === editingId);
  // 태그 추천용: 할 것·볼 것·해본 것 전부에서 많이 쓴 순
  const allTags = countTags(wishes, (w) => w.content).map(([t]) => t);
  // 처음엔 PAGE개만, '더보기'로 MORE개씩 더 (끝없이 길어지지 않게). 보기·태그를 바꾸면 처음부터
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => { setLimit(PAGE); setSwiped(null); }, [view, activeTag, kind]);
  // 위시 탭을 다시 누르면 처음 상태로: 할 것 · 태그 전체 · 처음 개수
  // 열린 창(위시·새 위시·티켓)도 닫음
  useAddSignal(resetSignal, () => {
    setView('todo'); setKind('do'); setTag('all'); setLimit(PAGE); setTagSheet(false); setSwiped(null);
    setEditingId(null); setComposing(false); setBookingSheet(null);
  });
  useEffect(() => {
    if (!focusWishId || !loaded) return;
    const w = wishes.find((x) => x.id === focusWishId);
    if (w) { setView(w.done ? 'done' : 'todo'); setKind(isWatch(w) ? 'watch' : 'do'); setEditingId(w.id); }
    onFocused?.();
  }, [focusWishId, loaded, wishes, onFocused]);

  return (
    <div className="screen">
      <div className="topbar">
        {switcher || <h1>위시리스트</h1>}
        {/* 할 것·볼 것: 장소 탭 [지도 | 목록]과 같은 밑줄 탭. '완료'는 그 탭 안에서 해본(본) 것만 켜고 끄기 */}
        <ViewSwitch className="wish-kind-switch" label="위시 종류" value={kind} onChange={setKind}
          items={[['do', '할 것', 'wish'], ['watch', '볼 것', 'tv']]} />
        <div className="wish-filter-row">
          <span className="wish-count">
            {kind === 'watch'
              ? (view === 'todo' ? `볼 것 ${todo.length}` : `본 것 ${done.length}`)
              : (view === 'todo' ? `할 것 ${todo.length}` : `해본 것 ${done.length}`)}
          </span>
          <button className={`visited-toggle ${view === 'done' ? 'on' : ''}`} aria-pressed={view === 'done'}
            onClick={() => setView(view === 'done' ? 'todo' : 'done')}>
            ✓ 완료 <span className="n">{done.length}</span>
          </button>
        </div>
        {/* 바로 적기: 한 줄 칸 + 오른쪽 추가 버튼. topbar 안이라 위에 고정되고 아래 목록만 스크롤
            (길게 쓰면 칸이 늘어남, 엔터로도 추가. 한글 조합 중 엔터는 무시) */}
        <div className="wish-compose">
          <TagTextarea minRows={1} className="wish-input" value={draft} onValue={setDraft} allTags={allTags}
            placeholder={kind === 'watch' ? '같이 볼 걸 적어요 · #영화' : '같이 할 걸 적어요 · #여행'}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }} />
          <button className="btn primary wish-compose-btn" disabled={busy || !draft.trim()} onClick={add} aria-label="추가">
            {busy ? <span className="spinner" /> : '추가'}
          </button>
        </div>
        {/* 많이 쓴 태그 TOP_TAGS개만 줄에, 나머지는 '태그 전부' 창. 고른 태그는 줄 밖이어도 맨 앞에 */}
        {tagCounts.length > 0 && (
          <div className="chips wish-tag-chips">
            <button className={`chip ${activeTag === 'all' ? 'on' : ''}`} onClick={() => setTag('all')}>전체</button>
            {topTags(tagCounts, activeTag, TOP_TAGS).map(([t, n]) => (
              <button key={t} className={`chip ${activeTag === t ? 'on' : ''}`} onClick={() => setTag(activeTag === t ? 'all' : t)}>
                #{t} <span className="n">{n}</span>
              </button>
            ))}
            {tagCounts.length > TOP_TAGS && (
              <button className="chip tag-all-chip" onClick={() => setTagSheet(true)}>#태그 전부 <span className="n">{tagCounts.length}</span> ▾</button>
            )}
          </div>
        )}
      </div>

      <div className="list">

        {loaded && shown.length === 0 && (
          <div className="empty">
            <div className="big">{kind === 'watch' ? '🎬' : view === 'todo' ? '🌱' : '🏁'}</div>
            {kind === 'watch'
              ? (view === 'todo' ? '같이 보고 싶은 영화·드라마를 적어 봐요' : '아직 같이 본 게 없어요')
              : (view === 'todo' ? '아직 적은 위시가 없어요' : '아직 해본 위시가 없어요')}
          </div>
        )}
        {shown.slice(0, limit).map((w) => {
          const linked = (w.place_ids || []).map(placeOf).filter(Boolean);
          const instaN = (w.insta_urls || []).length;
          const bks = bookingsOf(w.id);
          return (
            <SwipeRow key={w.id} open={swiped === w.id} onOpen={() => setSwiped(w.id)} onClose={() => setSwiped(null)}
              onDelete={() => removeWish(w)}>
            <div className={`wish ${w.done ? 'done' : ''}`}>
              <button className="check" onClick={() => toggle(w)}
                aria-label={w.done ? (isWatch(w) ? '볼 것으로 되돌리기' : '할 것으로 되돌리기') : isWatch(w) ? '봤어요' : '해봤어요'}>
                {w.done ? '✓' : ''}
              </button>
              {/* 한 줄 카드: 내용은 한 줄로 자르고, 붙은 장소·티켓·인스타는 개수만. 누르면 자세히(수정 창) */}
              <button className="body wish-line" onClick={() => setEditingId(w.id)}>
                {(() => {
                  // 태그는 몇 개든 맨 앞 하나만 (나머지는 눌러서 자세히에서)
                  const t = extractTags(w.content)[0];
                  return t ? <span className="wish-tag">#{t}</span> : null;
                })()}
                <span className="text">{stripTags(w.content).replace(/\s*\n\s*/g, ' ')}</span>
                {(linked.length > 0 || bks.length > 0 || instaN > 0 || w.memo) && (
                  <span className="wish-counts">
                    {w.memo && <span aria-label="메모 있음">📝</span>}
                    {linked.length > 0 && <span>📍{linked.length}</span>}
                    {bks.length > 0 && <span>🎫{bks.length}</span>}
                    {instaN > 0 && <span>📷{instaN}</span>}
                  </span>
                )}
                {w.done && w.done_on && <span className="wish-done-date">{doneRangeLabel(w.done_on, w.done_until) || shortYmd(w.done_on, today)}</span>}
                {/* 확정된 할 날은 📅, 답을 기다리는 제안은 분홍 💌 (둘 다 있으면 둘 다) */}
                {!w.done && plans[w.id]?.length > 0 && (() => {
                  const rs = dayRuns(plans[w.id].filter((p) => !p.pending).map((p) => p.day));
                  const asks = groupProposals(plans[w.id].filter((p) => p.pending));
                  return <>
                    {asks.length > 0 && <span className="wish-plan-date ask">💌 {runLabel(asks[0], today)}{asks.length > 1 ? ` 외 ${asks.length - 1}` : ''}</span>}
                    {rs.length > 0 && <span className="wish-plan-date">📅 {runLabel(rs[0], today)}{rs.length > 1 ? ` 외 ${rs.length - 1}` : ''}</span>}
                  </>;
                })()}
              </button>
            </div>
            </SwipeRow>
          );
        })}
        {shown.length > limit && (
          // 첫 '더보기'는 MORE개 더, 두 번째는 나머지 전부. 숫자는 이번에 실제로 펼쳐질 수
          <button className="btn block list-more" onClick={() => setLimit(limit > PAGE ? Infinity : limit + MORE)}>
            <span className="list-more-label">
              {limit > PAGE ? '전부 보기' : '더보기'}{' '}
              <span className="list-more-n">{limit > PAGE ? shown.length - limit : Math.min(MORE, shown.length - limit)}개 더</span>
            </span>
          </button>
        )}
      </div>

      {editing && (
        <EditSheet key={editing.id} wish={editing} allTags={allTags} places={places} toast={toast} onOpenPlace={onOpenPlace}
          writer={nick(editing.created_by)}
          coupleId={coupleId} userId={userId} onPlaceAdded={onPlaceAdded}
          bookings={bookingsOf(editing.id)} onBooking={setBookingSheet}
          plans={plans[editing.id] || []} onPlanChanged={loadPlans}
          onChanged={(m) => { setEditingId(null); load(); if (m) toast(m); }} />
      )}
      {tagSheet && (
        <TagAllSheet key="tag-all" counts={tagCounts} active={activeTag} onClose={() => setTagSheet(false)}
          onPick={(t) => { setTag(t); setTagSheet(false); }} />
      )}
      {composing && (
        // 하단 ＋: 수정 화면과 같은 모양으로 새 위시 (장소·인스타·할 날·티켓까지)
        <EditSheet key="wish-new" isNew initialKind={kind} allTags={allTags} places={places} toast={toast} onOpenPlace={onOpenPlace}
          coupleId={coupleId} userId={userId} onPlaceAdded={onPlaceAdded}
          onChanged={() => setComposing(false)}
          onCreated={async (id, opts) => {
            setComposing(false);
            setView('todo');
            await Promise.all([load(), loadPlans()]);
            if (opts?.booking) { setEditingId(id); setBookingSheet({ wish_id: id }); } // 그 위시를 열고 티켓 창
            else toast('위시를 추가했어요 ✍️');
          }} />
      )}
      {bookingSheet && (
        <BookingSheet key={bookingSheet.id || 'new'} coupleId={coupleId} booking={bookingSheet} places={places}
          onClose={() => setBookingSheet(null)}
          onSaved={(m) => { setBookingSheet(null); onReloadBookings(); toast(m); }} />
      )}
    </div>
  );
}
