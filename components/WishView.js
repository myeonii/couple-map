'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import Sheet from './Sheet';
import { planLinks, dayRuns, addDays, daysBetween } from '@/lib/calendar';
import InstaLinks from './InstaLinks';
import AddSheet from './AddSheet';
import useAddSignal from './useAddSignal';
import PlacePicker from './PlacePicker';
import { BookingSheet } from './BookingView';
import { bookingStatus, badgeText, KINDS } from '@/lib/booking';
import { todayYmd, shortYmd } from '@/lib/dday';
import { wishDoneRange, doneRangeLabel } from '@/lib/memories';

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
const WISH_PLACEHOLDER = '하고 싶은 걸 적어요\n예: 강릉 기차여행 #여행';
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
function EditSheet({ wish, isNew = false, onCreated, allTags = [], places, coupleId, userId, onPlaceAdded, onChanged, toast, bookings = [], onBooking, onOpenPlace, writer,
  plans = [], onPlanChanged }) {
  const [mode, setMode] = useState(isNew ? 'edit' : 'read');
  const [text, setText] = useState(wish?.content || '');
  const [placeIds, setPlaceIds] = useState(wish?.place_ids || []);
  const [insta, setInsta] = useState(wish?.insta_urls || []);
  const [doneOn, setDoneOn] = useState(wish?.done_on || '');
  const [doneUntil, setDoneUntil] = useState(wish?.done_until || ''); // 기간으로 해봤으면 끝 날 (여행 등)
  const [doneMode, setDoneMode] = useState(wish?.done_until ? 'range' : 'one'); // 해본 날: 하루 | 기간
  const [memo, setMemo] = useState(wish?.memo || '');
  const [savedMemo, setSavedMemo] = useState(wish?.memo || ''); // 저장된 메모 (다르면 '저장' 버튼)
  const [newDays, setNewDays] = useState([]); // 새 위시: 저장 전 고른 할 날
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(false);
  const say = (m) => { if (!isNew) toast(m); }; // 새 위시는 아직 저장 전이라 '저장했어요' 류 알림은 생략

  async function patch(fields) {
    if (isNew) return true; // 새 위시: 화면에만 반영, 저장은 create()에서
    setBusy(true); setErr('');
    const { error } = await supabase.from('wishes')
      .update({ ...fields, updated_at: new Date().toISOString() }).eq('id', wish.id);
    setBusy(false);
    if (error) setErr(noUntilCol(error) ? UNTIL_HINT : noDoneOnCol(error) ? DONE_ON_HINT : noMemoCol(error) ? MEMO_HINT : error.message);
    return !error;
  }
  // 할 날: 캘린더 우리 일정(plans)에 날짜마다 한 줄씩 (DB 칸 추가 없이 캘린더와 같이 씀)
  // 여러 날·기간 가능. 이어지는 날은 '1.1~1.3'으로 묶어서 보여 줌
  const today = todayYmd();
  // 제안(pending)은 '할 날'에 안 섞고 따로 '제안 중'으로
  const runs = dayRuns(isNew ? newDays : plans.filter((p) => !p.pending).map((p) => p.day));
  const proposed = isNew ? [] : plans.filter((p) => p.pending);
  // 이 위시로 바로 제안 보내기: 날짜만 고르면 캘린더 제안(plans.pending)으로
  const [proposeDay, setProposeDay] = useState(null); // null: 닫힘 | '' 또는 날짜: 날짜 고르는 중
  async function propose() {
    if (!proposeDay || busy) return;
    const title = stripTags(wish.content).replace(/\s+/g, ' ').trim().slice(0, 60) || '위시';
    setBusy(true); setErr('');
    const { error } = await supabase.from('plans')
      .insert({ couple_id: coupleId, day: proposeDay, title, wish_id: wish.id, pending: true, created_by: userId });
    setBusy(false);
    if (error) { setErr(/pending/.test(error.message) ? "제안 DB 설정이 아직 안 됐어요. schema.sql 맨 아래 '제안' 블록을 실행해 주세요" : error.message); return; }
    setProposeDay(null);
    onPlanChanged();
    toast('제안을 보냈어요 💌');
  }
  const [addMode, setAddMode] = useState('one'); // one: 하루 | range: 기간
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const planErr = (error) => setErr(/plans/.test(error.message) ? "캘린더 DB 설정이 아직 안 됐어요. schema.sql의 '캘린더' 블록을 실행해 주세요" : error.message);

  async function addDays_() {
    const end = addMode === 'range' && to ? to : from;
    if (!from || end < from) return;
    const n = daysBetween(from, end) + 1;
    if (n > MAX_RUN) { setErr(`기간은 ${MAX_RUN}일까지 넣을 수 있어요`); return; }
    const have = new Set(isNew ? newDays : plans.map((p) => p.day));
    const days = Array.from({ length: n }, (_, i) => addDays(from, i)).filter((d) => !have.has(d));
    if (!days.length) { toast('이미 넣은 날이에요'); return; }
    if (isNew) { setNewDays([...newDays, ...days].sort()); setFrom(''); setTo(''); return; }
    const title = stripTags(wish.content).replace(/\s+/g, ' ').trim().slice(0, 60) || '위시';
    setBusy(true); setErr('');
    const { error } = await supabase.from('plans')
      .insert(days.map((day) => ({ couple_id: coupleId, day, title, wish_id: wish.id, created_by: userId })));
    setBusy(false);
    if (error) { planErr(error); return; }
    setFrom(''); setTo('');
    onPlanChanged();
    toast(`${runLabel({ from, to: end }, today)} 캘린더에 넣었어요 📅`);
  }

  // 묶음 빼기: 이 위시만 붙은 일정은 지우고, 다른 위시·장소도 붙은 일정은 이 위시만 뺌
  async function removeRun(r) {
    if (isNew) { setNewDays(newDays.filter((d) => !r.days.includes(d))); return; }
    setBusy(true); setErr('');
    const rows = plans.filter((p) => r.days.includes(p.day));
    for (const p of rows) {
      const links = planLinks(p);
      const shared = links.wishIds.length + links.placeIds.length > 1;
      const rest = links.wishIds.filter((x) => x !== wish.id);
      const { error } = shared
        ? await supabase.from('plans').update({ wish_id: rest[0] || null, wish_ids: rest }).eq('id', p.id)
        : await supabase.from('plans').delete().eq('id', p.id);
      if (error) { setBusy(false); planErr(error); return; }
    }
    setBusy(false);
    onPlanChanged();
    toast('캘린더에서 뺐어요');
  }
  // 해본 날·기간 바꾸기: 시작 날을 끝 날 뒤로 옮기면 끝 날은 비움
  async function changeDone(from, until) {
    const prev = [doneOn, doneUntil];
    const u = until && from && until > from ? until : '';
    setDoneOn(from); setDoneUntil(u);
    const f = { done_on: from || null };
    if (u || doneUntil) f.done_until = u || null; // 기간을 안 쓰면 칸을 안 건드림 (블록 실행 전 DB도 되게)
    if (await patch(f)) toast(u ? '해본 기간을 바꿨어요' : '해본 날을 바꿨어요');
    else { setDoneOn(prev[0]); setDoneUntil(prev[1]); }
  }

  async function save() {
    if (await patch({ content: text.trim() })) onChanged('수정했어요');
  }
  // 메모: 장소 상세처럼 '메모' 제목 줄 오른쪽 '저장' 버튼으로 (창은 그대로 열어 둠)
  async function saveMemo() {
    const v = memo.trim();
    if (await patch({ memo: v || null })) { setMemo(v); setSavedMemo(v); toast('메모를 저장했어요'); }
  }
  async function changePlaces(ids) {
    const added = ids.length > placeIds.length;
    if (await patch({ place_ids: ids })) { setPlaceIds(ids); say(added ? '장소를 연결했어요' : '연결을 해제했어요'); }
  }
  // 새 장소 저장(또는 이미 있던 곳) → 목록 새로고침 → 이 위시에 연결
  async function linkNew(name, id, existed) {
    setAdding(false);
    await onPlaceAdded();
    if (placeIds.includes(id)) { toast(`'${name}'은(는) 이미 연결돼 있어요`); return; }
    const ids = [...placeIds, id];
    if (await patch({ place_ids: ids })) {
      setPlaceIds(ids);
      toast(existed ? `이미 저장된 '${name}'을(를) 연결했어요` : `'${name}' 저장하고 연결했어요 💕`);
    }
  }
  async function changeInsta(urls) {
    if (await patch({ insta_urls: urls })) { setInsta(urls); say('인스타 링크를 저장했어요'); }
  }
  // 새 위시 저장: 글·장소·인스타 → 위시 한 줄, 고른 할 날 → 캘린더 우리 일정. 만든 id를 돌려줌
  async function create() {
    const content = text.trim();
    if (!content) { setErr('하고 싶은 걸 먼저 적어 주세요'); return null; }
    setBusy(true); setErr('');
    const row = { couple_id: coupleId, content };
    if (placeIds.length) row.place_ids = placeIds;
    if (insta.length) row.insta_urls = insta;
    if (memo.trim()) row.memo = memo.trim();
    const { data, error } = await supabase.from('wishes').insert(row).select('id').single();
    if (error) { setBusy(false); setErr(noMemoCol(error) ? MEMO_HINT : error.message); return null; }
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
      <Sheet side title={wish.done ? '해본 위시 ✓' : '위시'} onClose={() => onChanged(null)}
        footer={<button className="btn dark block" onClick={() => setMode('edit')}>✏️ 수정</button>}>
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
            <label>할 날</label>
            <div className="wish-runs">
              {runs.map((r) => <span key={r.from} className="wish-run">📅 {runLabel(r, today)}</span>)}
            </div>
          </div>
        )}
        {/* 이 위시로 상대에게 제안: 날짜 고르고 보내기 → 상대 캘린더 아래에 '좋아·다음에' */}
        {!wish.done && (
          <div className="field">
            {proposed.length > 0 && (
              <div className="wish-runs" style={{ marginBottom: 8 }}>
                {proposed.map((p) => <span key={p.id} className="wish-run proposed">💌 {shortYmd(p.day, today)} 제안 중</span>)}
              </div>
            )}
            {proposeDay === null ? (
              <button className="btn sm block add-new-place" disabled={busy} onClick={() => setProposeDay('')}>💌 이날 하자고 제안하기</button>
            ) : (
              <div className="wish-plan-row">
                <input className="input" type="date" value={proposeDay} min={today} disabled={busy} aria-label="제안할 날"
                  onChange={(e) => setProposeDay(e.target.value)} />
                <button className="btn primary sm" disabled={busy || !proposeDay} onClick={propose}>보내기</button>
                <button className="btn sm" disabled={busy} onClick={() => setProposeDay(null)}>취소</button>
              </div>
            )}
          </div>
        )}
        {wish.done && doneOn && (
          <div className="field wish-done-on">
            <label>✓ 해본 날</label>
            <div className="wish-runs"><span className="wish-run done">✓ {doneRangeLabel(doneOn, doneUntil) || shortYmd(doneOn, today)}</span></div>
          </div>
        )}
        {savedMemo && (
          <div className="field">
            <label>메모</label>
            <div className="wish-memo" role="button" tabIndex={0} onClick={() => setMode('edit')}>{savedMemo}</div>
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
    <Sheet side title={isNew ? '위시 추가' : '위시 수정'} onClose={() => onChanged(null)}
      footer={isNew && (
        <button className="btn primary block" disabled={busy || !text.trim()} onClick={() => createAnd()}>
          {busy ? <span className="spinner" /> : '위시 추가'}
        </button>
      )}>
      {/* 키보드는 칸을 눌렀을 때만 (＋로 창이 열릴 때 저절로 올라오지 않게) */}
      <TagTextarea minRows={2} className="wish-input" value={text} onValue={setText} allTags={allTags}
        placeholder={isNew ? WISH_PLACEHOLDER : undefined} />
      {!isNew && text.trim() !== wish.content && (
        <button className="btn primary block" style={{ marginTop: 8 }} disabled={busy || !text.trim()} onClick={save}>
          {busy ? <span className="spinner" /> : '글 저장'}
        </button>
      )}
      <div style={{ height: 14 }} />
      <PlacePicker places={places} value={placeIds} onChange={changePlaces} disabled={busy} onAddNew={(q) => setAdding({ q })} />
      <div className="field">
        {/* 장소 상세 메모와 같은 모양: 저장 버튼은 '메모' 제목 줄 오른쪽에 (새 위시는 '위시 추가'에서 같이 저장) */}
        <label className="label-row">
          <span>메모</span>
          {!isNew && memo !== savedMemo && (
            <button className="btn dark sm label-btn" disabled={busy} onClick={saveMemo}>저장</button>
          )}
        </label>
        <AutoTextarea minRows={2} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={MEMO_PLACEHOLDER} />
      </div>
      <InstaLinks urls={insta} onSave={changeInsta} busy={busy} />
      {!wish?.done && (
        <div className="field wish-done-on">
          <label htmlFor="wish-plan-day">할 날</label>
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
          <label htmlFor="wish-done-on">✓ 해본 날</label>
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
    setBusy(true);
    const { error } = await supabase.from('wishes').insert({ couple_id: coupleId, content });
    setBusy(false);
    if (error) { toast(error.message); return; }
    setDraft('');
    setView('todo');
    load();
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
    if (w.done) { toast('다시 하고 싶은 것으로 옮겼어요'); return; }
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
  // 하고 싶은 것: 할 날이 정해진 것(임박한 순)을 위로, 나머지는 원래 순서(최근에 적은 순)
  const nextDay = (w) => plans[w.id]?.[0]?.day || '';
  const todo = wishes.filter((w) => !w.done)
    .sort((a, b) => (nextDay(a) && nextDay(b) ? nextDay(a).localeCompare(nextDay(b)) : nextDay(a) ? -1 : nextDay(b) ? 1 : 0));
  // 해본 것은 최근에 해본 순 (날짜 없는 예전 것은 뒤로)
  const done = wishes.filter((w) => w.done)
    .sort((a, b) => (b.done_on || '').localeCompare(a.done_on || ''));
  const today = todayYmd();
  const inView = view === 'todo' ? todo : done;
  // 태그(#여행 등)로 거르기: 지금 보는 목록(하고 싶은 것/해본 것)에서 쓴 태그만 칩으로
  const tagCounts = countTags(inView, (w) => w.content);
  const activeTag = tagCounts.some(([t]) => t === tag) ? tag : 'all';
  const shown = activeTag === 'all' ? inView : inView.filter((w) => extractTags(w.content).includes(activeTag));
  const editing = wishes.find((w) => w.id === editingId);
  // 태그 추천용: 하고 싶은 것·해본 것 전부에서 많이 쓴 순
  const allTags = countTags(wishes, (w) => w.content).map(([t]) => t);
  // 처음엔 PAGE개만, '더보기'로 MORE개씩 더 (끝없이 길어지지 않게). 보기·태그를 바꾸면 처음부터
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => { setLimit(PAGE); }, [view, activeTag]);
  // 위시 탭을 다시 누르면 처음 상태로: 하고 싶은 것 · 태그 전체 · 처음 개수
  // 열린 창(위시·새 위시·티켓)도 닫음
  useAddSignal(resetSignal, () => {
    setView('todo'); setTag('all'); setLimit(PAGE); setTagSheet(false);
    setEditingId(null); setComposing(false); setBookingSheet(null);
  });
  useEffect(() => {
    if (!focusWishId || !loaded) return;
    const w = wishes.find((x) => x.id === focusWishId);
    if (w) { setView(w.done ? 'done' : 'todo'); setEditingId(w.id); }
    onFocused?.();
  }, [focusWishId, loaded, wishes, onFocused]);

  return (
    <div className="screen">
      <div className="topbar">
        {switcher || <h1>위시리스트</h1>}
        {/* 평소엔 하고 싶은 것만, '해본 것' 칩을 켜면 해본 것만 (목록 탭 '다녀온 곳'과 같은 방식) */}
        <div className="wish-filter-row">
          <span className="wish-count">
            {view === 'todo' ? `하고 싶은 것 ${todo.length}` : `해본 것 ${done.length}`}
          </span>
          <button className={`visited-toggle ${view === 'done' ? 'on' : ''}`} aria-pressed={view === 'done'}
            onClick={() => setView(view === 'done' ? 'todo' : 'done')}>
            ✓ 완료 <span className="n">{done.length}</span>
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
        <div className="wish-compose">
          <TagTextarea minRows={2} className="wish-input" value={draft} onValue={setDraft} allTags={allTags}
            placeholder={WISH_PLACEHOLDER} />
          <button className="btn primary block" style={{ marginTop: 8 }} disabled={busy || !draft.trim()} onClick={add}>
            {busy ? <span className="spinner" /> : '위시 추가'}
          </button>
        </div>

        {loaded && shown.length === 0 && (
          <div className="empty">
            <div className="big">{view === 'todo' ? '🌱' : '🏁'}</div>
            {view === 'todo' ? '아직 적은 위시가 없어요' : '아직 해본 위시가 없어요'}
          </div>
        )}

        {shown.slice(0, limit).map((w) => {
          const linked = (w.place_ids || []).map(placeOf).filter(Boolean);
          const instaN = (w.insta_urls || []).length;
          const bks = bookingsOf(w.id);
          return (
            <div key={w.id} className={`wish ${w.done ? 'done' : ''}`}>
              <button className="check" onClick={() => toggle(w)} aria-label={w.done ? '하고 싶은 것으로 되돌리기' : '해봤어요'}>
                {w.done ? '✓' : ''}
              </button>
              {/* 한 줄 카드: 내용은 한 줄로 자르고, 붙은 장소·티켓·인스타는 개수만. 누르면 자세히(수정 창) */}
              <button className="body wish-line" onClick={() => setEditingId(w.id)}>
                {(() => {
                  // 태그는 2개까지, 넘으면 '+n'
                  const ts = extractTags(w.content);
                  return <>
                    {ts.slice(0, 2).map((t) => <span key={t} className="wish-tag">#{t}</span>)}
                    {ts.length > 2 && <span className="wish-tag more">+{ts.length - 2}</span>}
                  </>;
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
                {!w.done && plans[w.id]?.length > 0 && (() => {
                  const rs = dayRuns(plans[w.id].map((p) => p.day));
                  return <span className="wish-plan-date">📅 {runLabel(rs[0], today)}{rs.length > 1 ? ` 외 ${rs.length - 1}` : ''}</span>;
                })()}
              </button>
            </div>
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
        <EditSheet key="wish-new" isNew allTags={allTags} places={places} toast={toast} onOpenPlace={onOpenPlace}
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
