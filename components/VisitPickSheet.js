'use client';
import { useEffect, useState } from 'react';
import Sheet from './Sheet';
import ThemeIcon from './ThemeIcon';
import TabIcon from './TabIcon';
import { THEMES, searchPlaces, distanceKm, formatDistance } from '@/lib/places';
import { todayYmd } from '@/lib/dday';
import { wishLine } from '@/lib/tags';
import { saveLastPos, readLastPos } from './lastPos';
import AutoTextarea from './AutoTextarea';
import { supabase } from '@/lib/supabase';
import './VisitPickSheet.css';

const QUICK = 6; // 검색 전에 보여 줄 '내 근처 저장한 곳' 수
const DATE_HINT = "만난 날 DB 설정이 아직 안 됐어요. schema.sql 맨 아래 '캘린더 데이트 날' 블록을 실행해 주세요";

// 추억 탭 ＋: 추억 남기기 — [다녀온 곳 | 해본 위시 | 만난 날]
// - 다녀온 곳: 저장한 곳에서 찾아 고르면 방문 기록 창(onPick). 없으면 새로 검색해서 추가(onAddNew) → 저장 뒤 방문 기록 창
// - 해본 위시: 하고 싶은 것에서 골라 '해봤어요'(날짜와 함께), 없으면 해본 걸로 새로 적기
// - 만난 날: 날짜 + 한 줄(예: 배달 시켜 먹음) → 캘린더 하트(데이트 날)로
// onSaved(메시지): 위시·만난 날을 저장했을 때 (추억을 다시 읽음)
export default function VisitPickSheet({ places, coupleId, userId, onPick, onAddNew, onSaved, onClose }) {
  const [mode, setMode] = useState('place');
  return (
    <Sheet side title="추억 남기기" onClose={onClose}>
      <div className="seg vpick-seg">
        {[['place', '📍 다녀온 곳'], ['wish', '✨ 해본 위시'], ['date', '💕 만난 날']].map(([k, l]) => (
          <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>
        ))}
      </div>
      {mode === 'place' && <PlacePart places={places} onPick={onPick} onAddNew={onAddNew} />}
      {mode === 'wish' && <WishPart coupleId={coupleId} onSaved={onSaved} />}
      {mode === 'date' && <DatePart coupleId={coupleId} userId={userId} onSaved={onSaved} />}
    </Sheet>
  );
}

function PlacePart({ places, onPick, onAddNew }) {
  const [q, setQ] = useState('');
  const query = q.trim();
  // 검색 전엔 지금 있는 곳 근처의 저장한 곳, 가까운 순 (방금 다녀온 곳을 바로 고르게)
  // 위치를 못 받으면(권한 거절·https 아닌 주소 등) 마지막으로 받은 위치 기준, 그것도 없으면 최근에 담은 곳
  const [me, setMe] = useState(null);      // { lat, lng }
  const [stale, setStale] = useState(false); // 마지막으로 받은 위치를 쓰는 중
  const [locFail, setLocFail] = useState(false);
  useEffect(() => {
    const fallback = () => {
      const last = readLastPos();
      if (last) { setMe(last); setStale(true); } else setLocFail(true);
    };
    if (!navigator.geolocation) { fallback(); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setMe(p); setStale(false);
        saveLastPos(p);
      },
      fallback,
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    );
  }, []);
  const near = me
    ? places.filter((p) => p.lat != null).map((p) => ({ p, km: distanceKm(me.lat, me.lng, p.lat, p.lng) }))
      .sort((a, b) => a.km - b.km).slice(0, QUICK)
    : null;
  const list = query
    ? searchPlaces(places, query).slice(0, 8).map((p) => ({ p }))
    : near || (locFail ? places.slice(0, QUICK).map((p) => ({ p })) : []); // places는 최근에 담은 순
  const label = query ? '저장한 곳에서 찾았어요'
    : near ? (stale ? '가까운 순 (마지막으로 받은 위치 기준)' : '지금 내 근처 저장한 곳 · 가까운 순')
      : locFail ? '최근에 담은 곳 (위치를 못 받았어요)' : '내 위치 찾는 중…';

  return (
    <>
      {/* ＋로 연 창은 키보드를 저절로 올리지 않음 (위시 ＋와 같게) */}
      <input className="input" type="search" enterKeyHint="search" placeholder="어디 다녀왔어요? 이름으로 찾기"
        value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="vpick-label">{label}</div>
      {list.map(({ p, km }) => (
        <button key={p.id} className="cand vpick-row" onClick={() => onPick(p)}>
          <span className="vpick-em" style={{ background: (THEMES[p.theme] || THEMES.etc).color + '22' }}><ThemeIcon theme={p.theme} size={16} /></span>
          <span className="vpick-body">
            <span className="vpick-name">{p.name}</span>
            <span className="vpick-meta">{km != null && <b className="vpick-km">{formatDistance(km)} </b>}{p.status === 'visited' ? `✓ 다녀옴${p.visit_count > 1 ? ` · ${p.visit_count}번` : ''} · ` : ''}{p.address || '위치 없음'}</span>
          </span>
        </button>
      ))}
      {query && list.length === 0 && <p className="hint">저장한 곳 중엔 없어요</p>}
      {query ? (
        <button className="btn block vpick-new" onClick={() => onAddNew(query)}>🔎 &lsquo;{query}&rsquo; 새로 검색해서 추가</button>
      ) : (
        <button className="btn block vpick-new" onClick={() => onAddNew('')}>＋ 저장 안 한 곳 새로 추가</button>
      )}
    </>
  );
}

