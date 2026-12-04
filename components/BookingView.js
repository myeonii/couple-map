'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { todayYmd } from '@/lib/dday';
import { KINDS, KIND_KEYS, bookingStatus, badgeText, formatRange, groupBookings, modeOf, defaultModeOf } from '@/lib/booking';
import Sheet from './Sheet';
import ThemeIcon from './ThemeIcon';
import PlacePicker from './PlacePicker';
import AutoTextarea from './AutoTextarea';
import useAddSignal from './useAddSignal';
import { wishLine } from '@/lib/tags';
import WishIcon from './WishIcon';

const EMPTY = { mode: 'until', used: false, kind: 'voucher', title: '', starts_on: '', ends_on: '', start_time: '', code: '', url: '', memo: '', place_ids: [], wish_id: null };

function safeUrl(u) {
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; }
}

// 위시 목록 (id, content, done) — 예약 시트·카드에서 씀
export function useWishTitles(deps = []) {
  const [wishes, setWishes] = useState([]);
  useEffect(() => {
    supabase.from('wishes').select('id, content, done').order('created_at', { ascending: false })
      .then(({ data }) => setWishes(data || []));
    /* eslint-disable-next-line */
  }, deps);
  return wishes;
}

export const wishTitle = (w) => {
  const line = wishLine((w?.content || '').split(/\r?\n/)[0]); // #태그는 빼고
  return line.length > 24 ? `${line.slice(0, 24)}…` : line;
};

function WishPicker({ wishes, value, onChange, disabled }) {
  const [q, setQ] = useState('');
  const current = wishes.find((w) => w.id === value);
  const query = q.trim().toLowerCase();
  const matches = query
    ? wishes.filter((w) => w.content.toLowerCase().includes(query)).sort((a, z) => a.done - z.done).slice(0, 6)
    : [];
  return (
    <div className="field">
      <label>연결된 위시 (선택)</label>
      {current ? (
        <div className="wish-tags" style={{ margin: 0 }}>
          <span className="place-chip wish-link">
            <WishIcon w={current} /> {wishTitle(current)}
            <button className="chip-x" disabled={disabled} aria-label="위시 연결 해제" onClick={() => onChange(null)}>✕</button>
          </span>
        </div>
      ) : wishes.length === 0 ? (
        <p className="hint" style={{ margin: 0 }}>적어 둔 위시가 아직 없어요</p>
      ) : (
        <>
          <input className="input" placeholder="위시 내용으로 찾기 (예: 제주)" value={q} onChange={(e) => setQ(e.target.value)} />
          {matches.map((w) => (
            <button key={w.id} className="cand" style={{ marginTop: 8 }} disabled={disabled} onClick={() => { onChange(w.id); setQ(''); }}>
              <div><div className="name"><WishIcon w={w} /> {wishTitle(w)}</div></div>
            </button>
          ))}
          {query && matches.length === 0 && <p className="hint">맞는 위시가 없어요</p>}
        </>
      )}
    </div>
  );
}

