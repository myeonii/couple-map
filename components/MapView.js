'use client';
import { useEffect, useRef, useState } from 'react';
import { THEMES, nearbyPlaces, nearestWant, formatDistance } from '@/lib/places';
import { supabase } from '@/lib/supabase';
import { ThemeChips } from './Filters';
import { VisitLine } from './VisitSheet';
import ThemeIcon, { themeIconSvg } from './ThemeIcon';
import CourseSheet from './CourseSheet';
import DetailSheet from './DetailSheet';
import { todayYmd, nextDateLabel } from '@/lib/dday';
import { planLinks } from '@/lib/calendar';

// 다음 데이트: ♥ 데이트 날 중 오늘 이후 가장 가까운 날 + 그날 일정(plans)에 붙인 장소들
// 캘린더가 바뀌면 실시간으로 다시 읽음. 장소 목록이 바뀌면(이름 등) 다시 맞춤
function useNextDate(allPlaces) {
  const [raw, setRaw] = useState(null); // { day, placeIds }
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const today = todayYmd();
      const { data: d } = await supabase.from('plans').select('day').eq('is_date', true).gte('day', today).order('day').limit(1);
      const day = d?.[0]?.day;
      if (!day) { if (alive) setRaw(null); return; }
      const { data: ps } = await supabase.from('plans').select('*').eq('day', day).is('for_user', null);
      const ids = [...new Set((ps || []).flatMap((p) => planLinks(p).placeIds))];
      if (alive) setRaw({ day, placeIds: ids });
    };
    load();
    const ch = supabase.channel('map-next-date')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'plans' }, load)
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  if (!raw) return null;
  return { day: raw.day, places: raw.placeIds.map((id) => allPlaces.find((p) => p.id === id)).filter(Boolean) };
}

const START_LEVEL = 9; // 처음 지도·내 위치 버튼 축척 (숫자가 클수록 넓게 보임)