// 날짜 고르기 (오늘까지만)
function DayField({ label, value, onChange }) {
  const today = todayYmd();
  return (
    <div className="field">
      <label>{label}</label>
      <input className="input" type="date" value={value} max={today} onChange={(e) => onChange(e.target.value || today)} />
    </div>
  );
}

const oneLine = wishLine; // #태그는 빼고 한 줄로

function WishPart({ coupleId, onSaved }) {
  const [todo, setTodo] = useState(null); // 아직 안 한 위시 (최근에 적은 순)
  const [q, setQ] = useState('');
  const [day, setDay] = useState(todayYmd());
  const [range, setRange] = useState(false); // 여행처럼 며칠에 걸쳐 해봤으면 기간
  const [until, setUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    supabase.from('wishes').select('id, content, place_ids').eq('done', false).order('created_at', { ascending: false })
      .then(({ data }) => setTodo(data || []));
  }, []);
  const query = q.trim().toLowerCase().replace(/\s+/g, '');
  const list = (todo || []).filter((w) => !query || oneLine(w.content).toLowerCase().replace(/\s+/g, '').includes(query)).slice(0, 8);

  // 해본 날 칸(done_on)이 아직 없는 DB면 날짜 없이. 기간 칸(done_until)이 없으면 시작 날만 + 안내
  const end = range && until > day ? until : null;
  let noUntil = false; // 기간 칸이 없어 시작 날로만 남겼으면 알림에 덧붙임
  const tail = () => (noUntil ? " (기간은 schema.sql 맨 아래 '위시 해본 기간' 블록 실행 뒤에 남아요)" : '');
  async function run(fn) {
    setBusy(true); setErr('');
    const f = { done: true, done_on: day };
    if (end) f.done_until = end;
    let { error } = await fn(f);
    if (error && /done_until/.test(error.message)) {
      ({ error } = await fn({ done: true, done_on: day }));
      noUntil = !error;
    }
    if (error && /done_on/.test(error.message)) ({ error } = await fn({ done: true }));
    setBusy(false);
    if (error) { setErr(error.message); return false; }
    return true;
  }
  const markDone = async (w) => {
    // 붙인 장소가 있으면 page가 그곳들 방문 기록 창을 차례로 띄움 (그날 날짜로)
    if (await run((f) => supabase.from('wishes').update(f).eq('id', w.id))) {
      onSaved(`'${short(oneLine(w.content))}' 해봤어요 ✨${tail()}`, w.place_ids?.length ? { placeIds: w.place_ids, day } : null);
    }
  };
  const addDone = async () => {
    const content = q.trim();
    if (await run((f) => supabase.from('wishes').insert({ couple_id: coupleId, content, ...f }))) onSaved(`'${short(content)}' 해봤어요 ✨${tail()}`);
  };

  return (
    <>
      <div className="field">
        <label>언제 해봤어요?</label>
        {/* 여행처럼 며칠이면 '기간' (추억 타임라인엔 첫날에 한 줄) */}
        <div className="seg wish-run-mode">
          <button className={!range ? 'on' : ''} onClick={() => setRange(false)}>하루</button>
          <button className={range ? 'on' : ''} onClick={() => setRange(true)}>기간</button>
        </div>
        <div className="wish-plan-row">
          <input className="input" type="date" value={day} max={todayYmd()} onChange={(e) => setDay(e.target.value || todayYmd())} aria-label="해본 날" />
          {range && <>
            <span className="wish-run-tilde">~</span>
            <input className="input" type="date" value={until} min={day} max={todayYmd()} onChange={(e) => setUntil(e.target.value)} aria-label="끝난 날" />
          </>}
        </div>
      </div>
      <input className="input" type="search" placeholder="하고 싶은 것에서 찾기 · 없으면 새로 적기"
        value={q} onChange={(e) => setQ(e.target.value)} disabled={busy} />
      <div className="vpick-label">{todo === null ? '불러오는 중…' : query ? '하고 싶은 것에서 찾았어요' : '하고 싶은 것 (누르면 해봤어요)'}</div>
      {list.map((w) => (
        <button key={w.id} className="cand vpick-row" disabled={busy} onClick={() => markDone(w)}>
          <span className="vpick-em vpick-em-wish"><TabIcon name="badge" /></span>
          <span className="vpick-body"><span className="vpick-name">{oneLine(w.content)}</span></span>
        </button>
      ))}
      {todo && !query && todo.length === 0 && <p className="hint">하고 싶은 것이 비어 있어요. 위에 적어서 바로 남겨도 돼요</p>}
      {q.trim() && (
        <button className="btn block vpick-new" disabled={busy} onClick={addDone}>✨ &lsquo;{short(q.trim())}&rsquo; 해본 걸로 새로 남기기</button>
      )}
      {err && <div className="error">{err}</div>}
    </>
  );
}

