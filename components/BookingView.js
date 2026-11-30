'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { THEMES } from '@/lib/places';
import { todayYmd } from '@/lib/dday';
import { KINDS, KIND_KEYS, bookingStatus, badgeText, formatRange, groupBookings } from '@/lib/booking';
import Sheet from './Sheet';
import PlacePicker from './PlacePicker';
import AutoTextarea from './AutoTextarea';

const EMPTY = { kind: 'etc', title: '', starts_on: '', ends_on: '', start_time: '', code: '', url: '', memo: '', place_ids: [], wish_id: null };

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
  const line = (w?.content || '').split(/\r?\n/)[0].trim();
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
            ✍️ {wishTitle(current)}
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
              <div><div className="name">{w.done ? '✓ ' : '✍️ '}{wishTitle(w)}</div></div>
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
    place_ids: booking?.place_ids || [], wish_id: booking?.wish_id || null }));
  const [multi, setMulti] = useState(!!booking?.ends_on && booking.ends_on !== booking.starts_on);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const ready = f.title.trim() && f.starts_on && (!multi || !f.ends_on || f.ends_on >= f.starts_on);

  async function save() {
    if (f.url.trim() && !safeUrl(f.url.trim())) { setErr('링크는 https:// 로 시작하는 주소만 넣을 수 있어요'); return; }
    setBusy(true); setErr('');
    const row = {
      kind: f.kind, title: f.title.trim(), starts_on: f.starts_on,
      ends_on: multi && f.ends_on ? f.ends_on : null,
      start_time: f.start_time || null,
      code: f.code.trim() || null, url: f.url.trim() || null, memo: f.memo.trim() || null,
      place_ids: f.place_ids || [],
      wish_id: f.wish_id || null,
    };
    const { error } = editing
      ? await supabase.from('bookings').update(row).eq('id', booking.id)
      : await supabase.from('bookings').insert({ ...row, couple_id: coupleId });
    setBusy(false);
    if (error) {
      setErr(/relation .*bookings|could not find the table/i.test(error.message)
        ? 'DB에 bookings 테이블이 아직 없어요. schema.sql 맨 아래 블록을 실행해 주세요' : error.message);
      return;
    }
    onSaved(editing ? '수정했어요' : '예약을 등록했어요 🎫');
  }

  async function remove() {
    if (!confirm(`'${booking.title}' 예약을 지울까요?`)) return;
    setBusy(true);
    const { error } = await supabase.from('bookings').delete().eq('id', booking.id);
    setBusy(false);
    if (error) setErr(error.message); else onSaved('지웠어요');
  }

  return (
    <Sheet title={editing ? '예약 수정' : '예약 등록'} onClose={onClose}>
      <div className="field">
        <label>종류</label>
        <div className="theme-pick kind-pick">
          {KIND_KEYS.map((k) => (
            <button key={k} className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k })}>
              <span className="e">{KINDS[k].emoji}</span>{KINDS[k].label}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>제목</label>
        <input className="input" placeholder="예: 뮤지컬 위키드, 제주 숙소, KTX 부산행" value={f.title} onChange={set('title')} />
      </div>
      <div className="field">
        <label>날짜</label>
        <div className="seg" style={{ marginBottom: 8 }}>
          <button className={!multi ? 'on' : ''} onClick={() => setMulti(false)}>하루</button>
          <button className={multi ? 'on' : ''} onClick={() => setMulti(true)}>기간 (며칠)</button>
        </div>
        <div className="row">
          <input className="input" type="date" value={f.starts_on} onChange={set('starts_on')} aria-label="시작일" />
          {multi && <input className="input" type="date" min={f.starts_on || undefined} value={f.ends_on} onChange={set('ends_on')} aria-label="종료일" />}
        </div>
        {multi && f.ends_on && f.starts_on && f.ends_on < f.starts_on && <p className="hint" style={{ color: '#e5484d' }}>끝나는 날이 시작일보다 앞이에요</p>}
        <input className="input" style={{ marginTop: 8 }} type="time" value={f.start_time} onChange={set('start_time')} aria-label="시간 (선택)" />
        <p className="hint">시간은 선택이에요 (공연 시작, 체크인, 출발 시각 등)</p>
      </div>
      <div className="field">
        <label>예약번호 (선택)</label>
        <input className="input" placeholder="예: AB12345" value={f.code} onChange={set('code')} />
      </div>
      <div className="field">
        <label>예약 확인 링크 (선택)</label>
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

  async function copy(e) {
    e.stopPropagation();
    try { await navigator.clipboard.writeText(b.code); toast('예약번호를 복사했어요'); } catch { toast(b.code); }
  }

  return (
    <div className={`booking ${st?.phase || ''}`} onClick={() => onOpen(b)} role="button" tabIndex={0}>
      <div className="em">{k.emoji}</div>
      <div className="body">
        <div className="title">{b.title}</div>
        <div className="meta">{formatRange(b)}</div>
        {(b.code || url || linked.length > 0 || wish) && (
          <div className="wish-tags">
            {wish && <span className="place-chip wish-link">✍️ {wishTitle(wish)}</span>}
            {b.code && <button className="place-chip mono" onClick={copy}>#{b.code} 복사</button>}
            {url && <a className="place-chip" href={url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>🔗 예약 확인</a>}
            {linked.map((p) => (
              <button key={p.id} className="place-chip" onClick={(e) => { e.stopPropagation(); onOpenPlace(p); }}>
                {(THEMES[p.theme] || THEMES.etc).emoji} {p.name}
              </button>
            ))}
          </div>
        )}
        {b.memo && <div className="memo">{b.memo}</div>}
      </div>
      <span className={`dbadge ${st?.phase || ''} ${st?.phase === 'upcoming' && st.dLeft <= 3 ? 'soon' : ''}`}>{badgeText(st)}</span>
    </div>
  );
}

export default function BookingView({ coupleId, bookings, loaded, places, onReload, onOpenPlace, toast, switcher }) {
  const [sheet, setSheet] = useState(null); // null | {} (새로) | booking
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
        <button className="btn primary block" style={{ margin: '6px 0 6px' }} onClick={() => setSheet({})}>＋ 예약 등록</button>
        <p className="hint" style={{ marginBottom: 6 }}>다가오는 예약은 지도 화면 위쪽에도 떠요</p>

        {loaded && bookings.length === 0 && (
          <div className="empty"><div className="big">🎫</div>공연 티켓, 숙소, 기차표처럼<br />날짜가 정해진 예약을 적어 두세요</div>
        )}

        {g.ongoing.length > 0 && <div className="group-title"><span>🟢 진행 중</span><span>{g.ongoing.length}</span></div>}
        {g.ongoing.map((b) => <Card key={b.id} b={b} {...cardProps} />)}

        {g.upcoming.length > 0 && <div className="group-title"><span>⏳ 다가오는 예약</span><span>{g.upcoming.length}</span></div>}
        {g.upcoming.map((b) => <Card key={b.id} b={b} {...cardProps} />)}

        {g.past.length > 0 && (
          <button className="group-title past-toggle" onClick={() => setShowPast(!showPast)}>
            <span>지난 예약 {showPast ? '▲' : '▼'}</span><span>{g.past.length}</span>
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
