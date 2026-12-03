'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Login, CoupleSetup } from '@/components/Auth';
import MapView from '@/components/MapView';
import ListView, { DEFAULT_FILTERS } from '@/components/ListView';
import AddSheet from '@/components/AddSheet';
import DetailSheet from '@/components/DetailSheet';
import Settings from '@/components/Settings';
import WishView from '@/components/WishView';
import HomeHeader, { CoupleEditSheet } from '@/components/HomeHeader';
import BookingView from '@/components/BookingView';
import VisitSheet from '@/components/VisitSheet';
import TabIcon from '@/components/TabIcon';
import CalendarView from '@/components/CalendarView';
import EasterArt from '@/components/EasterArt';
import { groupVisits } from '@/lib/visits';

export default function Home() {
  const [session, setSession] = useState(undefined); // undefined = 확인 중
  const [couple, setCouple] = useState(undefined);
  const [members, setMembers] = useState([]);
  const [placesRaw, setPlaces] = useState([]);
  // 방문 기록 (같은 곳 여러 번). null = 아직 DB에 visits 테이블이 없음 → 예전처럼 장소 칸만 씀
  const [visits, setVisits] = useState(null);
  const visitMap = useMemo(() => groupVisits(visits || []), [visits]);
  const visitsOf = useCallback((placeId) => visitMap.get(placeId) || [], [visitMap]);
  // 화면에 넘기는 장소: 방문 횟수(visit_count)를 붙여 둠 (목록·미니 카드 한 줄에 'N번')
  const places = useMemo(() => placesRaw.map((p) => {
    const n = visitMap.get(p.id)?.length || 0;
    return n ? { ...p, visit_count: n } : p;
  }), [placesRaw, visitMap]);
  const [tab, setTab] = useState('map');
  const [filters, setFilters] = useState(DEFAULT_FILTERS); // 목록 탭 전용 (기본: 내 주변)
  const [mapTheme, setMapTheme] = useState('all'); // 지도 탭 전용 (목록과 따로)
  const [adding, setAdding] = useState(null);   // null | { text }
  const [addSignal, setAddSignal] = useState(0); // 하단 ＋: 위시·티켓·캘린더 탭에선 그 화면의 추가를 엶
  const [focusId, setFocusId] = useState(null); // 저장 직후 지도에서 이동할 장소
  const [bookings, setBookings] = useState([]);
  const [bookingsLoaded, setBookingsLoaded] = useState(false);
  const [planMode, setPlanMode] = useState('wish'); // 위시 탭 안: wish | booking
  const [focusWishId, setFocusWishId] = useState(null); // 캘린더에서 눌러 열 위시
  const [selectedId, setSelectedId] = useState(null);
  const [visiting, setVisiting] = useState(null); // 방문 기록 시트: { placeId, visit } (visit 없으면 새로 쌓기)
  const openVisit = useCallback((p, visit = null) => setVisiting({ placeId: p.id, visit }), []);
  const [closeSignal, setCloseSignal] = useState(0);   // 올리면 지도 미니 카드까지 닫힘
  const [resetSignal, setResetSignal] = useState(0);   // 지도 탭을 누르면 올림: 미니 카드 닫고 내 위치 새로
  const [toastMsg, setToastMsg] = useState('');
  const [editCouple, setEditCouple] = useState(false);

  const toast = useCallback((m) => {
    setToastMsg(m);
    clearTimeout(window.__toastT);
    window.__toastT = setTimeout(() => setToastMsg(''), 2200);
  }, []);
  const clearFocusWish = useCallback(() => setFocusWishId(null), []);
  // 위시 곰을 누르면: 아직 안 한 위시 하나 랜덤 뽑기 → 누르면 그 위시 열기
  const pickWish = async () => {
    const { data } = await supabase.from('wishes').select('id, content').eq('done', false);
    if (!data?.length) return { text: '하고 싶은 걸 하나 적어 볼까요? ✍️' };
    const w = data[Math.floor(Math.random() * data.length)];
    const t = w.content.replace(/\s+/g, ' ').trim();
    return { text: `이거 해볼까? ✍️ ${t.length > 40 ? `${t.slice(0, 40)}…` : t}`, action: { label: '열어 보기', onClick: () => setFocusWishId(w.id) } };
  };

  // 로그인 상태
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // 안드로이드 공유(share_target)로 들어온 경우
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const shared = [sp.get('title'), sp.get('text'), sp.get('url')].filter(Boolean).join('\n');
    if (shared) {
      sessionStorage.setItem('pendingShare', shared);
      window.history.replaceState({}, '', '/');
    }
  }, []);

  const loadCouple = useCallback(async () => {
    // '*': 생일(birthday) 칸이 아직 없어도 깨지지 않게 있는 칸 전부
    const { data: ms } = await supabase.from('members').select('*');
    if (!ms || ms.length === 0) { setCouple(null); return; }
    const { data: c } = await supabase.from('couples').select('*').eq('id', ms[0].couple_id).single();
    setMembers(ms);
    setCouple(c);
  }, []);

  const loadPlaces = useCallback(async () => {
    const { data } = await supabase.from('places').select('*').order('created_at', { ascending: false });
    setPlaces(data || []);
    return data || [];
  }, []);

  const loadVisits = useCallback(async () => {
    const { data, error } = await supabase.from('visits').select('*');
    setVisits(error ? null : data || []); // 테이블이 아직 없으면 null
  }, []);

  const loadBookings = useCallback(async () => {
    const { data } = await supabase.from('bookings').select('*').order('starts_on');
    setBookings(data || []); // 테이블이 아직 없으면 빈 목록
    setBookingsLoaded(true);
  }, []);

  useEffect(() => {
    if (session) loadCouple();
    else if (session === null) { setCouple(undefined); setPlaces([]); }
  }, [session, loadCouple]);

  // 커플 연결되면 장소 로드 + 실시간 구독 + 공유 대기건 처리
  useEffect(() => {
    if (!couple) return;
    loadPlaces();
    loadVisits();
    loadBookings();
    const pending = sessionStorage.getItem('pendingShare');
    if (pending) { sessionStorage.removeItem('pendingShare'); setAdding({ text: pending }); }
    const ch = supabase
      .channel(`places-${couple.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'places', filter: `couple_id=eq.${couple.id}` }, loadPlaces)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings', filter: `couple_id=eq.${couple.id}` }, loadBookings)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'visits', filter: `couple_id=eq.${couple.id}` }, loadVisits)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'couples', filter: `id=eq.${couple.id}` }, loadCouple)
      .subscribe();
    const onVis = () => { if (document.visibilityState === 'visible') { loadPlaces(); loadVisits(); loadBookings(); loadCouple(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { supabase.removeChannel(ch); document.removeEventListener('visibilitychange', onVis); };
    // 공간 정보(이름·포스트잇)가 바뀔 때마다 다시 구독하지 않도록 id에만 반응
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [couple?.id, loadPlaces, loadVisits, loadBookings, loadCouple]);

  const filtered = useMemo(() => places.filter((p) =>
    (filters.theme === 'all' || p.theme === filters.theme) &&
    // sido: 'all' | 'near'(내 주변: 거르지 않고 거리순 정렬만) | 시·도 이름
    (filters.sido === 'all' || filters.sido === 'near' || p.region_sido === filters.sido) &&
    (filters.sigungu === 'all' || p.region_sigungu === filters.sigungu) &&
    (filters.status === 'all' || p.status === filters.status)
  ), [places, filters]);
  const mapPlaces = useMemo(() => (mapTheme === 'all' ? places : places.filter((p) => p.theme === mapTheme)), [places, mapTheme]);

  const selected = places.find((p) => p.id === selectedId);

  if (session === undefined || (session && couple === undefined)) {
    return <div className="center"><span className="spinner dark" /></div>;
  }
  if (!session) return <Login />;
  if (!couple) return <CoupleSetup onDone={loadCouple} />;

  return (
    <div className="app">
      {tab === 'map' && (
        <MapView places={mapPlaces} allPlaces={places} members={members} theme={mapTheme}
          focusId={focusId} onFocused={() => setFocusId(null)}
          setTheme={setMapTheme} onSelect={(p) => setSelectedId(p.id)}
          onChanged={(m) => { loadPlaces(); toast(m); }} onVisit={openVisit} visitsOf={visitsOf} visitsReady={visits !== null} onOpenCalendar={() => setTab('calendar')}
          closeSignal={closeSignal} resetSignal={resetSignal}
          header={<HomeHeader couple={couple} members={members} userId={session.user.id}
            onNoteSaved={(m) => { loadCouple(); toast(m); }} onOpenCalendar={() => setTab('calendar')} />} />
      )}
      {tab === 'list' && (
        <ListView places={filtered} allPlaces={places} filters={filters} setFilters={setFilters}
          onSelect={(p) => {
            // 목록에서 누르면 지도로 가서 그 장소에 미니 카드. 좌표가 없으면 상세 화면
            if (p.lat == null) { setSelectedId(p.id); return; }
            if (mapTheme !== 'all' && mapTheme !== p.theme) setMapTheme('all');
            setTab('map');
            setFocusId(p.id);
          }} />
      )}
      {tab === 'wish' && (() => {
        // [위시|티켓] 두 칸 대신: 제목 옆 '🎫 티켓' 칩을 켜면 티켓, 끄면 위시 (다녀온 곳·해본 것 칩과 같은 방식)
        const ticketCount = bookings.filter((b) => !b.used).length;
        const switcher = (
          <div className="plan-head">
            <h1 className="plan-title">
              {planMode === 'booking' ? '티켓' : '위시'}
              {planMode !== 'booking' && <EasterArt className="title-bear" src="/bear-white.png" width={52} height={45} onTap={pickWish} />}
            </h1>
            <button className={`visited-toggle ticket ${planMode === 'booking' ? 'on' : ''}`} aria-pressed={planMode === 'booking'}
              onClick={() => setPlanMode(planMode === 'booking' ? 'wish' : 'booking')}>
              🎫 티켓 <span className="n">{ticketCount}</span>
            </button>
          </div>
        );
        return planMode === 'wish' ? (
          <WishView coupleId={couple.id} userId={session.user.id} members={members} places={places} toast={toast}
            onPlaceAdded={loadPlaces} onOpenPlace={(p) => setSelectedId(p.id)} switcher={switcher}
            bookings={bookings} onReloadBookings={loadBookings}
            focusWishId={focusWishId} onFocused={clearFocusWish} addSignal={addSignal} />
        ) : (
          <BookingView coupleId={couple.id} bookings={bookings} loaded={bookingsLoaded} places={places} toast={toast}
            onReload={loadBookings} onOpenPlace={(p) => setSelectedId(p.id)} switcher={switcher} addSignal={addSignal} />
        );
      })()}
      {tab === 'calendar' && (
        <CalendarView coupleId={couple.id} userId={session.user.id} members={members} places={places}
          nextDate={couple.next_date} startedOn={couple.started_on} toast={toast} onOpenSettings={() => setTab('settings')} onOpenPlace={(p) => setSelectedId(p.id)}
          onOpenWish={(id) => { setPlanMode('wish'); setFocusWishId(id); setTab('wish'); }} addSignal={addSignal} />
      )}
      {tab === 'settings' && <Settings couple={couple} members={members} me={session.user} toast={toast} onEditCouple={() => setEditCouple(true)}
        onLeft={() => { setTab('map'); setPlaces([]); setMembers([]); loadCouple(); }} />}

      <nav className="tabbar">
        <button className={`tab ${tab === 'map' ? 'on' : ''}`} onClick={() => {
          // 지도 탭을 누르면 테마 '전체' + 내 위치 새로 받아서 그리로
          setMapTheme('all');
          setResetSignal((n) => n + 1);
          setTab('map');
        }}>
          <TabIcon name="map" />지도
        </button>
        <button className={`tab ${tab === 'list' ? 'on' : ''}`} onClick={() => {
          // 목록 탭을 누르면 항상 처음 상태로: 테마 전체 · 내 주변 · 상태 전체
          setFilters(DEFAULT_FILTERS);
          setTab('list');
        }}>
          <TabIcon name="list" />목록
        </button>
        {/* ＋는 지금 탭에 맞는 추가: 지도·목록·설정은 장소, 위시는 위시(티켓이면 티켓), 캘린더는 오늘 일정 */}
        <button className="tab-add" aria-label={tab === 'wish' ? (planMode === 'booking' ? '티켓 등록' : '위시 추가') : tab === 'calendar' ? '일정 추가' : '장소 추가'}
          onClick={() => {
            // 아이폰은 누른 그 순간에 포커스해야 키보드가 올라옴 → 안 보이는 임시 칸에 먼저 포커스,
            // 곧 뜨는 위시 등록 창 입력칸(autoFocus)이 키보드를 그대로 넘겨받음
            if (tab === 'wish' && planMode === 'wish') document.getElementById('kb-proxy')?.focus({ preventScroll: true });
            if (tab === 'wish' || tab === 'calendar') setAddSignal((n) => n + 1);
            else setAdding({ text: '' });
          }}><span>＋</span></button>
        <button className={`tab ${tab === 'wish' ? 'on' : ''}`} onClick={() => setTab('wish')}>
          <TabIcon name="wish" />위시
        </button>
        {/* 설정은 캘린더 화면 오른쪽 위 ⚙️에서 */}
        <button className={`tab ${tab === 'calendar' || tab === 'settings' ? 'on' : ''}`} onClick={() => setTab('calendar')}>
          <TabIcon name="calendar" />캘린더
        </button>
      </nav>

      {adding && (
        <AddSheet coupleId={couple.id} userId={session.user.id} initialText={adding.text}
          onClose={() => setAdding(null)}
          onSaved={async (name, id) => {
            setAdding(null);
            toast(`'${name}' 저장했어요 💕`);
            const list = await loadPlaces();
            const p = list.find((x) => x.id === id);
            if (!p || p.lat == null) return;
            // 지금 필터에 안 걸리는 곳이면 필터를 풀어서 핀이 보이게
            if (mapTheme !== 'all' && mapTheme !== p.theme) setMapTheme('all'); // 지도 필터에 가려지면 풀기
            setTab('map');
            setFocusId(id);
          }} />
      )}
      {selected && (
        <DetailSheet key={`detail-${selected.id}`} place={selected} members={members}
          onClose={() => setSelectedId(null)} onChanged={(m) => { loadPlaces(); toast(m); }} onVisit={openVisit}
          visits={visitsOf(selected.id)} visitsReady={visits !== null} />
      )}
      {visiting && places.find((p) => p.id === visiting.placeId) && (() => {
        const vp = places.find((p) => p.id === visiting.placeId);
        const wasVisited = vp.status === 'visited';
        return (
          <VisitSheet key={`visit-${visiting.placeId}-${visiting.visit?.id || 'new'}`} place={vp} visit={visiting.visit}
            visits={visitsOf(vp.id)} visitsReady={visits !== null}
            onClose={() => setVisiting(null)}
            onSaved={(m, patch) => {
              // 화면에 바로 반영 (서버 다시 읽기 전에)
              setPlaces((ps) => ps.map((p) => (p.id === vp.id ? { ...p, ...patch } : p)));
              setVisiting(null);
              // 처음 다녀옴이면 열린 창 전부 닫기. 이미 다녀온 곳에 또 쌓거나 고친 거면 상세 창은 그대로 (기록 목록 보이게)
              if (!wasVisited) { setSelectedId(null); setCloseSignal((n) => n + 1); }
              loadPlaces(); loadVisits(); toast(m);
            }} />
        );
      })()}
      {editCouple && (
        <CoupleEditSheet couple={couple} members={members} userId={session.user.id} onClose={() => setEditCouple(false)}
          onSaved={() => { setEditCouple(false); loadCouple(); toast('저장했어요 💕'); }} />
      )}
      {toastMsg && <div className="toast">{toastMsg}</div>}
      {/* 키보드 미리 띄우기용 안 보이는 칸 (＋ → 위시 등록 창) */}
      <input id="kb-proxy" className="kb-proxy" aria-hidden="true" tabIndex={-1} />
    </div>
  );
}
