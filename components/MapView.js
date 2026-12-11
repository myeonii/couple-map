'use client';
import { useEffect, useRef, useState } from 'react';
import { THEMES, nearestWant, nearbyPlaces, formatDistance, pinFirst, dropSavedDocs, distanceKm } from '@/lib/places';
import { supabase } from '@/lib/supabase';
import { VisitLine } from './VisitSheet';
import ThemeIcon, { themeIconSvg, clawIconSvg, ClawIcon } from './ThemeIcon';
import CourseSheet from './CourseSheet';
import DetailSheet from './DetailSheet';
import { saveLastPos } from './lastPos';

const CLAW_RADIUS = 3000; // '뽑기방' 버튼: 지도 가운데에서 이 거리(m) 안을 찾음
const CLAW_COLOR = '#ff6b9d'; // 뽑기방 핀 색 (우리 테마 색과 안 겹치게 분홍)
const CLAW_FIT = 8;       // 처음 켤 때 지도에 맞출 가까운 뽑기방 수
const CLAW_MOVE_KM = 1;   // 켜 둔 채 지도를 이만큼 넘게 옮기면 새 가운데로 다시 찾음
const START_LEVEL = 9; // 처음 지도·내 위치 버튼 축척 (숫자가 클수록 넓게 보임)

let sdkPromise = null;
function loadKakao() {
  if (typeof window === 'undefined') return Promise.reject();
  if (window.kakao?.maps?.LatLng) return Promise.resolve(window.kakao);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${process.env.NEXT_PUBLIC_KAKAO_JS_KEY}&autoload=false&libraries=clusterer,services`;
    s.async = true;
    s.onload = () => window.kakao.maps.load(() => resolve(window.kakao));
    s.onerror = () => { sdkPromise = null; reject(new Error('카카오맵을 불러오지 못했어요')); };
    document.head.appendChild(s);
  });
  return sdkPromise;
}

// 핀 묶음(클러스터): 이 축척보다 넓게 볼 때만 가까운 핀을 숫자 동그라미로 묶음
const CLUSTER_MIN_LEVEL = 7; // 축척 7(약 1km 눈금)부터 묶음. 6 이하로 가까이 보면 다 핀으로
const NEAR_MAX = 10;   // 위 '내 근처' 줄에 보여 줄 가고싶은 곳 수 (3km 안, 옆으로 밀어서 봄)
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

// chips: page.js가 만든 테마 칩 줄, chipKey: 칩이 바뀌면 달라지는 값, themeOn: 칩으로 거르는 중인지
export default function MapView({ places, allPlaces, members = [], chips, chipKey = '', themeOn = false, onSelect, header, focusId, onFocused, onChanged, onVisit, closeSignal, resetSignal, viewSwitch, onFocusHidden, onVisibleChange, visitsOf = () => [], visitsReady = false, onAddPlace }) {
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
  // 칩 숫자용: 지금 지도 화면 안에 있는 장소 id들을 page에 알려 줌 (칩과 상관없이 전체 장소 기준, 바뀔 때만)
  const allRef = useRef(allPlaces);
  allRef.current = allPlaces;
  const visibleKey = useRef('');
  const onVisibleRef = useRef(onVisibleChange);
  onVisibleRef.current = onVisibleChange;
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
  // 뽑기방: 버튼을 누르면 지도 가운데 근처 인형뽑기방(카카오 검색, 저장한 곳 빼고)을 따로 작은 핀으로
  const [claw, setClaw] = useState(null);         // null(꺼짐) | 'busy' | 검색 결과 docs 배열
  const [clawPick, setClawPick] = useState(null); // 누른 뽑기방 핀 → 아래 작은 카드
  const clawOverlays = useRef([]);
  const clawClusterRef = useRef(null);
  const clawNodes = useRef(new Map()); // 카카오 id → { node, ov } (고른 핀 표시용)
  const clawSeq = useRef(0);        // 검색 요청 번호 (늦게 온 결과 버림)
  const clawCenter = useRef(null);  // 마지막으로 찾은 지도 가운데 (null이면 꺼짐)
  const clawFitting = useRef(false); // 처음 켤 때 지도를 맞추는 중 (그 움직임으론 다시 찾지 않음)
  const clawFollow = useRef(null);
  const allPlacesRef = useRef(allPlaces);
  allPlacesRef.current = allPlaces;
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
    if (a) { a.node.classList.remove('on'); a.ov.setZIndex(2); }
    const b = peekId && pinNodes.current.get(peekId);
    if (b) { b.node.classList.add('on'); b.ov.setZIndex(100); } // 고른 핀을 다른 핀들 위로
    peekIdRef.current = peekId;
    // 우리 핀(음식점 등)을 고르면 뽑기방 보기는 꺼짐 (핀·버튼 상태 다 풀림)
    if (peekId && clawCenter.current) clearClaw();
  }, [peekId]);
  // 우리 묶음을 눌러 목록이 떠도 마찬가지
  useEffect(() => { if (clusterIds && clawCenter.current) clearClaw(); /* eslint-disable-next-line */ }, [clusterIds]);

  // 뽑기방을 켜 두면 우리 핀은 흐리게 (뽑기방이 눈에 들어오게. 고른 우리 핀은 그대로) → CSS .map.claw-on
  useEffect(() => { el.current?.classList.toggle('claw-on', !!claw && claw !== 'busy'); }, [claw]);

  // 고른 뽑기방 핀도 우리 핀처럼 크게(.on)·맨 위로
  const clawPickRef = useRef(null);
  useEffect(() => {
    const prev = clawPickRef.current && clawNodes.current.get(clawPickRef.current);
    if (prev) { prev.node.classList.remove('on'); prev.ov.setZIndex(1); }
    const cur = clawPick && clawNodes.current.get(String(clawPick.id));
    if (cur) { cur.node.classList.add('on'); cur.ov.setZIndex(100); }
    clawPickRef.current = clawPick ? String(clawPick.id) : null;
  }, [clawPick]);

  // 바깥(다녀온 기록 저장 등)에서 '다 닫기' 신호가 오면 미니 카드도 닫기
  useEffect(() => { if (closeSignal) { setPeekId(null); setClusterIds(null); setClawPick(null); } }, [closeSignal]);

  // 지도 탭을 다시 누르면: 미니 카드 닫고 내 위치를 새로 받아서 그리로 (처음 열릴 때는 아래 지도 생성에서 처리)
  const firstReset = useRef(resetSignal);
  useEffect(() => {
    if (!ready || resetSignal === firstReset.current) return;
    firstReset.current = resetSignal;
    setPeekId(null);
    setClusterIds(null);
    clearClaw(); // 뽑기방 핀도 끔
    nearSeq.current++; // 위치 기다리던 테마 칩 맞춤은 취소
    showMyLocation({ level: START_LEVEL, silent: true, fresh: true, force: true }); // 같이 바뀐 테마 '전체' 맞춤보다 우선
    /* eslint-disable-next-line */
  }, [resetSignal, ready]);

  // 칩을 누르면 그 테마로 거르고 오른쪽 목록을 열기. 열린 칩을 다시 누르면 닫기
  // 칩을 누르면 그 테마만, 이미 고른 칩을 다시 누르면 전체로
  // 테마 칩을 바꾸면 떠 있던 미니 카드·묶음 목록은 닫음 (다른 테마 곳이 남아 있으면 헷갈림)
  // 칩으로 거르는 중인데 지금 지도 화면 안에 맞는 핀이 하나도 없으면 '다 보기' 버튼 (지도를 멈출 때마다 다시 봄)
  // 칩을 눌러도 지도는 보던 자리 그대로 두고, 옮길지는 이 버튼으로 내가 정함
  const themeOnRef = useRef(themeOn);
  themeOnRef.current = themeOn;
  const [noneHere, setNoneHere] = useState(false);
  function checkHere() {
    const kakao = window.kakao, map = mapRef.current;
    if (!kakao || !map || !themeOnRef.current) { setNoneHere(false); return; }
    const b = map.getBounds();
    const pts = placesRef.current.filter((p) => p.lat != null && p.lng != null);
    setNoneHere(pts.length > 0 && !pts.some((p) => b.contain(new kakao.maps.LatLng(p.lat, p.lng))));
  }
  // 칩을 켰는데 지금 화면에 그 장소가 세 곳도 안 되면(타지 등): 지도 가운데 근처 5km 안 곳들,
  // 그것도 세 곳이 안 되면 가장 가까운 세 곳까지 보이게 넓힘. 이미 충분히 보이면 지도는 그대로
  function widenIfFew() {
    const kakao = window.kakao, map = mapRef.current;
    if (!kakao || !map) return;
    const b = map.getBounds();
    const pts = placesRef.current.filter((p) => p.lat != null && p.lng != null);
    if (!pts.length || pts.filter((p) => b.contain(new kakao.maps.LatLng(p.lat, p.lng))).length >= 3) return;
    const c = map.getCenter();
    const near = nearbyPlaces({ lat: c.getLat(), lng: c.getLng() }, pts, { radiusKm: 5, min: 3, max: 10 });
    if (!near.length) return;
    nearSeq.current++; // 위치 기다리던 맞춤이 있으면 취소
    const bounds = new kakao.maps.LatLngBounds();
    bounds.extend(c);
    near.forEach((p) => bounds.extend(new kakao.maps.LatLng(p.lat, p.lng)));
    map.setBounds(bounds, 110, 40, 60, 40); // 위: 내 근처 줄 + 핀 이름표
    if (map.getLevel() < 4) map.setLevel(4);
  }
  function reportVisible() {
    const kakao = window.kakao, map = mapRef.current;
    if (!kakao || !map) return;
    const b = map.getBounds();
    const withPos = allRef.current.filter((p) => p.lat != null && p.lng != null);
    const ids = withPos.filter((p) => b.contain(new kakao.maps.LatLng(p.lat, p.lng))).map((p) => p.id);
    if (!onVisibleRef.current) return;
    const key = ids.join(',');
    if (key === visibleKey.current) return;
    visibleKey.current = key;
    onVisibleRef.current(ids);
  }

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
      // 우리 묶음 동그라미는 뽑기방 핀(1)·우리 핀(2)보다 위로 (안 그러면 뽑기방 핀이 숫자를 가림)
      kakao.maps.event.addListener(clusterRef.current, 'clustered', (cs) => {
        cs.forEach((c) => c.getClusterMarker?.()?.setZIndex?.(3));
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
        // 묶인 핀들이 '목록 위쪽(폰) / 목록 왼쪽(PC) 남은 화면'에 다 들어오게 지도 범위를 맞춤
        // (예전엔 확대 기준점을 계산해서 한 번에 확대했는데, 축척에 따라 계산이 틀어져 엉뚱한 곳으로 확대됐음)
        const lv = map.getLevel();
        const wide = isWide(); // PC: 목록이 오른쪽 / 폰: 목록이 아래
        const bounds = new kakao.maps.LatLngBounds();
        ms.forEach((m) => bounds.extend(m.getPosition()));
        // 여백: 위 = 내 근처 줄 + 핀 이름표, 아래 = 목록 카드(폰), 오른쪽 = 목록 칸(PC)
        map.setBounds(bounds, 90, wide ? SIDE_W + 40 : 40, wide ? 40 : LIST_H + 50, 40);
        // 핀이 붙어 있어도 축척 4보다 더 들어가지는 않고, 묶음이 풀리게 최소 한 단계는 확대
        // (묶음은 축척 CLUSTER_MIN_LEVEL(7) 이상에서만 생기니 lv - 1 ≥ 6 > CLUSTER_ZOOM_MIN)
        const after = map.getLevel();
        if (after < CLUSTER_ZOOM_MIN || after >= lv) {
          const sw = bounds.getSouthWest(), ne = bounds.getNorthEast();
          const mid = new kakao.maps.LatLng((sw.getLat() + ne.getLat()) / 2, (sw.getLng() + ne.getLng()) / 2);
          map.setLevel(Math.min(Math.max(after, CLUSTER_ZOOM_MIN), lv - 1), { anchor: mid });
        }
      });
      draw(false);
      setReady(true);
      kakao.maps.event.addListener(mapRef.current, 'click', () => { setPeekId(null); setClusterIds(null); setClawPick(null); });
      // 멀리 볼 때(묶음이 생기는 축척): 혼자 있는 핀도 이름표 없이 작은 점으로 (숫자 묶음과 섞여 어색하지 않게)
      // 가까이 확대하면 다시 이름표 달린 핀. 고른 핀(.on)은 멀리서도 이름 보임 → CSS .map.far
      const markFar = () => el.current?.classList.toggle('far', mapRef.current.getLevel() >= CLUSTER_MIN_LEVEL);
      markFar();
      kakao.maps.event.addListener(mapRef.current, 'zoom_changed', markFar);
      kakao.maps.event.addListener(mapRef.current, 'idle', () => { checkHere(); reportVisible(); clawFollow.current?.(); });
      // 처음엔 내 위치 기준으로 (권한 거절·실패하면 조용히 서울 그대로)
      // 고른 장소로 가는 중이면 화면은 그 장소에 두고 내 위치 점만 찍기
      showMyLocation({ level: START_LEVEL, silent: true, move: !focusRef.current });
    }).catch((e) => setErr(e?.message || '지도 로딩 실패'));
    // 카드 크기가 바뀌면(화면 회전, 주소창 등) 지도 다시 맞추기
    // PC에서 오른쪽 칸(장소 추가 등)이 열려 지도 폭만 바뀔 때도 → 지도 칸 자체 크기를 지켜봄
    const onResize = () => mapRef.current?.relayout();
    window.addEventListener('resize', onResize);
    const ro = typeof ResizeObserver !== 'undefined' && el.current ? new ResizeObserver(onResize) : null;
    if (ro) ro.observe(el.current);
    return () => { alive = false; window.removeEventListener('resize', onResize); ro?.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 장소·칩이 바뀌면 마커만 다시 그림 (지도는 보던 자리 그대로). 칩이 바뀌면 떠 있던 미니 카드·묶음 목록은 닫음
  const lastChip = useRef(chipKey);
  useEffect(() => {
    const chipChanged = lastChip.current !== chipKey;
    lastChip.current = chipKey;
    if (chipChanged) { setPeekId(null); setClusterIds(null); }
    draw(false);
    if (chipChanged && themeOnRef.current && !focusRef.current) widenIfFew();
    checkHere();
    reportVisible();
    /* eslint-disable-next-line */
  }, [places, chipKey, allPlaces]);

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
      // 크기 0짜리 고정점(.pin-anchor)을 좌표에 두고, 핀은 CSS로 그 점의 가운데 위에 붙임
      // (카카오는 처음 그릴 때 잰 크기로 xAnchor·yAnchor 위치를 잡는데, 멀리 볼 땐 작은 점이던 핀이
      //  가까이서 이름표 달린 큰 핀으로 바뀌면 옛 크기 기준이 남아 오른쪽 아래로 쏠렸음)
      const anchor = document.createElement('div');
      anchor.className = 'pin-anchor';
      const shift = document.createElement('div');
      shift.className = 'pin-shift';
      shift.appendChild(node);
      anchor.appendChild(shift);
      const ov = new kakao.maps.CustomOverlay({ position: pos, content: anchor, xAnchor: 0, yAnchor: 0, clickable: true, zIndex: selected ? 100 : 2 }); // 뽑기방 핀(1)보다 위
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
    saveLastPos({ lat, lng }); // 추억 남기기 등에서 위치를 못 받을 때 기준으로
    setMe((prev) => (prev && prev.lat === lat && prev.lng === lng ? prev : { lat, lng }));
    const ll = new kakao.maps.LatLng(lat, lng);
    if (myLoc.current) myLoc.current.setMap(null);
    const dot = document.createElement('div');
    dot.style.cssText = 'width:16px;height:16px;border-radius:50%;background:#2f80ff;border:3px solid #fff;box-shadow:0 0 0 6px rgba(47,128,255,.25)';
    myLoc.current = new kakao.maps.CustomOverlay({ position: ll, content: dot, xAnchor: 0.5, yAnchor: 0.5 });
    myLoc.current.setMap(mapRef.current);
    return ll;
  }

  // 내 위치 파란 점 + 그 위치로 이동. silent면 실패해도 알림 없음
  // move=false면 점만 찍고 화면은 그대로 (목록에서 고른 곳으로 가는 중일 때)
  function showMyLocation({ level, silent, move = true, fresh = false, force = false }) {
    if (!navigator.geolocation || !mapRef.current) return;
    const seq = nearSeq.current;
    const got = (pos) => {
      if (!mapRef.current) return;
      const ll = drawMyDot(pos.coords.latitude, pos.coords.longitude);
      // 조용히 부른 경우, 그 사이 장소 이동·테마 칩이 있었으면 화면은 건드리지 않음
      if (!move || (silent && !force && (focusRef.current || seq !== nearSeq.current))) return;
      mapRef.current.setLevel(level);
      mapRef.current.setCenter(ll);
    };
    // 실패 알림은 이유대로: 권한 거절(1)만 권한 안내. 실내·LTE에서 GPS를 제때 못 잡은 것(2·3)까지
    // '권한을 허용해 주세요'라고 해서 헷갈렸음
    const fail = (err) => {
      if (silent) return;
      alert(err?.code === 1
        ? '위치 권한이 꺼져 있어요. 설정에서 이 앱(브라우저)의 위치 접근을 허용해 주세요'
        : '지금 위치를 못 잡았어요. 잠시 뒤 다시 눌러 주세요');
    };
    navigator.geolocation.getCurrentPosition(got, (err) => {
      // ◎(정확한 위치)가 8초 안에 안 잡히면 덜 정확해도 빨리 오는 위치(5분 안)로 한 번 더
      if (silent || err?.code === 1) { fail(err); return; }
      navigator.geolocation.getCurrentPosition(got, fail, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
    },
    // 처음 열 때는 최근 위치(10분 안)를 재사용해서 빠르게
    // fresh: 지도 탭을 다시 눌렀을 때는 30초 안 위치만 재사용
    silent ? { enableHighAccuracy: false, timeout: 6000, maximumAge: fresh ? 30000 : 600000 } : { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 });
  }

  // 내 위치 버튼: 열려 있던 미니 카드·상세 칸·묶음 카드는 닫고 내 위치로
  function clearClaw() {
    clawSeq.current++; // 오던 검색 결과는 버림
    clawCenter.current = null;
    clawClusterRef.current?.clear();
    clawOverlays.current.forEach((o) => o.setMap(null));
    clawOverlays.current = [];
    clawNodes.current.clear();
    setClaw(null); setClawPick(null);
  }

  // 뽑기방 핀 묶음: 우리 핀처럼 멀리 보면 숫자 동그라미로 묶음 (분홍, 우리 묶음 아래에 깔림)
  // 누르면 묶인 뽑기방이 다 보이게 확대 (그 움직임으론 다시 찾지 않음)
  function clawCluster() {
    const kakao = window.kakao, map = mapRef.current;
    if (clawClusterRef.current) return clawClusterRef.current;
    const cc = new kakao.maps.MarkerClusterer({
      map, averageCenter: true, minLevel: CLUSTER_MIN_LEVEL, disableClickZoom: true, gridSize: 50,
      calculator: CLUSTER_STEPS,
      styles: [
        clusterStyle(28, 12, '#ff9cbf'),
        clusterStyle(34, 13, '#ff86b0'),
        clusterStyle(40, 14, '#ff6b9d'),
        clusterStyle(46, 15, '#f2558a'),
        clusterStyle(52, 16, '#e04178'),
      ],
    });
    kakao.maps.event.addListener(cc, 'clustered', (cs) => {
      cs.forEach((c) => c.getClusterMarker?.()?.setZIndex?.(1));
    });
    kakao.maps.event.addListener(cc, 'clusterclick', (c) => {
      const ms = [...c.getMarkers()];
      if (!ms.length) return;
      const bounds = new kakao.maps.LatLngBounds();
      ms.forEach((m) => bounds.extend(m.getPosition()));
      clawFitting.current = true;
      map.setBounds(bounds, 80, 60, 80, 60);
      if (map.getLevel() >= CLUSTER_MIN_LEVEL) map.setLevel(CLUSTER_MIN_LEVEL - 1, { anchor: bounds.getCenter?.() || map.getCenter() });
    });
    clawClusterRef.current = cc;
    return cc;
  }

  // 지도 가운데 근처 뽑기방을 찾아 핀으로 (최대 45곳, 가까운 순)
  // fit: 처음 켤 때만 가까운 몇 곳이 보이게 지도를 맞춤. 지도를 옮겨서 다시 찾을 땐 지도는 그대로 두고 핀만 바꿈
  // from: 찾을 기준점 (우리 핀을 보고 있었으면 그 장소, 아니면 지금 지도 가운데)
  function searchClaw({ fit, from }) {
    const kakao = window.kakao, map = mapRef.current;
    if (!map || !kakao?.maps?.services) return;
    const seq = ++clawSeq.current;
    const center = from ? new kakao.maps.LatLng(from.lat, from.lng) : map.getCenter();
    clawCenter.current = { lat: center.getLat(), lng: center.getLng() };
    if (fit) setClaw('busy');
    const ps = new kakao.maps.services.Places();
    const found = [];
    const done = () => {
      if (seq !== clawSeq.current) return; // 그 사이 또 옮겼거나 껐음
      const docs = dropSavedDocs(found, allPlacesRef.current);
      if (fit && !docs.length) { clawCenter.current = null; setClaw(null); alert(`이 근처 ${CLAW_RADIUS / 1000}km 안엔 뽑기방이 없어요`); return; }
      const cc = clawCluster();
      cc.clear();
      clawOverlays.current.forEach((o) => o.setMap(null));
      clawNodes.current.clear();
      const bounds = new kakao.maps.LatLngBounds();
      // 지도는 기준점 + 가까운 CLAW_FIT곳만 보이게 (45곳 다 맞추면 3km 넘게 넓어져 보던 동네를 잃음)
      bounds.extend(center);
      clawOverlays.current = docs.map((d, i) => {
        const pos = new kakao.maps.LatLng(Number(d.y), Number(d.x));
        if (i < CLAW_FIT) bounds.extend(pos);
        const anchor = document.createElement('div');
        anchor.className = 'pin-anchor';
        // 생김새·동작은 우리 핀과 똑같이 (이름표 + 물방울, 멀리선 점, 누르면 가운데로·크게). 색만 분홍, 우리 핀(2) 아래로 깔림
        const node = document.createElement('div');
        node.className = 'pin claw';
        node.innerHTML =
          `<div class="label">${esc(d.place_name)}</div>` +
          `<div class="bubble" style="background:${CLAW_COLOR}"><span>${clawIconSvg({ size: 20, color: '#fff', width: 2.2 })}</span></div>`;
        node.addEventListener('click', (e) => {
          e.stopPropagation();
          setPeekId(null); setClusterIds(null);
          centerOn({ lat: Number(d.y), lng: Number(d.x) });
          setClawPick(d);
        });
        const shift = document.createElement('div');
        shift.className = 'pin-shift';
        shift.appendChild(node);
        anchor.appendChild(shift);
        const picked = clawPickRef.current === String(d.id);
        if (picked) node.classList.add('on');
        const ov = new kakao.maps.CustomOverlay({ position: pos, content: anchor, xAnchor: 0, yAnchor: 0, clickable: true, zIndex: picked ? 100 : 1 });
        clawNodes.current.set(String(d.id), { node, ov });
        return ov;
      });
      cc.addMarkers(clawOverlays.current);
      setClaw(docs);
      if (fit) { clawFitting.current = true; map.setBounds(bounds, 60, 40, 60, 40); }
    };
    const onPage = (data, status, page) => {
      if (seq !== clawSeq.current) return;
      if (status === kakao.maps.services.Status.OK) found.push(...data);
      if (status === kakao.maps.services.Status.ERROR) {
        if (fit) { clawCenter.current = null; setClaw(null); alert('뽑기방을 찾지 못했어요. 잠시 뒤 다시 눌러 주세요'); }
        return;
      }
      if (status === kakao.maps.services.Status.OK && page?.hasNextPage && page.current < 3) page.nextPage();
      else done();
    };
    ps.keywordSearch('인형뽑기', onPage, { location: center, radius: CLAW_RADIUS, sort: kakao.maps.services.SortBy.DISTANCE });
  }

  // 뽑기방 버튼: 켜져 있으면 끄고, 꺼져 있으면 지금 지도 가운데 기준으로 찾기
  function toggleClaw() {
    if (claw) { clearClaw(); return; }
    // 우리 핀을 보던 중이면 그 장소 근처를 찾음 (지도 가운데는 카드 자리만큼 비켜 있어서)
    const from = peek && peek.lat != null ? { lat: peek.lat, lng: peek.lng } : null;
    setPeekId(null); setClusterIds(null);
    searchClaw({ fit: true, from });
  }

  // 켜 둔 채 지도를 옮기면(멈출 때마다 'idle') 지난번 찾은 자리에서 1km 넘게 벗어났을 때 새 가운데로 다시 찾음
  // 처음 켤 때 찾은 곳에 맞춰 지도를 움직인 건 빼고
  clawFollow.current = () => {
    const map = mapRef.current;
    if (!map || !clawCenter.current) return;
    const c = map.getCenter();
    if (clawFitting.current) { clawFitting.current = false; clawCenter.current = { lat: c.getLat(), lng: c.getLng() }; return; }
    if (distanceKm(clawCenter.current.lat, clawCenter.current.lng, c.getLat(), c.getLng()) > CLAW_MOVE_KM) searchClaw({ fit: false });
  };

  function locate() { setPeekId(null); setClusterIds(null); setClawPick(null); showMyLocation({ level: START_LEVEL, silent: false }); }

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

  // 내 근처 가고싶은 곳 (지금 고른 테마 안에서, 3km 안 가까운 NEAR_MAX곳). 위치를 모르거나 없으면 줄을 안 보여줌
  // 고른 곳(미니 카드)은 맨 앞으로 + 줄을 처음으로 되감아서 바로 보이게
  // 내 근처 줄은 칩과 상관없이 늘 전체 장소에서 (칩으로 거르면 근처에 없을 때 줄이 통째로 사라져서)
  // 3km 안에 세 곳도 안 되면(타지 등) 멀어도 가까운 순으로 (줄이 비지 않게)
  const nearWant = pinFirst(nearestWant(me, allPlaces, NEAR_MAX, 3, 3), (x) => x.p.id === peekId);
  const nearScroll = useRef(null);
  useEffect(() => { nearScroll.current?.scrollTo({ left: 0, behavior: 'smooth' }); }, [peekId]);

  // 내 위치 ◎ + 그 왼쪽 뽑기방 버튼: 미니 카드·묶음 목록·상세 칸이 떠 있어도 같이 따라다님
  // (예전엔 카드가 뜨면 뽑기방 버튼이 숨어서 켜 둔 걸 끌 수가 없었음)
  const clawOn = !!claw && claw !== 'busy';
  const locBtns = (
    <>
      <button className="fab-loc" onClick={locate} aria-label="내 위치">◎</button>
      <button className={`fab-claw ${clawOn ? 'on' : ''}`} onClick={toggleClaw} disabled={claw === 'busy'}
        aria-pressed={clawOn} aria-label="근처 뽑기방 보기">
        <ClawIcon size={16} color={clawOn ? '#fff' : CLAW_COLOR} />
        {claw === 'busy' ? '찾는 중…' : clawOn ? <>뽑기방 {claw.length} <span className="fab-claw-x">✕</span></> : '뽑기방'}
      </button>
    </>
  );

  return (
    <div className="screen home-screen">
      {header}
      {chips}
      {viewSwitch}
      <div className="map-card">
        <div ref={el} className="map" />
        {/* 내 근처 가고싶은 곳: 지도 위쪽에 떠 있는 한 줄 */}
        {nearWant.length > 0 && (
          <div className="near-strip" aria-label="내 근처 가고싶은 곳">
            {/* '내 근처' 이름표는 제자리, 옆 칩들만 옆으로 밀림 */}
            <span className="near-strip-label">📍 내 근처</span>
            <div className="near-scroll" ref={nearScroll}>
              {nearWant.map(({ p, km }) => (
                // 지금 칩에 걸러져 핀이 없는 곳이면 칩을 풀고 그곳으로 (page의 focusId 흐름)
                <button key={p.id} className={`near-item ${peekId === p.id ? 'on' : ''}`}
                  onClick={() => (places.some((x) => x.id === p.id) ? goTo(p) : onFocusHidden?.(p))}>
                  <ThemeIcon theme={p.theme} size={15} />
                  <span className="near-name">{p.name}</span>
                  <span className="near-km">{formatDistance(km)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {noneHere && (
          <button className="map-none-here" onClick={() => { nearSeq.current++; draw(true); }}>
            이 화면엔 고른 곳이 없어요 · <b>다 보기 ›</b>
          </button>
        )}
        {!peek && !clusterPlaces.length && !clawPick && locBtns}
        {clawPick && !peek && (() => {
          const d = clawPick;
          const from = myPos.current;
          const km = from ? distanceKm(from.lat, from.lng, Number(d.y), Number(d.x)) : null;
          return (
            <div className="peek-card">
              {locBtns}
              <div className="peek-top">
                <span className="em" style={{ background: CLAW_COLOR + '22' }}><ClawIcon size={20} color={CLAW_COLOR} /></span>
                <div className="body">
                  <div className="name">{d.place_name}</div>
                  <div className="meta">{[km != null && formatDistance(km), d.road_address_name || d.address_name].filter(Boolean).join(' · ')}</div>
                </div>
                <button className="peek-x" onClick={() => setClawPick(null)} aria-label="닫기">✕</button>
              </div>
              <div className="peek-actions">
                {d.place_url && <a className="btn sm" href={d.place_url} target="_blank" rel="noopener noreferrer">카카오맵</a>}
                <a className="btn sm" href={`https://map.kakao.com/link/to/${encodeURIComponent(d.place_name)},${d.y},${d.x}`}
                  target="_blank" rel="noopener noreferrer">길찾기</a>
                {onAddPlace && d.place_url && <button className="btn sm dark" onClick={() => onAddPlace(d.place_url)}>저장하기</button>}
              </div>
            </div>
          );
        })()}
        {!peek && clusterPlaces.length > 0 && (
          <div className="peek-card cluster-card side-panel">
            {locBtns}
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
            {locBtns}
            <DetailSheet key={`panel-${peek.id}`} panel place={peek} members={members}
              visits={visitsOf(peek.id)} visitsReady={visitsReady}
              onClose={() => setPeekId(null)} onChanged={onChanged} onVisit={onVisit}
              onCourse={(p) => setCourseId(p.id)} />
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
              {locBtns}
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
                {kakaoView && <a className="btn sm" href={kakaoView} target="_blank" rel="noopener noreferrer">카카오맵</a>}
                {/* 코스는 잘 안 써서 상세 창으로 옮기고, 그 자리엔 길찾기 */}
                {peek.lat != null && (
                  <a className="btn sm" href={`https://map.kakao.com/link/to/${encodeURIComponent(peek.name)},${peek.lat},${peek.lng}`}
                    target="_blank" rel="noopener noreferrer">길찾기</a>
                )}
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