function DatePart({ coupleId, userId, onSaved }) {
  const [day, setDay] = useState(todayYmd());
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function save() {
    setBusy(true); setErr('');
    const t = title.trim().slice(0, 500);
    // 그날 하트가 없으면 새로 (하루에 하트는 하나). 적은 내용은 캘린더 그날 메모(day_memos)로
    const { data: had, error: e1 } = await supabase.from('plans').select('id').eq('day', day).eq('is_date', true).limit(1);
    if (e1) { setBusy(false); setErr(/is_date/.test(e1.message) ? DATE_HINT : e1.message); return; }
    if (!had?.length) {
      const { error } = await supabase.from('plans').insert({ couple_id: coupleId, day, title: '데이트', is_date: true, created_by: userId });
      if (error) { setBusy(false); setErr(/is_date/.test(error.message) ? DATE_HINT : error.message); return; }
    }
    if (t) {
      // 그날 캘린더 메모가 이미 있으면 덮어쓰지 않고 아래에 이어 붙임
      const { data: old } = await supabase.from('day_memos').select('memo').eq('day', day).maybeSingle();
      const memo = old?.memo && !old.memo.includes(t) ? `${old.memo}\n${t}`.slice(0, 500) : t;
      const { error } = await supabase.from('day_memos')
        .upsert({ couple_id: coupleId, day, memo, updated_by: userId, updated_at: new Date().toISOString() });
      // 메모 테이블이 아직 없으면 예전처럼 하트 제목에 (60자까지)
      if (error && /day_memos/.test(error.message)) {
        await supabase.from('plans').update({ title: t.slice(0, 60) }).eq('day', day).eq('is_date', true);
      } else if (error) { setBusy(false); setErr(error.message); return; }
    }
    // 오늘을 만난 날로 찍었으면 홈 '다음 데이트'도 다시 맞춤 (오늘 이후 가장 가까운 하트)
    if (!had?.length && day === todayYmd()) {
      const { data } = await supabase.from('plans').select('day').eq('is_date', true).gte('day', day).order('day').limit(1);
      await supabase.from('couples').update({ next_date: data?.[0]?.day || null }).eq('id', coupleId);
    }
    setBusy(false);
    onSaved(had?.length ? (t ? '그날 메모를 남겼어요 📝' : '이미 만난 날이에요 💕') : '만난 날로 남겼어요 💕');
  }

  return (
    <>
      <DayField label="언제 만났어요?" value={day} onChange={setDay} />
      <div className="field">
        <label>📝 메모 <span style={{ fontWeight: 400 }}>· 안 적어도 돼요</span></label>
        <AutoTextarea minRows={2} maxLength={500} placeholder="예: 집에서 배달 시켜 먹고 영화 봤어요" value={title}
          onChange={(e) => setTitle(e.target.value)} disabled={busy} />
      </div>
      <p className="hint">캘린더 그날에 하트(데이트 날)가 찍히고, 메모는 그날 캘린더 메모로 들어가요</p>
      <button className="btn primary block" disabled={busy} onClick={save}>{busy ? <span className="spinner" /> : '💕 만난 날로 남기기'}</button>
      {err && <div className="error">{err}</div>}
    </>
  );
}

const short = (s, n = 20) => (s.length > n ? `${s.slice(0, n)}…` : s);