let sdkPromise = null;
function loadKakao() {
  if (typeof window === 'undefined') return Promise.reject();
  if (window.kakao?.maps?.LatLng) return Promise.resolve(window.kakao);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${process.env.NEXT_PUBLIC_KAKAO_JS_KEY}&autoload=false&libraries=clusterer`;
    s.async = true;
    s.onload = () => window.kakao.maps.load(() => resolve(window.kakao));
    s.onerror = () => { sdkPromise = null; reject(new Error('카카오맵을 불러오지 못했어요')); };
    document.head.appendChild(s);
  });
  return sdkPromise;
}

// 핀 묶음(클러스터): 이 축척보다 넓게 볼 때만 가까운 핀을 숫자 동그라미로 묶음
const CLUSTER_MIN_LEVEL = 7; // 축척 7(약 1km 눈금)부터 묶음. 6 이하로 가까이 보면 다 핀으로
const PEEK_LIFT = 25;  // 핀을 누르면 지도 가운데보다 이만큼(px) 위에 오게 (아래 미니 카드와 위 내 근처 줄 사이)
const LIST_H = 130;    // 묶음 목록 카드 높이(대략, px). 확대할 때 이 위쪽 화면에 핀들을 맞춤
const SIDE_W = 376;    // PC(900px 이상)에선 묶음 목록·장소 상세가 오른쪽 한 면 (너비 360 + 여백). 핀은 그 왼쪽 화면에 맞춤
const isWide = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 900px)').matches;
const CLUSTER_ZOOM_MIN = 4; // 묶음을 눌렀을 때 이보다 더 확대하지는 않음 (축척 4 ≈ 100m)
// 묶인 개수가 많을수록 크고 진하게: 2~3 / 4~6 / 7~11 / 12~19 / 20+
const CLUSTER_STEPS = [4, 7, 12, 20];
const clusterStyle = (size, font, bg) => ({
  width: `${size}px`, height: `${size}px`, lineHeight: `${size - 6}px`, borderRadius: '50%',
  background: bg, color: '#fff', border: '3px solid #fff', textAlign: 'center',
  fontWeight: '700', fontSize: `${font}px`, boxShadow: '0 2px 8px rgba(0,0,0,.25)',
});

function esc(s = '') {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export default function MapView({ places, allPlaces, members = [], theme, setTheme, onSelect, header, focusId, onFocused, onChanged, onVisit, closeSignal, resetSignal, visitsOf = () => [], visitsReady = false, onOpenCalendar }) {
  const el = useRef(null);
  const mapRef = useRef(null);
  const overlays = useRef([]);
  const clusterRef = useRef(null);
  const myLoc = useRef(null);
  const myPos = useRef(null);   // 마지막으로 받은 내 위치 { lat, lng }
  const [me, setMe] = useState(null); // 같은 위치 (화면 갱신용: '내 근처 가고싶은 곳' 줄)
  const nearSeq = useRef(0);    // '내 근처 맞춤' 요청 번호 (늦게 온 위치 응답 무시용)
  const [err, setErr] = useState('');
  const [ready, setReady] = useState(false);
  // 핀 그릴 때는 늘 최신 장소 목록을 씀. 지도 SDK가 장소 데이터보다 늦게 뜨면
  // 처음 화면 때의 빈 목록으로 그려서 핀이 하나도 안 찍히던 문제 방지
  const placesRef = useRef(places);
  placesRef.current = places;
  const focusRef = useRef(focusId); // 저장 직후 이동할 곳이 있으면 내 위치로 덮어쓰지 않기
  focusRef.current = focusId;
  const [peekId, setPeekId] = useState(null); // 핀을 누르면 뜨는 미니 카드 (PC에선 오른쪽 상세 칸)
  // PC(900px 이상)인지: 핀을 누르면 미니 카드 대신 오른쪽에 상세를 바로 보여 줌
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)');
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const [peekBusy, setPeekBusy] = useState(false);
  const [courseId, setCourseId] = useState(null); // '🧭 코스' 창의 출발 장소
  const courseStart = courseId ? allPlaces.find((p) => p.id === courseId) : null;
  const pinNodes = useRef(new Map());          // 장소 id → { node, ov } (선택 표시·맨 위로)
  const ovIds = useRef(new Map());             // 핀 오버레이 → 장소 id (묶음 목록용)
  const [clusterIds, setClusterIds] = useState(null); // 누른 묶음의 장소 id들 → 아래 목록 카드
  const peek = peekId ? allPlaces.find((p) => p.id === peekId) : null;
  const peekIdRef = useRef(null);
  useEffect(() => {
    const prev = peekIdRef.current;
    const a = prev && pinNodes.current.get(prev);
    if (a) { a.node.classList.remove('on'); a.ov.setZIndex(0); }
    const b = peekId && pinNodes.current.get(peekId);
    if (b) { b.node.classList.add('on'); b.ov.setZIndex(100); } // 고른 핀을 다른 핀들 위로
    peekIdRef.current = peekId;
  }, [peekId]);

  // 바깥(다녀온 기록 저장 등)에서 '다 닫기' 신호가 오면 미니 카드도 닫기
  useEffect(() => { if (closeSignal) { setPeekId(null); setClusterIds(null); } }, [closeSignal]);

  // 지도 탭을 다시 누르면: 미니 카드 닫고 내 위치를 새로 받아서 그리로 (처음 열릴 때는 아래 지도 생성에서 처리)
  const firstReset = useRef(resetSignal);
  useEffect(() => {
    if (!ready || resetSignal === firstReset.current) return;
    firstReset.current = resetSignal;
    setPeekId(null);
    setClusterIds(null);
    nearSeq.current++; // 위치 기다리던 테마 칩 맞춤은 취소
    showMyLocation({ level: START_LEVEL, silent: true, fresh: true, force: true }); // 같이 바뀐 테마 '전체' 맞춤보다 우선
    /* eslint-disable-next-line */
  }, [resetSignal, ready]);

  // 칩을 누르면 그 테마로 거르고 오른쪽 목록을 열기. 열린 칩을 다시 누르면 닫기
  // 칩을 누르면 그 테마만, 이미 고른 칩을 다시 누르면 전체로
  // 테마 칩을 바꾸면 떠 있던 미니 카드·묶음 목록은 닫음 (다른 테마 곳이 남아 있으면 헷갈림)
  function pickTheme(k) { setPeekId(null); setClusterIds(null); setTheme(k === theme ? 'all' : k); }

  // 지도 생성
  useEffect(() => {
    let alive = true;
    loadKakao().then((kakao) => {
      if (!alive || !el.current) return;
      mapRef.current = new kakao.maps.Map(el.current, {
        center: new kakao.maps.LatLng(37.5665, 126.978), // 위치를 못 받으면 서울
        level: START_LEVEL,
      });
      clusterRef.current = new kakao.maps.MarkerClusterer({
        map: mapRef.current,
        averageCenter: true,
        minLevel: CLUSTER_MIN_LEVEL,
        disableClickZoom: true, // 기본 동작은 한 단계만 확대해서 묶음이 안 풀림 → 아래에서 직접
        gridSize: 50, // 작을수록 가까운 핀끼리만 묶임
        calculator: CLUSTER_STEPS,
        styles: [
          clusterStyle(32, 13, '#ff9a80'),
          clusterStyle(40, 14, '#ff8566'),
          clusterStyle(48, 15, '#ff7a59'),
          clusterStyle(56, 16, '#f2643f'),
          clusterStyle(64, 18, '#e2532e'),
        ],
      });
      // 묶음을 누르면 묶인 핀들이 다 보이게 맞추되, 묶음이 풀리는 축척까지는 꼭 확대
      kakao.maps.event.addListener(clusterRef.current, 'clusterclick', (c) => {
        const map = mapRef.current;
        // 주의: setBounds 하면 묶음을 다시 계산하면서 c의 핀 목록이 비워짐 → 가운데 좌표를 먼저 계산
        const ms = [...c.getMarkers()];
        if (!ms.length || !el.current) return;
        // 아래에 이 묶음의 장소 목록 띄우기
        setPeekId(null);
        setClusterIds(ms.map((m) => ovIds.current.get(m)).filter(Boolean));
        // 묶인 핀들이 '목록 위쪽 남은 화면'에 다 들어오는 축척을 계산
        // (한 단계 확대할 때마다 2배). 핀들이 넓게 퍼져 있으면 작은 묶음들로 나뉘어 보임
        const proj = map.getProjection();
        const pts = ms.map((m) => proj.containerPointFromCoords(m.getPosition()));
        const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
        const dx = Math.max(Math.max(...xs) - Math.min(...xs), 1);
        const dy = Math.max(Math.max(...ys) - Math.min(...ys), 1);
        const W = el.current.clientWidth, H = el.current.clientHeight;
        const wide = isWide(); // PC: 목록이 오른쪽 / 폰: 목록이 아래
        const listW = wide ? SIDE_W : 0, listH = wide ? 0 : LIST_H;
        const availW = Math.max(W - listW - 90, 100);
        const availH = Math.max(H - listH - 90, 80); // 목록 카드 + 핀 이름표 높이만큼 빼고
        const lv = map.getLevel();
        const steps = Math.floor(Math.log2(Math.min(availW / dx, availH / dy)));
        // 최소 한 단계는 확대, 핀이 붙어 있어도 축척 4보다 더 들어가지는 않음
        const target = Math.max(CLUSTER_ZOOM_MIN, Math.min(lv - steps, lv - 1));
        // 한 번에 부드럽게: 확대 기준점(anchor)을 잘 골라서, 확대가 끝나면 핀들 가운데가
        // 목록 위쪽 화면 가운데(s)에 오게 함. 기준점은 화면에서 제자리에 있고 나머지는 k배로 멀어지니
        //   a + k(c - a) = s  →  a = (k·c - s) / (k - 1)
        const k = 2 ** (lv - target);
        const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
        const sx = (W - listW) / 2, sy = (H - listH) / 2 + 25; // 핀은 좌표보다 위로 그려지니 살짝 아래
        const anchor = proj.coordsFromContainerPoint(
          new kakao.maps.Point((k * cx - sx) / (k - 1), (k * cy - sy) / (k - 1)));
        map.setLevel(target, { anchor, animate: { duration: 250 } });
      });
      draw(false);
      setReady(true);
      kakao.maps.event.addListener(mapRef.current, 'click', () => { setPeekId(null); setClusterIds(null); });
      // 멀리 볼 때(묶음이 생기는 축척): 혼자 있는 핀도 이름표 없이 작은 점으로 (숫자 묶음과 섞여 어색하지 않게)
      // 가까이 확대하면 다시 이름표 달린 핀. 고른 핀(.on)은 멀리서도 이름 보임 → CSS .map.far
      const markFar = () => el.current?.classList.toggle('far', mapRef.current.getLevel() >= CLUSTER_MIN_LEVEL);
      markFar();
      kakao.maps.event.addListener(mapRef.current, 'zoom_changed', markFar);
      // 처음엔 내 위치 기준으로 (권한 거절·실패하면 조용히 서울 그대로)
      // 고른 장소로 가는 중이면 화면은 그 장소에 두고 내 위치 점만 찍기
      showMyLocation({ level: START_LEVEL, silent: true, move: !focusRef.current });
    }).catch((e) => setErr(e?.message || '지도 로딩 실패'));
    // 카드 크기가 바뀌면(화면 회전, 주소창 등) 지도 다시 맞추기
    const onResize = () => mapRef.current?.relayout();
    window.addEventListener('resize', onResize);
    return () => { alive = false; window.removeEventListener('resize', onResize); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 장소가 바뀌면 마커만 다시 그림. 테마 칩을 직접 눌렀을 때만 내 근처 그 테마 장소들로 화면 맞춤
  // (저장 직후·목록에서 고른 곳으로 이동하느라 테마가 바뀐 경우는 제외)
  const lastTheme = useRef(theme);
  useEffect(() => {
    const themeChanged = lastTheme.current !== theme;
    lastTheme.current = theme;
    draw(false);
    if (themeChanged && !focusRef.current) focusNearby();
    /* eslint-disable-next-line */
  }, [places, theme]);

  // 방금 저장한 곳·목록에서 고른 곳으로 이동하고 미니 카드 띄우기 (마커 다시 그린 뒤에 실행되도록 위 효과 다음에 둠)
  useEffect(() => {
    if (!ready || !focusId) return;
    const p = allPlaces.find((x) => x.id === focusId);
    if (!p) return; // 아직 목록에 안 들어왔으면 다음 갱신 때
    nearSeq.current++; // 위치 기다리던 '내 근처 맞춤'이 있으면 취소
    if (p.lat != null) {
      mapRef.current.setLevel(4);
      centerOn(p, { animate: false });
      setClusterIds(null);
      setPeekId(p.id);
    }
    onFocused();
    /* eslint-disable-next-line */
  }, [ready, focusId, allPlaces]);

  function draw(fit) {
    const kakao = window.kakao;
    const map = mapRef.current;
    if (!kakao || !map) return;
    const cluster = clusterRef.current;
    if (cluster) cluster.clear();
    overlays.current.forEach((o) => o.setMap(null));
    overlays.current = [];
    pinNodes.current = new Map();
    ovIds.current = new Map();
    const bounds = new kakao.maps.LatLngBounds();
    let n = 0;
    placesRef.current.forEach((p) => {
      if (p.lat == null || p.lng == null) return;
      const t = THEMES[p.theme] || THEMES.etc;
      const node = document.createElement('div');
      node.className = `pin ${p.status === 'visited' ? 'visited' : ''}`;
      node.innerHTML =
        `<div class="label">${esc(p.name)}</div>` +
        `<div class="bubble" style="background:${t.color}"><span>${themeIconSvg(p.theme, { size: 20, color: '#fff', width: 2.2 })}</span></div>`;
      node.addEventListener('click', (e) => { e.stopPropagation(); centerOn(p); setClusterIds(null); setPeekId(p.id); });

      const pos = new kakao.maps.LatLng(p.lat, p.lng);
      const selected = p.id === peekIdRef.current;
      if (selected) node.classList.add('on');
      const ov = new kakao.maps.CustomOverlay({ position: pos, content: node, xAnchor: 0.5, yAnchor: 1, clickable: true, zIndex: selected ? 100 : 0 });
      pinNodes.current.set(p.id, { node, ov });
      ovIds.current.set(ov, p.id);
      if (!cluster) ov.setMap(map);
      overlays.current.push(ov);
      bounds.extend(pos);
      n++;
    });
    if (cluster) cluster.addMarkers(overlays.current);
    if (fit && n > 0) {
      if (n === 1) { map.setCenter(bounds.getSouthWest()); map.setLevel(4); }
      else map.setBounds(bounds, 50, 30, 30, 30);
    }
  }

  // 축척은 그대로 두고 그 장소가 지도 가운데보다 조금 위에 오게 (아래 미니 카드에 안 가리게)
  function centerOn(p, { animate = true } = {}) {
    const kakao = window.kakao, map = mapRef.current;
    if (!kakao || !map || p.lat == null) return;
    const proj = map.getProjection();
    const pt = proj.containerPointFromCoords(new kakao.maps.LatLng(p.lat, p.lng));
    // 폰: 지금 핀보다 PEEK_LIFT만큼 아래 지점을 가운데로 → 핀은 가운데에서 PEEK_LIFT만큼 위
    // PC: 오른쪽 상세 칸에 가리지 않게 핀을 남은 왼쪽 화면 가운데로
    const c = proj.coordsFromContainerPoint(isWide()
      ? new kakao.maps.Point(pt.x + SIDE_W / 2, pt.y)
      : new kakao.maps.Point(pt.x, pt.y + PEEK_LIFT));
    if (animate) map.panTo(c); else map.setCenter(c);
  }

  async function toggleVisited(p) {
    const visited = p.status === 'visited';
    if (!visited) { onVisit(p); return; } // 다녀옴은 별점·한줄평 시트로
    setPeekBusy(true);
    const { error } = await supabase.from('places').update({ status: visited ? 'want' : 'visited' }).eq('id', p.id);
    setPeekBusy(false);
    if (error) alert(error.message);
    else onChanged(visited ? '가고싶음으로 바꿨어요' : '다녀옴으로 표시했어요 🎉');
  }

  // 내 위치 파란 점 그리기 (위치는 myPos에 기억)
  function drawMyDot(lat, lng) {
    const kakao = window.kakao;
    myPos.current = { lat, lng };
    setMe((prev) => (prev && prev.lat === lat && prev.lng === lng ? prev : { lat, lng }));
    const ll = new kakao.maps.LatLng(lat, lng);
    if (myLoc.current) myLoc.current.setMap(null);
    const dot = document.createElement('div');
    dot.style.cssText = 'width:16px;height:16px;border-radius:50%;background:#2f80ff;border:3px solid #fff;box-shadow:0 0 0 6px rgba(47,128,255,.25)';
    myLoc.current = new kakao.maps.CustomOverlay({ position: ll, content: dot, xAnchor: 0.5, yAnchor: 0.5 });
    myLoc.current.setMap(mapRef.current);
    return ll;
  }

  // 테마 칩을 눌렀을 때: 내 위치와 근처의 그 테마 장소들이 한 화면에 보이게
  // 위치를 못 받으면 예전처럼 그 테마 핀 전체가 보이게
  function focusNearby() {
    const kakao = window.kakao;
    const map = mapRef.current;
    if (!kakao || !map) return;
    const seq = ++nearSeq.current;
    const fit = (me) => {
      if (seq !== nearSeq.current || !mapRef.current) return; // 그 사이 다른 칩·이동이 있었으면 무시
      if (!me) { draw(true); return; }
      const near = nearbyPlaces(me, placesRef.current);
      const bounds = new kakao.maps.LatLngBounds();
      bounds.extend(new kakao.maps.LatLng(me.lat, me.lng));
      near.forEach((p) => bounds.extend(new kakao.maps.LatLng(p.lat, p.lng)));
      if (near.length === 0) { map.setCenter(new kakao.maps.LatLng(me.lat, me.lng)); return; }
      map.setBounds(bounds, 60, 40, 40, 40);
      if (map.getLevel() < 4) map.setLevel(4); // 너무 확대되지 않게
    };
    if (myPos.current) { fit(myPos.current); return; } // 이미 아는 위치면 바로
    if (!navigator.geolocation) { fit(null); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (seq !== nearSeq.current || !mapRef.current) return;
        drawMyDot(pos.coords.latitude, pos.coords.longitude);
        fit(myPos.current);
      },
      () => fit(null),
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 600000 },
    );
  }

  // 내 위치 파란 점 + 그 위치로 이동. silent면 실패해도 알림 없음
  // move=false면 점만 찍고 화면은 그대로 (목록에서 고른 곳으로 가는 중일 때)
  function showMyLocation({ level, silent, move = true, fresh = false, force = false }) {
    if (!navigator.geolocation || !mapRef.current) return;
    const seq = nearSeq.current;
    navigator.geolocation.getCurrentPosition((pos) => {
      if (!mapRef.current) return;
      const ll = drawMyDot(pos.coords.latitude, pos.coords.longitude);
      // 조용히 부른 경우, 그 사이 장소 이동·테마 칩이 있었으면 화면은 건드리지 않음
      if (!move || (silent && !force && (focusRef.current || seq !== nearSeq.current))) return;
      mapRef.current.setLevel(level);
      mapRef.current.setCenter(ll);
    }, () => { if (!silent) alert('위치 권한을 허용해 주세요'); },
    // 처음 열 때는 최근 위치(10분 안)를 재사용해서 빠르게
    // fresh: 지도 탭을 다시 눌렀을 때는 30초 안 위치만 재사용
    silent ? { enableHighAccuracy: false, timeout: 6000, maximumAge: fresh ? 30000 : 600000 } : { enableHighAccuracy: true, timeout: 8000 });
  }

  function locate() { showMyLocation({ level: START_LEVEL, silent: false }); }

  // 장소로 이동해서 미니 카드 띄우기 (묶음이 풀리는 축척까지 확대)
  function goTo(p) {
    if (!mapRef.current || p.lat == null) return;
    nearSeq.current++; // 위치 기다리던 '내 근처 맞춤'이 있으면 취소
    // 묶여 보이는 축척이면 확대해서 바로 옮기고, 이미 핀이 보이는 축척이면 부드럽게 옮김
    if (mapRef.current.getLevel() >= CLUSTER_MIN_LEVEL) { mapRef.current.setLevel(4); centerOn(p, { animate: false }); }
    else centerOn(p);
    setClusterIds(null);
    setPeekId(p.id);
  }

  // 누른 묶음의 가고싶은 곳들 (다녀온 곳은 빼고, 이름순). 다 다녀온 곳이면 목록 없이 확대만
  const clusterPlaces = (clusterIds || [])
    .map((id) => allPlaces.find((p) => p.id === id))
    .filter((p) => p && p.status !== 'visited')
    .sort((a, b) => a.name.localeCompare(b.name));

  // 내 근처 가고싶은 곳 (지금 고른 테마 안에서, 3km 안 가까운 3곳). 위치를 모르거나 없으면 줄을 안 보여줌
  const nearWant = nearestWant(me, places, 3, 3);
  // 다음 데이트 카드: 캘린더 ♥ 날(오늘 이후 가장 가까운) + 그날 일정에 붙인 장소들
  const nextDate = useNextDate(allPlaces);
  const dateLabel = nextDate && nextDateLabel(nextDate.day, todayYmd());
  const showBottom = !peek && !clusterPlaces.length && (nearWant.length > 0 || !!dateLabel);

  return (
    <div className="screen home-screen">
      {header}
      <ThemeChips places={allPlaces} value={theme} onChange={pickTheme} className="home-chips" />
      <div className="map-card">
        <div ref={el} className="map" />
        {/* 지도 아래쪽 한 줄 (옆으로 넘김): 다음 데이트 카드 → 내 근처 가고싶은 곳. 미니 카드·묶음 목록이 뜨면 숨김
            카카오 로고·축척은 약관상 가리면 안 돼서 그 위로 띄움 (.near-strip) */}
        {showBottom && (
          <div className="near-strip" aria-label="다음 데이트와 내 근처 가고싶은 곳">
            {dateLabel && (() => {
              const ps = nextDate.places;
              const first = ps.find((p) => p.lat != null);
              return (
                <button className="near-item date-card" onClick={() => (first ? goTo(first) : onOpenCalendar?.())}>
                  <span className="date-card-day">♥ {dateLabel.date} <b>{dateLabel.when}</b></span>
                  {ps.length
                    ? <span className="near-name">📍 {ps[0].name}{ps.length > 1 ? ` 외 ${ps.length - 1}` : ''}</span>
                    : <span className="near-name sub">어디 갈까요? ›</span>}
                </button>
              );
            })()}
            {nearWant.length > 0 && <span className="near-strip-label">📍 내 근처</span>}
            {nearWant.map(({ p, km }) => (
              <button key={p.id} className="near-item" onClick={() => goTo(p)}>
                <ThemeIcon theme={p.theme} size={15} />
                <span className="near-name">{p.name}</span>
                <span className="near-km">{formatDistance(km)}</span>
              </button>
            ))}
          </div>
        )}
        {!peek && !clusterPlaces.length && <button className="fab-loc" onClick={locate} aria-label="내 위치">◎</button>}
        {!peek && clusterPlaces.length > 0 && (
          <div className="peek-card cluster-card side-panel">
            <button className="fab-loc" onClick={locate} aria-label="내 위치">◎</button>
            <button className="peek-x cluster-x" onClick={() => setClusterIds(null)} aria-label="닫기">✕</button>
            <div className="cluster-head">이 근처 {clusterPlaces.length}곳</div>
            <div className="cluster-list">
              {clusterPlaces.map((p) => (
                <button key={p.id} className="cluster-row" onClick={() => goTo(p)}>
                  <span className="em" style={{ background: (THEMES[p.theme] || THEMES.etc).color + '22' }}>
                    <ThemeIcon theme={p.theme} size={16} />
                  </span>
                  <span className="cluster-name">{p.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {peek && wide && (
          <div className="peek-card side-panel detail-panel">
            <button className="fab-loc" onClick={locate} aria-label="내 위치">◎</button>
            <DetailSheet key={`panel-${peek.id}`} panel place={peek} members={members}
              visits={visitsOf(peek.id)} visitsReady={visitsReady}
              onClose={() => setPeekId(null)} onChanged={onChanged} onVisit={onVisit}
              extra={peek.lat != null && (
                <button className="btn block" style={{ marginBottom: 10 }} onClick={() => setCourseId(peek.id)}>🧭 여기서 시작하는 코스</button>
              )} />
          </div>
        )}
        {peek && !wide && (() => {
          const t = THEMES[peek.theme] || THEMES.etc;
          const region = [peek.region_sido, peek.region_sigungu].filter(Boolean).join(' ') || peek.address || '';
          // 길찾기 대신 카카오맵 장소 페이지 (거기서 길찾기·리뷰·사진 다 볼 수 있음). 카카오 id가 없으면 원본 링크
          const kakaoView = peek.external_id ? `https://place.map.kakao.com/${peek.external_id}` : peek.source_url || null;
          const visited = peek.status === 'visited';
          return (
            <div className="peek-card">
              {/* 미니 카드가 떠 있을 땐 내 위치 버튼을 카드 바로 위로 올림 */}
              <button className="fab-loc" onClick={locate} aria-label="내 위치">◎</button>
              <div className="peek-top">
                <span className="em" style={{ background: t.color + '22' }}><ThemeIcon theme={peek.theme} size={20} /></span>
                <div className="body">
                  <div className="name">{peek.name}</div>
                  <div className="meta">
                    {visited && (peek.rating || peek.review || peek.visited_on)
                      ? <VisitLine place={peek} size={12} />
                      : <>{region}{peek.memo ? ` · ${peek.memo}` : ''}</>}
                  </div>
                </div>
                {/* 지금 상태 배지를 누르면 켜고 끄기 (가고싶음 → 다녀옴은 별점 창으로) */}
                <button className={`peek-status ${visited ? 'visited' : ''}`} disabled={peekBusy}
                  onClick={() => toggleVisited(peek)} aria-pressed={visited} aria-label="다녀옴 켜고 끄기">
                  {visited ? '✓ 다녀옴' : '가고싶음'}
                </button>
                <button className="peek-x" onClick={() => setPeekId(null)} aria-label="닫기">✕</button>
              </div>
              <div className="peek-actions">
                {kakaoView && <a className="btn sm" href={kakaoView} target="_blank" rel="noopener noreferrer">🗺️ 카카오맵</a>}
                {peek.lat != null && <button className="btn sm" onClick={() => setCourseId(peek.id)}>🧭 코스</button>}
                <button className="btn sm dark" onClick={() => onSelect(peek)}>상세 ›</button>
              </div>
            </div>
          );
        })()}
        {err && <div className="map-empty">{err}<br />카카오 개발자 콘솔에 이 사이트 도메인이 등록됐는지 확인해 주세요.</div>}
        {!err && allPlaces.length === 0 && (
          <div className="map-empty" style={{ pointerEvents: 'none' }}>
            <div className="map-empty-card"><div style={{ fontSize: 34 }}>🗺️</div>아래 ＋ 버튼으로<br />첫 장소를 추가해 보세요</div>
          </div>
        )}
      </div>
      {courseStart && (
        <CourseSheet
          start={courseStart}
          places={allPlaces}
          onClose={() => setCourseId(null)}
          onPick={(p) => {
            // 코스에서 고른 곳으로 지도 이동 + 미니 카드
            setCourseId(null);
            if (mapRef.current && mapRef.current.getLevel() >= CLUSTER_MIN_LEVEL) mapRef.current.setLevel(4); // 묶음이 풀리게
            centerOn(p);
            setPeekId(p.id);
          }}
        />
      )}
    </div>
  );
}
