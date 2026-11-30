'use client';
import { useEffect, useRef, useState } from 'react';
import { THEMES } from '@/lib/places';
import { ThemeChips } from './Filters';

const START_LEVEL = 9; // 처음 지도·내 위치 버튼 축척 (숫자가 클수록 넓게 보임)

let sdkPromise = null;
function loadKakao() {
  if (typeof window === 'undefined') return Promise.reject();
  if (window.kakao?.maps?.LatLng) return Promise.resolve(window.kakao);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${process.env.NEXT_PUBLIC_KAKAO_JS_KEY}&autoload=false`;
    s.async = true;
    s.onload = () => window.kakao.maps.load(() => resolve(window.kakao));
    s.onerror = () => { sdkPromise = null; reject(new Error('카카오맵을 불러오지 못했어요')); };
    document.head.appendChild(s);
  });
  return sdkPromise;
}

function esc(s = '') {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export default function MapView({ places, allPlaces, theme, setTheme, onSelect, header, focusId, onFocused }) {
  const el = useRef(null);
  const mapRef = useRef(null);
  const overlays = useRef([]);
  const myLoc = useRef(null);
  const [err, setErr] = useState('');
  const [ready, setReady] = useState(false);
  const focusRef = useRef(focusId); // 저장 직후 이동할 곳이 있으면 내 위치로 덮어쓰지 않기
  focusRef.current = focusId;
  const [panel, setPanel] = useState(false);

  // 칩을 누르면 그 테마로 거르고 오른쪽 목록을 열기. 열린 칩을 다시 누르면 닫기
  function pickTheme(k) {
    if (k === theme) setPanel((v) => !v);
    else { setTheme(k); setPanel(true); }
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
      draw(false);
      setReady(true);
      // 처음엔 내 위치 기준으로 (권한 거절·실패하면 조용히 서울 그대로)
      if (!focusRef.current) showMyLocation({ level: START_LEVEL, silent: true });
    }).catch((e) => setErr(e?.message || '지도 로딩 실패'));
    // 카드 크기가 바뀌면(화면 회전, 주소창 등) 지도 다시 맞추기
    const onResize = () => mapRef.current?.relayout();
    window.addEventListener('resize', onResize);
    return () => { alive = false; window.removeEventListener('resize', onResize); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 장소가 바뀌면 마커만 다시 그림. 테마 필터를 직접 바꿨을 때만 핀이 다 보이게 화면 맞춤
  const lastTheme = useRef(theme);
  useEffect(() => {
    const themeChanged = lastTheme.current !== theme;
    lastTheme.current = theme;
    draw(themeChanged);
    /* eslint-disable-next-line */
  }, [places, theme]);

  // 방금 저장한 장소로 이동 (마커 다시 그린 뒤에 실행되도록 위 효과 다음에 둠)
  useEffect(() => {
    if (!ready || !focusId) return;
    const p = allPlaces.find((x) => x.id === focusId);
    if (!p) return; // 아직 목록에 안 들어왔으면 다음 갱신 때
    if (p.lat != null) {
      mapRef.current.setLevel(4);
      mapRef.current.setCenter(new window.kakao.maps.LatLng(p.lat, p.lng));
    }
    onFocused();
    /* eslint-disable-next-line */
  }, [ready, focusId, allPlaces]);

  function draw(fit) {
    const kakao = window.kakao;
    const map = mapRef.current;
    if (!kakao || !map) return;
    overlays.current.forEach((o) => o.setMap(null));
    overlays.current = [];
    const bounds = new kakao.maps.LatLngBounds();
    let n = 0;
    places.forEach((p) => {
      if (p.lat == null || p.lng == null) return;
      const t = THEMES[p.theme] || THEMES.etc;
      const node = document.createElement('div');
      node.className = `pin ${p.status === 'visited' ? 'visited' : ''}`;
      node.innerHTML =
        `<div class="label">${esc(p.name)}</div>` +
        `<div class="bubble" style="background:${t.color}"><span>${t.emoji}</span></div>`;
      node.addEventListener('click', () => onSelect(p));
      const pos = new kakao.maps.LatLng(p.lat, p.lng);
      const ov = new kakao.maps.CustomOverlay({ position: pos, content: node, xAnchor: 0.5, yAnchor: 1, clickable: true });
      ov.setMap(map);
      overlays.current.push(ov);
      bounds.extend(pos);
      n++;
    });
    if (fit && n > 0) {
      if (n === 1) { map.setCenter(bounds.getSouthWest()); map.setLevel(4); }
      else map.setBounds(bounds, 50, 30, 30, 30);
    }
  }

  function focus(p) {
    const kakao = window.kakao;
    if (kakao && mapRef.current && p.lat != null) {
      mapRef.current.setLevel(4);
      mapRef.current.panTo(new kakao.maps.LatLng(p.lat, p.lng));
    }
  }

  // 내 위치 파란 점 + 그 위치로 이동. silent면 실패해도 알림 없음
  function showMyLocation({ level, silent }) {
    const kakao = window.kakao;
    if (!navigator.geolocation || !mapRef.current) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      if (!mapRef.current || (silent && focusRef.current)) return;
      const ll = new kakao.maps.LatLng(pos.coords.latitude, pos.coords.longitude);
      if (myLoc.current) myLoc.current.setMap(null);
      const dot = document.createElement('div');
      dot.style.cssText = 'width:16px;height:16px;border-radius:50%;background:#2f80ff;border:3px solid #fff;box-shadow:0 0 0 6px rgba(47,128,255,.25)';
      myLoc.current = new kakao.maps.CustomOverlay({ position: ll, content: dot, xAnchor: 0.5, yAnchor: 0.5 });
      myLoc.current.setMap(mapRef.current);
      mapRef.current.setLevel(level);
      mapRef.current.setCenter(ll);
    }, () => { if (!silent) alert('위치 권한을 허용해 주세요'); },
    // 처음 열 때는 최근 위치(10분 안)를 재사용해서 빠르게
    silent ? { enableHighAccuracy: false, timeout: 6000, maximumAge: 600000 } : { enableHighAccuracy: true, timeout: 8000 });
  }

  function locate() { showMyLocation({ level: START_LEVEL, silent: false }); }

  return (
    <div className="screen home-screen">
      {header}
      <ThemeChips places={allPlaces} value={theme} onChange={pickTheme} className="home-chips" />
      <div className="map-card">
        <div ref={el} className="map" />
        <button className="fab-loc" onClick={locate} aria-label="내 위치">◎</button>
        {panel && (() => {
          const list = places;
          const t0 = THEMES[theme];
          return (
            <aside className="side-panel">
              <div className="side-head">
                <span>{t0 ? `${t0.emoji} ${t0.label}` : '전체'} <b>{list.length}</b></span>
                <button className="x" onClick={() => setPanel(false)} aria-label="닫기">✕</button>
              </div>
              <div className="side-list">
                {list.length === 0 && <div className="side-empty">아직 없어요</div>}
                {list.map((p) => {
                  const t = THEMES[p.theme] || THEMES.etc;
                  return (
                    <button key={p.id} className="side-item" onClick={() => focus(p)}>
                      <span className="em" style={{ background: t.color + '22' }}>{t.emoji}</span>
                      <span className="body">
                        <span className="name">{p.name}</span>
                        <span className="meta">{p.region_sigungu || p.region_sido || p.address || ''}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>
          );
        })()}
        {err && <div className="map-empty">{err}<br />카카오 개발자 콘솔에 이 사이트 도메인이 등록됐는지 확인해 주세요.</div>}
        {!err && allPlaces.length === 0 && (
          <div className="map-empty" style={{ pointerEvents: 'none' }}>
            <div className="map-empty-card"><div style={{ fontSize: 34 }}>🗺️</div>아래 ＋ 버튼으로<br />첫 장소를 추가해 보세요</div>
          </div>
        )}
      </div>
    </div>
  );
}
