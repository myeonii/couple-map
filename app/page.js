'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Login, CoupleSetup } from '@/components/Auth';
import MapView from '@/components/MapView';
import ListView, { DEFAULT_FILTERS } from '@/components/ListView';
import AddSheet from '@/components/AddSheet';
import DetailSheet from '@/components/DetailSheet';
import CourseSheet from '@/components/CourseSheet';
import Settings from '@/components/Settings';
import WishView from '@/components/WishView';
import SongBar from '@/components/SongBar';
import HomeHeader, { CoupleEditSheet } from '@/components/HomeHeader';
import BookingView from '@/components/BookingView';
import VisitSheet from '@/components/VisitSheet';
import TabIcon from '@/components/TabIcon';
import ViewSwitch from '@/components/ViewSwitch';
import CalendarView from '@/components/CalendarView';
import MemoryView from '@/components/MemoryView';
import VisitPickSheet from '@/components/VisitPickSheet';
import EasterArt from '@/components/EasterArt';
import { groupVisits } from '@/lib/visits';
import { foodKind } from '@/lib/places';
import { ThemeChips } from '@/components/Filters';
import { visitsOrLegacy } from '@/lib/memories';
import { wishLine } from '@/lib/tags';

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
  const [filters, setFilters] = useState(DEFAULT_FILTERS); // 목록 지역·다녀온 곳 (기본: 내 주변). 테마는 아래 themes를 씀
  // 테마 칩(음식점·놀거리…): 지도·목록이 같이 씀. 여러 개 같이 켤 수 있음 ([] = 전체)
  const [themes, setThemes] = useState([]);
  const [foodSub, setFoodSub] = useState('all'); // 음식점을 켰을 때 종류(한식·술집…). 음식점을 끄면 전체로
  useEffect(() => { if (!themes.includes('food')) setFoodSub('all'); }, [themes]);
  const clearThemes = useCallback(() => setThemes([]), []);
  const toggleTheme = useCallback((k) => setThemes((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k])), []);
  const [calFocus, setCalFocus] = useState(null); // 캘린더를 열자마자 띄울 날짜 (추억에서 날짜를 누르면)
  const clearCalFocus = useCallback(() => setCalFocus(null), []);
  const [memDay, setMemDay] = useState(null); // 추억에서 누른 날짜: 탭은 그대로 두고 그날 창만
  useEffect(() => { if (tab !== 'memory') setMemDay(null); }, [tab]);
  // 폰에서 글자 칸에 키보드가 올라오면 하단 탭을 숨김 (탭이 키보드 위에 떠서 창을 위로 밀어 제목이 잘렸음)
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    const typing = () => {
      const el = document.activeElement;
      const on = !!el && (el.tagName === 'TEXTAREA' || el.isContentEditable
        || (el.tagName === 'INPUT' && !['date', 'time', 'month', 'checkbox', 'radio', 'range', 'button', 'submit', 'file', 'color'].includes(el.type)));
      document.documentElement.classList.toggle('kb-open', on);
    };
    const later = () => setTimeout(typing, 0); // 다른 칸으로 옮길 땐 focusout 다음 focusin이 와서 한 박자 뒤에 봄
    // iOS는 키보드가 올라오면 페이지를 위로 밀어 올리는데, 얼마나 밀지는 누른 칸 위치마다 달라서
    // 창을 아래에 붙여 두면 위가 잘리거나(많이 밀 때) 아래가 키보드에 가림(조금 밀 때).
    // 그래서 키보드가 떠 있는 동안엔 창을 '실제로 보이는 칸'(visualViewport)에 꽉 맞춤: 위 끝·높이를 CSS 변수로
    const vv = window.visualViewport;
    const fit = () => {
      if (!vv) return;
      const root = document.documentElement.style;
      root.setProperty('--vv-h', `${vv.height}px`);
      root.setProperty('--vv-top', `${vv.offsetTop}px`); // iOS가 페이지를 밀어 올린 만큼 (보이는 칸의 위 끝)
      // 창 높이가 줄어든 뒤, 누른 칸이 창 안에서 키보드에 가리지 않게 보이는 곳으로 스크롤
      const el = document.activeElement;
      if (el && el.closest?.('.sheet')) setTimeout(() => el.scrollIntoView({ block: 'nearest' }), 50);
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    document.addEventListener('focusin', typing);
    document.addEventListener('focusout', later);
    return () => {
      document.removeEventListener('focusin', typing); document.removeEventListener('focusout', later);
      vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit);
      document.documentElement.classList.remove('kb-open');
    };
  }, []);
  const [memKey, setMemKey] = useState(0); // 추억 탭을 다시 누르면 올림 → 처음 상태(올해·맨 위)로
  const [listKey, setListKey] = useState(0); // 올리면 목록을 새로 그림 (내 위치 다시 받기·맨 위로·접은 묶음 풀기)
  const [courseFrom, setCourseFrom] = useState(null); // 장소 상세 '🧭 코스' 창의 출발 장소 id
  const [adding, setAdding] = useState(null);   // null | { text, thenVisit? } (thenVisit: 저장하면 지도 대신 방문 기록 창)
  const [visitPick, setVisitPick] = useState(false); // 추억 ＋: 다녀온 곳 고르기 창
  // 장소 추가 창은 PC에서 오른쪽 칸이라 옆 메뉴를 누를 수 있음 → 다른 탭으로 가면 닫음 (위시 창이 탭과 함께 닫히는 것처럼)
  const prevTab = useRef(tab);
  useEffect(() => { if (prevTab.current !== tab) { prevTab.current = tab; setAdding(null); setVisitPick(false); } }, [tab]);
  const [addSignal, setAddSignal] = useState(0); // 하단 ＋: 위시·티켓·캘린더 탭에선 그 화면의 추가를 엶
  const [focusId, setFocusId] = useState(null); // 저장 직후 지도에서 이동할 장소
  const [bookings, setBookings] = useState([]);
  const [bookingsLoaded, setBookingsLoaded] = useState(false);
  const [planMode, setPlanMode] = useState('wish'); // 위시 탭 안: wish | booking
  const [wishStart, setWishStart] = useState('todo'); // 위시 탭을 열 때 처음 보일 쪽 (추억 '위시 해봤어요'를 누르면 done)
  const [focusWishId, setFocusWishId] = useState(null); // 캘린더에서 눌러 열 위시
  const [selectedId, setSelectedId] = useState(null);
  const [visiting, setVisiting] = useState(null); // 방문 기록 시트: { placeId, visit } (visit 없으면 새로 쌓기)
  const openVisit = useCallback((p, visit = null) => setVisiting({ placeId: p.id, visit }), []);
  // 위시를 해봤어요로 바꾸면: 붙인 장소마다 차례로 방문 기록 창(그날 날짜·별점·한줄평). 닫으면 그곳은 건너뜀
  const [visitQueue, setVisitQueue] = useState([]); // [{ placeId, date }]
  const queueWishVisits = useCallback((placeIds, date) => {
    const list = (placeIds || []).filter(Boolean).map((placeId) => ({ placeId, date: date || null }));
    if (list.length) setVisitQueue((q) => [...q, ...list]);
  }, []);
  useEffect(() => {
    if (visiting || !visitQueue.length) return;
    const [next, ...rest] = visitQueue;
    setVisitQueue(rest);
    if (places.some((p) => p.id === next.placeId)) setVisiting({ placeId: next.placeId, visit: null, date: next.date });
  }, [visiting, visitQueue, places]);
  const [closeSignal, setCloseSignal] = useState(0);   // 올리면 지도 미니 카드까지 닫힘
  const [wishReset, setWishReset] = useState(0);       // 위시 탭을 누르면 올림: 해본 것·태그 고른 것 풀고 열린 창 닫기
  const [calReset, setCalReset] = useState(0);         // 캘린더 탭을 누르면 올림: 열린 창 닫기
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
    if (!data?.length) return { text: '같이 할 걸 하나 적어 볼까요?' };
    const w = data[Math.floor(Math.random() * data.length)];
    const t = wishLine(w.content); // 말풍선엔 #태그 빼고
    return { text: `이거 해볼까? ${t.length > 40 ? `${t.slice(0, 40)}…` : t}`, action: { label: '열어 보기', onClick: () => setFocusWishId(w.id) } };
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

  // 켠 테마 중 하나 + (음식점이면) 고른 종류
  const inTheme = useCallback((p) => (!themes.length || themes.includes(p.theme))
    && (p.theme !== 'food' || foodSub === 'all' || foodKind(p.category, p.name) === foodSub), [themes, foodSub]);
  const themeOn = themes.length > 0;
  const chipKey = `${themes.join(',')}|${foodSub}`; // 칩이 바뀌었는지 (지도: 미니 카드 닫기·'다 보기' 버튼)
  // 칩 줄은 여기서 한 번 만들어 지도·목록에 같이 넘김
  // 칩 숫자: 지도에선 지금 화면 안에 보이는 개수, 목록에선 전체 개수
  const [mapVisibleIds, setMapVisibleIds] = useState(null); // 지도가 알려 준 화면 안 장소 id들 (아직 모르면 null)
  const chipCountPlaces = useMemo(() => {
    if (tab !== 'map' || !mapVisibleIds) return places;
    const ids = new Set(mapVisibleIds);
    return places.filter((p) => ids.has(p.id));
  }, [tab, mapVisibleIds, places]);
  const themeChips = (
    <ThemeChips places={places} countPlaces={chipCountPlaces} value={themes} foodSub={foodSub} onToggle={toggleTheme} onAll={clearThemes} onFoodSub={setFoodSub} className="home-chips" />
  );
  const filtered = useMemo(() => places.filter((p) =>
    inTheme(p) &&
    // sido: 'all' | 'near'(내 주변: 거르지 않고 거리순 정렬만) | 시·도 이름
    (filters.sido === 'all' || filters.sido === 'near' || p.region_sido === filters.sido) &&
    (filters.sigungu === 'all' || p.region_sigungu === filters.sigungu) &&
    (filters.status === 'all' || p.status === filters.status)
  ), [places, filters, inTheme]);
  const mapPlaces = useMemo(() => places.filter(inTheme), [places, inTheme]);

  const selected = places.find((p) => p.id === selectedId);
  // 지도·목록은 '장소' 탭 하나: 위쪽 [지도|목록]으로 오감
  const showPlaces = (v) => setTab(v);
  // 지도·목록 위쪽은 똑같이 (헤더 + 테마 칩 + [지도|목록]) → 바꿔도 위쪽이 흔들리지 않음
  const placesHeader = couple && session && (
    <HomeHeader couple={couple} members={members} userId={session.user.id}
      onNoteSaved={(m) => { loadCouple(); toast(m); }} onOpenCalendar={(day) => { setCalFocus(day || null); setTab('calendar'); }} />
  );
  // [목록]을 누르면(지도에서 와도, 목록에서 또 눌러도) 내 주변으로 새로고침. 테마 칩은 지도와 같이 쓰니 그대로
  // [지도]를 목록에서 또 누르면 내 위치로
  const resetList = () => { setFilters(DEFAULT_FILTERS); setListKey((n) => n + 1); };
  const viewSwitch = (tab === 'map' || tab === 'list') && <ViewSwitch value={tab} onChange={(v) => {
    setAdding(null);
    if (v === 'list') resetList();
    else if (tab === 'map') setResetSignal((n) => n + 1);
    showPlaces(v);
  }} />;

  if (session === undefined || (session && couple === undefined)) {
    return <div className="center"><span className="spinner dark" /></div>;
  }
  if (!session) return <Login />;
  if (!couple) return <CoupleSetup onDone={loadCouple} />;

  return (
    <div className="app">
      {tab === 'map' && (
        <MapView places={mapPlaces} allPlaces={places} members={members}
          chips={<><SongBar coupleId={couple.id} members={members} toast={toast} />{themeChips}</>} chipKey={chipKey} themeOn={themeOn}
          focusId={focusId} onFocused={() => setFocusId(null)}
          onSelect={(p) => setSelectedId(p.id)}
          onChanged={(m) => { loadPlaces(); toast(m); }} onVisit={openVisit} visitsOf={visitsOf} visitsReady={visits !== null}
          closeSignal={closeSignal} resetSignal={resetSignal} viewSwitch={viewSwitch}
          onFocusHidden={(p) => { clearThemes(); setFocusId(p.id); }} onVisibleChange={setMapVisibleIds}
          onAddPlace={(text) => setAdding({ text })}
          header={placesHeader} />
      )}
      {tab === 'list' && (
        <ListView key={`list-${listKey}`} places={filtered} allPlaces={places} filters={filters} setFilters={setFilters} viewSwitch={viewSwitch} header={placesHeader}
          chips={themeChips} inTheme={inTheme} themeOn={themeOn} onClearTheme={clearThemes}
          onSelect={(p) => {
            // 목록에서 누르면 지도로 가서 그 장소에 미니 카드. 좌표가 없으면 상세 화면
            if (p.lat == null) { setSelectedId(p.id); return; }
            showPlaces('map'); // 테마는 같이 쓰니 고른 곳은 늘 지도에 보임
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
            onWishDone={(w, day) => queueWishVisits(w.place_ids, day)}
            bookings={bookings} onReloadBookings={loadBookings}
            focusWishId={focusWishId} onFocused={clearFocusWish} addSignal={addSignal} resetSignal={wishReset} initialView={wishStart} />
        ) : (
          <BookingView coupleId={couple.id} bookings={bookings} loaded={bookingsLoaded} places={places} toast={toast}
            onReload={loadBookings} onOpenPlace={(p) => setSelectedId(p.id)} switcher={switcher} addSignal={addSignal} />
        );
      })()}
      {tab === 'memory' && (
        <MemoryView key={`mem-${memKey}`} coupleId={couple.id} toast={toast} places={places} visits={visits} bookings={bookings} members={members}
          onOpenPlace={(p) => setSelectedId(p.id)}
          onOpenDay={setMemDay}
          onOpenCalendar={() => { setCalFocus(null); setTab('calendar'); }}
          onOpenVisited={() => { clearThemes(); setFilters({ ...DEFAULT_FILTERS, status: 'visited', sort: 'visited' }); setListKey((n) => n + 1); showPlaces('list'); }}
          onOpenDoneWishes={() => { setPlanMode('wish'); setWishStart('done'); setTab('wish'); }} />
      )}
      {tab === 'memory' && memDay && (
        <CalendarView key={`memday-${memDay}`} dayOnly onDayClose={() => setMemDay(null)}
          coupleId={couple.id} userId={session.user.id} members={members} places={places}
          visits={visitsOrLegacy(visits, places)} focusDay={memDay}
          nextDate={couple.next_date} startedOn={couple.started_on} toast={toast} onOpenPlace={(p) => setSelectedId(p.id)}
          onOpenWish={(id) => { setMemDay(null); setPlanMode('wish'); setFocusWishId(id); setTab('wish'); }} />
      )}
      {tab === 'calendar' && (
        <CalendarView coupleId={couple.id} userId={session.user.id} members={members} places={places}
          visits={visitsOrLegacy(visits, places)} focusDay={calFocus} onFocused={clearCalFocus}
          nextDate={couple.next_date} startedOn={couple.started_on} toast={toast} onOpenSettings={() => setTab('settings')} onOpenPlace={(p) => setSelectedId(p.id)}
          onOpenWish={(id) => { setPlanMode('wish'); setFocusWishId(id); setTab('wish'); }} addSignal={addSignal} resetSignal={calReset} />
      )}
      {tab === 'settings' && <Settings couple={couple} members={members} me={session.user} toast={toast} onEditCouple={() => setEditCouple(true)}
        onLeft={() => { showPlaces('map'); setPlaces([]); setMembers([]); loadCouple(); }} />}

      <nav className="tabbar">
        <button className={`tab ${tab === 'map' || tab === 'list' ? 'on' : ''}`} onClick={() => {
          setAdding(null); // 장소 추가 창이 떠 있으면 닫음 (같은 탭을 다시 눌러도)
          // 다른 탭에서 오면 늘 지도로 (사용자 요청: 장소 탭 = 지도로 들어오기). 장소 탭에서 또 누르면 보던 쪽을 처음 상태로
          if (tab !== 'map' && tab !== 'list') { setTab('map'); return; }
          if (tab === 'map') { clearThemes(); setResetSignal((n) => n + 1); } // 테마 '전체' + 내 위치로
          else { clearThemes(); resetList(); } // 테마 전체 · 내 주변 · 가고싶은 곳
        }}>
          <TabIcon name="map" />장소
        </button>
        <button className={`tab ${tab === 'memory' ? 'on' : ''}`} onClick={() => {
          setAdding(null);
          setMemKey((n) => n + 1); // 또 누르면 처음 상태로
          setTab('memory');
        }}>
          <TabIcon name="memory" />추억
        </button>
        {/* ＋는 지금 탭에 맞는 추가: 지도·목록·설정은 장소, 위시는 위시(티켓이면 티켓), 캘린더는 오늘 일정 */}
        <button className="tab-add" aria-label={tab === 'wish' ? (planMode === 'booking' ? '티켓 등록' : '위시 추가') : tab === 'calendar' ? '일정 추가' : tab === 'memory' ? '추억 남기기' : '장소 추가'}
          onClick={() => {
            if (tab === 'wish' || tab === 'calendar') setAddSignal((n) => n + 1);
            else if (tab === 'memory') { setAdding(null); setVisitPick(true); } // 추억: 다녀온 곳·해본 위시·만난 날 남기기
            else setAdding({ text: '' });
          }}><span>＋</span></button>
        <button className={`tab ${tab === 'wish' ? 'on' : ''}`} onClick={() => {
          // 위시 탭을 누르면 처음 상태로: 티켓 말고 위시 · 할 것 · 태그 전체
          setPlanMode('wish');
          setWishStart('todo');
          setWishReset((n) => n + 1);
          setTab('wish');
        }}>
          <TabIcon name="wish" />위시
        </button>
        {/* 설정은 캘린더 화면 오른쪽 위 ⚙️에서 */}
        <button className={`tab ${tab === 'calendar' || tab === 'settings' ? 'on' : ''}`} onClick={() => {
          setCalReset((n) => n + 1); // 같은 탭을 다시 누르면 열린 창(날짜 고르기·그날 창) 닫기
          setTab('calendar');
        }}>
          <TabIcon name="calendar" />캘린더
        </button>
      </nav>

      {adding && (
        <AddSheet side coupleId={couple.id} userId={session.user.id} initialText={adding.text}
          onClose={() => setAdding(null)}
          onExisting={adding.thenVisit ? (name, id) => {
            // 이미 저장한 곳이면 그곳에 방문 기록
            setAdding(null);
            const p = places.find((x) => x.id === id);
            if (p) openVisit(p);
          } : undefined}
          onSaved={async (name, id) => {
            const thenVisit = adding.thenVisit;
            setAdding(null);
            toast(`'${name}' 저장했어요 💕`);
            const list = await loadPlaces();
            const p = list.find((x) => x.id === id);
            if (thenVisit) { if (p) openVisit(p); return; } // 추억 ＋에서 왔으면 바로 별점·한줄평 남기기
            if (!p || p.lat == null) return;
            // 지금 필터에 안 걸리는 곳이면 필터를 풀어서 핀이 보이게
            if (!inTheme(p)) clearThemes(); // 지도 필터(테마·음식 종류)에 가려지면 풀기
            showPlaces('map');
            setFocusId(id);
          }} />
      )}
      {visitPick && (
        <VisitPickSheet places={places} coupleId={couple.id} userId={session.user.id} onClose={() => setVisitPick(false)}
          onSaved={(m, done) => { setVisitPick(false); toast(m); setMemKey((n) => n + 1); if (done) queueWishVisits(done.placeIds, done.day); }}
          onPick={(p) => { setVisitPick(false); openVisit(p); }}
          onAddNew={(q) => { setVisitPick(false); setAdding({ text: q, thenVisit: true }); }} />
      )}
      {selected && (
        <DetailSheet key={`detail-${selected.id}`} place={selected} members={members}
          onClose={() => setSelectedId(null)} onChanged={(m) => { loadPlaces(); toast(m); }} onVisit={openVisit}
          // 지도 탭이 아닐 때만 '지도에서 보기': 창 닫고 지도로 가서 그 핀에 미니 카드 (테마에 가려지면 풀기)
          onShowMap={tab === 'map' ? undefined : (p) => {
            setSelectedId(null);
            if (!inTheme(p)) clearThemes();
            showPlaces('map');
            setFocusId(p.id);
          }}
          onCourse={(p) => setCourseFrom(p.id)}
          visits={visitsOf(selected.id)} visitsReady={visits !== null} />
      )}
      {courseFrom && places.find((p) => p.id === courseFrom) && (
        <CourseSheet start={places.find((p) => p.id === courseFrom)} places={places}
          onClose={() => setCourseFrom(null)}
          // 코스에서 고른 곳: 상세는 닫고 지도로 가서 그 핀에 미니 카드
          onPick={(p) => {
            setCourseFrom(null);
            setSelectedId(null);
            if (!inTheme(p)) clearThemes();
            showPlaces('map');
            setFocusId(p.id);
          }} />
      )}
      {visiting && places.find((p) => p.id === visiting.placeId) && (() => {
        const vp = places.find((p) => p.id === visiting.placeId);
        const wasVisited = vp.status === 'visited';
        return (
          <VisitSheet key={`visit-${visiting.placeId}-${visiting.visit?.id || 'new'}`} place={vp} visit={visiting.visit}
            visits={visitsOf(vp.id)} visitsReady={visits !== null} date={visiting.date}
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
    </div>
  );
}