// booking: 수정할 예약(id 있음) 또는 미리 채울 값(id 없음, 예: { wish_id })
export function BookingSheet({ coupleId, booking, places, onClose, onSaved }) {
  const wishes = useWishTitles();
  const editing = !!booking?.id;
  // DB의 null은 입력칸에 맞게 '' 로 (null.trim() 방지)
  const [f, setF] = useState(() => ({ ...EMPTY, ...(booking || {}),
    ends_on: booking?.ends_on || '', start_time: booking?.start_time ? String(booking.start_time).slice(0, 5) : '',
    code: booking?.code || '', url: booking?.url || '', memo: booking?.memo || '',
    starts_on: booking?.starts_on || (booking?.id ? '' : todayYmd()), mode: booking?.id ? modeOf(booking) : (booking?.mode || 'until'),
    place_ids: booking?.place_ids || [], wish_id: booking?.wish_id || null }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [modeTouched, setModeTouched] = useState(editing); // 방식을 직접 골랐으면 종류를 바꿔도 안 건드림
  // 정해진 날: 위시 '할 날'과 같은 [하루|기간]. 끝나는 날이 이미 있으면 '기간'으로 열림
  const [range, setRange] = useState(!!booking?.ends_on && booking?.mode === 'date');
  // 유효기간 → 정해진 날로 바꿀 때 만료일이 남아 있으면 '기간'으로 보여 줌 (끝나는 날이 숨은 채 저장되지 않게)
  useEffect(() => { if (f.mode === 'date' && f.ends_on) setRange(true); /* eslint-disable-next-line */ }, [f.mode]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const until = f.mode === 'until';
  // 유효기간 티켓은 만료일을 비우면 '만료 없음' (멤버십·평생 이용권 등)
  const ends = f.ends_on;
  const badOrder = f.starts_on && ends && ends < f.starts_on;
  const ready = f.title.trim() && (until || f.starts_on) && !badOrder;
  const preview = f;

  async function save() {
    if (f.url.trim() && !safeUrl(f.url.trim())) { setErr('링크는 https:// 로 시작하는 주소만 넣을 수 있어요'); return; }
    setBusy(true); setErr('');
    const row = {
      mode: f.mode, used: !!f.used, kind: f.kind, title: f.title.trim(),
      starts_on: f.starts_on || null, ends_on: ends || null,
      start_time: until ? null : f.start_time || null,
      code: f.code.trim() || null, url: f.url.trim() || null, memo: f.memo.trim() || null,
      place_ids: f.place_ids || [],
      wish_id: f.wish_id || null,
    };
    const { error } = editing
      ? await supabase.from('bookings').update(row).eq('id', booking.id)
      : await supabase.from('bookings').insert({ ...row, couple_id: coupleId });
    setBusy(false);
    if (error) {
      setErr(/bookings_mode_check/i.test(error.message) && until && !ends
        ? "만료일 없이 저장하려면 schema.sql 맨 아래 '티켓 만료 없음' 블록을 실행해 주세요"
        : /relation .*bookings|could not find the table|column .*(mode|used)|bookings_kind_check|starts_on/i.test(error.message)
          ? 'DB 설정이 아직 안 됐어요. schema.sql 아래쪽 예약·티켓 블록을 실행해 주세요' : error.message);
      return;
    }
    onSaved(editing ? '수정했어요' : '티켓을 등록했어요 🎫');
  }

  async function toggleUsed() {
    setBusy(true);
    const { error } = await supabase.from('bookings').update({ used: !booking.used }).eq('id', booking.id);
    setBusy(false);
    if (error) setErr(error.message); else onSaved(booking.used ? '다시 쓸 수 있는 티켓으로 돌렸어요' : '사용 완료로 표시했어요 ✅');
  }

  async function remove() {
    if (!confirm(`'${booking.title}'을(를) 지울까요?`)) return;
    setBusy(true);
    const { error } = await supabase.from('bookings').delete().eq('id', booking.id);
    setBusy(false);
    if (error) setErr(error.message); else onSaved('지웠어요');
  }

  return (
    <Sheet title={editing ? '티켓 수정' : '티켓 등록'} onClose={onClose}>
      <div className="field">
        <label>종류</label>
        <div className="theme-pick kind-pick">
          {KIND_KEYS.map((k) => (
            // 종류를 고르면 방식(유효기간/정해진 날)도 맞춰 줌. 직접 바꿨으면 그대로 둠
            <button key={k} className={f.kind === k ? 'on' : ''}
              onClick={() => setF({ ...f, kind: k, mode: modeTouched ? f.mode : defaultModeOf(k) })}>
              <span className="e">{KINDS[k].emoji}</span>{KINDS[k].label}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>제목</label>
        <input className="input" placeholder={until ? '예: 에버랜드 자유이용권, 스타벅스 기프티콘' : '예: 뮤지컬 위키드, KTX 부산행'} value={f.title} onChange={set('title')} />
      </div>
      <div className="field">
        <label>쓸 날</label>
        <div className="seg" style={{ marginBottom: 10 }}>
          <button className={until ? 'on' : ''} onClick={() => { setModeTouched(true); setF({ ...f, mode: 'until' }); }}>기간 안에 아무 때나</button>
          <button className={!until ? 'on' : ''} onClick={() => { setModeTouched(true); setF({ ...f, mode: 'date' }); }}>정해진 날</button>
        </div>
        {until ? (
          <>
            <label className="date-single" style={{ marginTop: 0 }}>
              <span>시작일</span>
              <input className="input" type="date" value={f.starts_on} onChange={set('starts_on')} />
            </label>
            <label className="date-single">
              <span>만료일 (비워 두면 만료 없음)</span>
              <div className="date-with-x">
                <input className="input" type="date" min={f.starts_on || undefined} value={f.ends_on} onChange={set('ends_on')} />
                {f.ends_on && <button className="btn sm" onClick={(e) => { e.preventDefault(); setF({ ...f, ends_on: '' }); }}>지우기</button>}
              </div>
            </label>
          </>
        ) : (
          <>
            {/* 위시 '할 날'과 같은 모양: 작은 [하루|기간] + '시작 ~ 끝' 한 줄 (숙소·여행은 기간) */}
            <div className="seg wish-run-mode">
              <button className={!range ? 'on' : ''} onClick={() => { setRange(false); setF({ ...f, ends_on: '' }); }}>하루</button>
              <button className={range ? 'on' : ''} onClick={() => setRange(true)}>기간</button>
            </div>
            <div className="wish-plan-row">
              <input className="input" type="date" value={f.starts_on} aria-label={range ? '시작하는 날' : '날짜'}
                onChange={(e) => setF({ ...f, starts_on: e.target.value, ends_on: f.ends_on && f.ends_on < e.target.value ? '' : f.ends_on })} />
              {range && <>
                <span className="wish-run-tilde">~</span>
                <input className="input" type="date" min={f.starts_on || undefined} value={f.ends_on} aria-label="끝나는 날" onChange={set('ends_on')} />
              </>}
            </div>
            <label className="date-single">
              <span>시간 (선택)</span>
              <input className="input" type="time" value={f.start_time} onChange={set('start_time')} />
            </label>
          </>
        )}
        {badOrder && <p className="hint" style={{ color: '#e5484d' }}>끝나는 날이 시작일보다 앞이에요</p>}
        {/* 고른 날짜를 글로 한 번 더 보여줌 */}
        {!badOrder && formatRange(preview) && (
          <p className="date-preview">
            {formatRange(preview)}
            {(() => { const t = badgeText(bookingStatus(preview, todayYmd())); return t && t !== '만료 없음' ? ` · ${t}` : ''; })()}
          </p>
        )}
      </div>
      <div className="field">
        <label>{until ? '쿠폰·바코드 번호 (선택)' : '예약번호 (선택)'}</label>
        <input className="input" placeholder="예: AB12345" value={f.code} onChange={set('code')} />
      </div>
      <div className="field">
        <label>{until ? '티켓 링크 (선택)' : '예약 확인 링크 (선택)'}</label>
        <input className="input" inputMode="url" placeholder="https://" value={f.url} onChange={set('url')} />
      </div>
      <WishPicker wishes={wishes} value={f.wish_id} disabled={busy} onChange={(id) => setF({ ...f, wish_id: id })} />
      <PlacePicker places={places} value={f.place_ids || []} disabled={busy}
        onChange={(ids) => setF({ ...f, place_ids: ids })} />
      <div className="field">
        <label>메모 (선택)</label>
        <AutoTextarea minRows={4} placeholder="좌석, 준비물, 입장 시간, 환불 규정 등" value={f.memo} onChange={set('memo')} />
      </div>
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" disabled={!ready || busy} onClick={save}>
        {busy ? <span className="spinner" /> : editing ? '저장' : '등록'}
      </button>
      {editing && (
        <button className={`btn block ${booking.used ? '' : 'dark'}`} style={{ marginTop: 8 }} disabled={busy} onClick={toggleUsed}>
          {booking.used ? '↩︎ 아직 안 썼어요' : '✅ 사용 완료'}
        </button>
      )}
      {editing && <button className="btn block danger" style={{ marginTop: 8 }} disabled={busy} onClick={remove}>삭제</button>}
    </Sheet>
  );
}


function Card({ b, today, places, wishes, onOpen, onOpenPlace, toast }) {
  const k = KINDS[b.kind] || KINDS.etc;
  const st = bookingStatus(b, today);
  const linked = (b.place_ids || []).map((id) => places.find((p) => p.id === id)).filter(Boolean);
  const wish = b.wish_id && wishes.find((w) => w.id === b.wish_id);
  const url = b.url && safeUrl(b.url);

  // 카드엔 연결된 위시만. 번호·링크·장소·메모는 '더보기'로 펼쳐야 보임
  const [open, setOpen] = useState(false);
  const hasMore = !!(b.code || url || linked.length > 0 || b.memo);
  async function copy(e) {
    e.stopPropagation();
    try { await navigator.clipboard.writeText(b.code); toast('번호를 복사했어요'); } catch { toast(b.code); }
  }

  return (
    <div className={`booking ${st?.phase || ''}`} onClick={() => onOpen(b)} role="button" tabIndex={0}>
      <div className="em">{k.emoji}</div>
      <div className="body">
        <div className="title">{b.title}</div>
        <div className="meta">{formatRange(b)}</div>
        {(wish || hasMore) && (
          <div className="wish-tags">
            {wish && <span className="place-chip wish-link"><WishIcon w={wish} /> {wishTitle(wish)}</span>}
            {hasMore && (
              <button className="booking-more" onClick={(e) => { e.stopPropagation(); setOpen(!open); }} aria-expanded={open}>
                {open ? '접기 ▴' : '더보기 ▾'}
              </button>
            )}
          </div>
        )}
        {open && (
          <div className="booking-extra">
            {(b.code || url || linked.length > 0) && (
              <div className="wish-tags">
                {b.code && <button className="place-chip mono" onClick={copy}>#{b.code} 복사</button>}
                {url && <a className="place-chip" href={url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>🔗 열기</a>}
                {linked.map((p) => (
                  <button key={p.id} className="place-chip" onClick={(e) => { e.stopPropagation(); onOpenPlace(p); }}>
                    <ThemeIcon theme={p.theme} size={14} /> {p.name}
                  </button>
                ))}
              </div>
            )}
            {b.memo && <div className="memo">{b.memo}</div>}
          </div>
        )}
      </div>
      <span className={`dbadge ${st?.phase || ''} ${st?.urgent ? 'soon' : ''}`}>{badgeText(st)}</span>
    </div>
  );
}

export default function BookingView({ coupleId, bookings, loaded, places, onReload, onOpenPlace, toast, switcher, addSignal }) {
  const [sheet, setSheet] = useState(null); // null | {} (새로) | booking
  useAddSignal(addSignal, () => setSheet({})); // 하단 ＋ → 티켓 등록
  const [showPast, setShowPast] = useState(false);
  const today = todayYmd();
  const g = groupBookings(bookings, today);
  const wishes = useWishTitles([bookings]);
  const cardProps = { today, places, wishes, onOpen: setSheet, onOpenPlace, toast };

  return (
    <div className="screen">
      <div className="topbar">
        {switcher}
      </div>
      <div className="list">
        <button className="btn primary block" style={{ margin: '6px 0 6px' }} onClick={() => setSheet({})}>＋ 티켓 등록</button>

        {loaded && bookings.length === 0 && (
          <div className="empty"><div className="big">🎫</div>이용권·기프티콘의 유효기간이나<br />공연·기차 예약 날짜를 적어 두세요</div>
        )}

        {g.ongoing.length > 0 && <div className="group-title"><span>🟢 지금 쓸 수 있어요</span><span>{g.ongoing.length}</span></div>}
        {g.ongoing.map((b) => <Card key={b.id} b={b} {...cardProps} />)}

        {g.upcoming.length > 0 && <div className="group-title"><span>⏳ 곧 시작</span><span>{g.upcoming.length}</span></div>}
        {g.upcoming.map((b) => <Card key={b.id} b={b} {...cardProps} />)}

        {g.past.length > 0 && (
          <button className="group-title past-toggle" onClick={() => setShowPast(!showPast)}>
            <span>사용함 · 만료 · 지난 것 {showPast ? '▲' : '▼'}</span><span>{g.past.length}</span>
          </button>
        )}
        {showPast && g.past.map((b) => <Card key={b.id} b={b} {...cardProps} />)}
      </div>

      {sheet && (
        <BookingSheet key={sheet.id || 'new'} coupleId={coupleId} booking={sheet} places={places}
          onClose={() => setSheet(null)}
          onSaved={(m) => { setSheet(null); onReload(); toast(m); }} />
      )}
    </div>
  );
}
