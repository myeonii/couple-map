'use client';
import { useEffect, useState } from 'react';
import { THEMES, formatDistance, searchPlaces, sortPlaces, LIST_SORTS } from '@/lib/places';
import { VisitLine } from './VisitSheet';
import ThemeIcon from './ThemeIcon';
import { saveLastPos } from './lastPos';

function Card({ p, onSelect, dist }) {
  const t = THEMES[p.theme] || THEMES.etc;
  return (
    <button className="card" onClick={() => onSelect(p)}>
      <div className="em" style={{ background: t.color + '22' }}><ThemeIcon theme={p.theme} size={22} /></div>
      <div className="body">
        <div className="name">{p.name}</div>
        <div className="meta">
          {dist != null && <b className="dist">{formatDistance(dist)}</b>}
          {p.address || '위치 없음'}{p.memo ? ` · ${p.memo}` : ''}
        </div>
        {p.status === 'visited' && <div className="meta"><VisitLine place={p} size={12} /></div>}
      </div>
      <span className={`badge ${p.status === 'visited' ? 'visited' : ''}`}>{p.status === 'visited' ? '다녀옴' : '가고싶음'}</span>
    </button>
  );
}

// 투명한 진짜 <select>를 칩 위에 덮어서 폰 기본 고르기 창을 그대로 씀
function SelectChip({ label, on, value, onChange, children, ariaLabel }) {
  return (
    <label className={`region-select ${on ? 'on' : ''}`}>
      <span>{label} ▾</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel}>{children}</select>
    </label>
  );
}

const countBy = (list, key) => {
  const m = new Map();
  list.forEach((p) => p[key] && m.set(p[key], (m.get(p[key]) || 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

// 거르기와 정렬을 나눔
//  거르기: 테마 칩(page.js) + [📍 지역 ▾][구 ▾] + [✓ 다녀온 곳]  (평소엔 가고싶은 곳만)
//  정렬: 검색창 오른쪽 [가까운순 ▾] — 가까운순(기본)·지역별 묶기·최근/오래된 등록순·이름순 (+ 다녀온 곳: 최근 다녀온 순·별점 높은 순)
export const DEFAULT_FILTERS = { sido: 'all', sigungu: 'all', status: 'want', sort: 'near' }; // 테마는 page.js themes (지도와 같이)
const WANT_SORTS = ['near', 'region', 'new', 'old', 'name'];
const VISITED_SORTS = ['visited', 'rating', 'near', 'region', 'new', 'name'];
const SORT_TITLE = { near: '🧭 가까운 순', new: '🆕 최근 등록순', old: '🗓️ 오래된 등록순', name: '가나다 순', visited: '✓ 최근 다녀온 순', rating: '⭐ 별점 높은 순' };

const PAGE = 5;  // 목록 처음에 보여 줄 장소 수
const MORE = 10; // '더보기' 한 번에 더 보여 줄 수

// header가 있으면 지도 화면과 같은 위쪽(헤더 + 테마 칩 + [지도|목록])을 쓰고, 그 아래 검색·필터 줄·목록만 스크롤
// chips: page.js가 만든 테마 칩 줄, inTheme: 켠 테마로 거르는 함수 (검색·다녀온 곳 수에도 씀)
export default function ListView({ places, allPlaces, filters, setFilters, onSelect, viewSwitch, header, chips, inTheme = () => true, themeOn = false, onClearTheme }) {
  const set = (patch) => setFilters({ ...filters, ...patch });
  const visited = filters.status === 'visited';
  const sorts = visited ? VISITED_SORTS : WANT_SORTS;
  const sort = sorts.includes(filters.sort) ? filters.sort : sorts[0]; // 다녀온 곳에서만 되는 정렬이면 기본으로
  const wantNear = sort === 'near';
  const [me, setMe] = useState(null);         // { lat, lng }
  const [locErr, setLocErr] = useState('');
  // 위치를 못 받으면 가까운순 대신: 가고싶은 곳은 지역별 묶음, 다녀온 곳은 최근 다녀온 순
  const view = wantNear && locErr ? (visited ? 'visited' : 'region') : sort;
  const [folded, setFolded] = useState(() => new Set()); // 접어 둔 지역 이름들
  const toggleFold = (k) => setFolded((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  // 처음엔 PAGE곳만, '더보기'로 MORE씩 더 (끝없이 길어지지 않게). 필터를 바꾸면 처음부터
  const [shown, setShown] = useState(PAGE);
  // 검색: 찾는 동안은 지역·다녀온 곳 필터 무시 (테마 칩만 따름)
  const [q, setQ] = useState('');
  const results = q.trim()
    ? searchPlaces(allPlaces.filter(inTheme), q)
    : null;
  const filterKey = JSON.stringify(filters);
  useEffect(() => { setShown(PAGE); }, [filterKey]);

  // 가까운순이면 현재 위치 받기
  useEffect(() => {
    if (!wantNear) return;
    if (!navigator.geolocation) { setLocErr('이 브라우저는 위치를 지원하지 않아요'); return; }
    setLocErr('');
    navigator.geolocation.getCurrentPosition(
      (pos) => { const p = { lat: pos.coords.latitude, lng: pos.coords.longitude }; setMe(p); saveLastPos(p); },
      () => setLocErr('위치 권한을 허용해야 가까운 순으로 볼 수 있어요'),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    );
  }, [wantNear]);

  const sidos = countBy(allPlaces, 'region_sido');
  const sigungus = filters.sido !== 'all'
    ? countBy(allPlaces.filter((p) => p.region_sido === filters.sido), 'region_sigungu') : [];
  const filtered = filters.sido !== 'all' || filters.sigungu !== 'all' || visited;

  // 한 줄로 나열하는 정렬 (지역별이 아니면). 가까운순은 위치를 받은 뒤에
  const flat = view !== 'region' && (view !== 'near' || me) ? sortPlaces(places, view, me) : [];
  const visitedCount = allPlaces.filter((p) => p.status === 'visited' && inTheme(p)).length;

  // 지역별 묶기
  const groups = new Map();
  if (view === 'region') {
    places.forEach((p) => {
      const k = p.region_sido ? `${p.region_sido} ${p.region_sigungu || ''}`.trim() : '지역 미상';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(p);
    });
  }
  const entries = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const waitingLoc = view === 'near' && !me;
  const empty = !waitingLoc && (view === 'region' ? entries.length === 0 : flat.length === 0);
  const allFolded = entries.length > 0 && entries.every(([k]) => folded.has(k));

  // 지역 묶음 모두 접기/펼치기: '지역별' 정렬일 때만 필터 줄 맨 끝 작은 아이콘 (다 접혀 있으면 펼치기 <->, 아니면 접기 ><)
  const foldBtn = view === 'region' && (
    <button className="fold-all-ico" disabled={entries.length < 2} aria-label={allFolded ? '모두 펼치기' : '모두 접기'} title={allFolded ? '모두 펼치기' : '모두 접기'}
      onClick={() => setFolded(allFolded ? new Set() : new Set(entries.map(([k]) => k)))}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {allFolded
          ? <><path d="M4 12h16" /><path d="M8 8l-4 4 4 4" /><path d="M16 8l4 4-4 4" /></>
          : <><path d="M3 8l4 4-4 4" /><path d="M21 8l-4 4 4 4" /><path d="M10 12h4" /></>}
      </svg>
    </button>
  );
  // 정렬 고르기 (폰 기본 고르기 창)
  const sortChip = (
    <SelectChip ariaLabel="정렬" on={sort !== sorts[0]} value={sort} label={LIST_SORTS[sort]}
      onChange={(v) => set({ sort: v })}>
      {sorts.map((k) => <option key={k} value={k}>{k === 'region' ? '지역별로 묶기' : LIST_SORTS[k]}</option>)}
    </SelectChip>
  );
  const filterRow = (
        <div className="list-filter-row">
          <SelectChip ariaLabel="지역" on={filters.sido !== 'all'} value={filters.sido}
            label={`📍 ${filters.sido === 'all' ? '전국' : filters.sido}`}
            onChange={(sido) => set({ sido, sigungu: 'all' })}>
            <option value="all">전국 ({allPlaces.length})</option>
            {sidos.map(([s, n]) => <option key={s} value={s}>{s} ({n})</option>)}
          </SelectChip>
          {sigungus.length > 0 && (
            <SelectChip ariaLabel="구·시·군" on={filters.sigungu !== 'all'} value={filters.sigungu}
              label={filters.sigungu === 'all' ? '전체' : filters.sigungu}
              onChange={(sigungu) => set({ sigungu })}>
              <option value="all">{filters.sido} 전체</option>
              {sigungus.map(([g, n]) => <option key={g} value={g}>{g} ({n})</option>)}
            </SelectChip>
          )}
          <div className="filter-right">
            {/* 필터 초기화: 지역·정렬·완료·테마 중 하나라도 바꿨을 때만 (목록 탭을 다시 누른 것과 같음) */}
            {(filtered || sort !== sorts[0] || themeOn) && (
              <button className="fold-all-ico filter-reset" aria-label="필터 초기화" title="필터 초기화"
                onClick={() => { setFilters(DEFAULT_FILTERS); if (themeOn) onClearTheme?.(); }}>
                <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" />
                </svg>
              </button>
            )}
            {/* 모두 접기(지역별일 때만)를 앞에, 다녀온 곳은 맨 오른쪽 끝 */}
            {foldBtn}
            {/* 다녀온 곳을 켜면 정렬은 최근 다녀온 순, 끄면 가까운순으로 */}
            <button className={`visited-toggle ${visited ? 'on' : ''}`} aria-pressed={visited}
              onClick={() => set(visited ? { status: 'want', sort: 'near' } : { status: 'visited', sort: 'visited' })}>
              ✓ 완료 <span className="n">{visitedCount}</span>
            </button>
          </div>
        </div>
  );
  const listBody = (
      <div className="list">
        {waitingLoc && !locErr && <div className="empty"><span className="spinner dark" /><div style={{ marginTop: 8 }}>내 위치 찾는 중…</div></div>}
        {wantNear && locErr && <div className="error">{locErr} · 지금은 {visited ? '최근 다녀온 순으로' : '지역별로'} 보여 드려요</div>}

        {empty && (
          <div className="empty">
            <div className="big">🫙</div>
            {!allPlaces.length ? '아직 저장한 곳이 없어요'
              : visited ? '조건에 맞는 다녀온 곳이 없어요' : '조건에 맞는 가고싶은 곳이 없어요'}
            {filtered && allPlaces.length > 0 && (
              <div><button className="btn sm" style={{ marginTop: 12 }}
                onClick={() => setFilters(DEFAULT_FILTERS)}>필터 모두 풀기</button></div>
            )}
          </div>
        )}

        {view !== 'region' && flat.length > 0 && (
          <section>
            <div className="group-title"><span>{SORT_TITLE[view]}</span><span>{flat.length}</span></div>
            {flat.slice(0, shown).map(({ p, d }) => <Card key={p.id} p={p} dist={d} onSelect={onSelect} />)}
          </section>
        )}

        {view === 'region' && (() => {
          // 지역 묶음도 펼친 카드 수를 합쳐 shown곳까지만. 넘치는 묶음은 '더보기' 뒤로
          let left = shown;
          return entries.map(([k, items]) => {
            const closed = folded.has(k);
            if (left <= 0 && !closed) return null; // 접힌 묶음은 제목 한 줄이라 그대로 보여 줌
            const vis = closed ? [] : items.slice(0, left);
            left -= closed ? 0 : vis.length;
            return (
              <section key={k}>
                <button className={`group-title fold ${closed ? 'closed' : ''}`} aria-expanded={!closed} onClick={() => toggleFold(k)}>
                  <span><span className="chev">▾</span> 📍 {k}</span><span>{items.length}</span>
                </button>
                {vis.map((p) => <Card key={p.id} p={p} onSelect={onSelect} />)}
              </section>
            );
          });
        })()}
        {(() => {
          const total = view === 'region'
            ? entries.reduce((n, [k, items]) => n + (folded.has(k) ? 0 : items.length), 0)
            : flat.length;
          const rest = total - shown;
          return rest > 0 && (
            // 첫 '더보기'는 MORE곳 더, 두 번째는 나머지 전부. 숫자는 이번에 실제로 펼쳐질 수
            <button className="btn block list-more" onClick={() => setShown(shown > PAGE ? Infinity : shown + MORE)}>
              <span className="list-more-label">
                {shown > PAGE ? '전부 보기' : '더보기'} <span className="list-more-n">{shown > PAGE ? rest : Math.min(MORE, rest)}곳 더</span>
              </span>
            </button>
          );
        })()}
      </div>
  );

  if (header) return (
    <div className="screen home-screen">
      {header}
      {chips}
      {viewSwitch}
      <div className="places-list-scroll">
        {/* 맨 위 검색창은 늘 펴 둠 (✕는 글자만 지움). 찾는 동안 아래 필터 줄은 흐리게 (지역·다녀온 곳 무시) */}
        <div className="places-list-tools">
          <div className="place-search">
            <span className="place-search-ico" aria-hidden="true">🔍</span>
            <input type="search" enterKeyHint="search" value={q} placeholder="이름·주소·메모로 찾기"
              onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              aria-label="장소 찾기" />
            {q && <button className="place-search-x" onClick={() => setQ('')} aria-label="검색어 지우기">✕</button>}
          </div>
          {sortChip}
        </div>
        <div className={`places-list-filter ${results ? 'dim' : ''}`}>{filterRow}</div>
        {results ? (
          <div className="list">
            {results.length > 0 ? (
              <section>
                <div className="group-title"><span>🔍 찾은 곳</span><span>{results.length}</span></div>
                {results.map((p) => <Card key={p.id} p={p} onSelect={onSelect} />)}
              </section>
            ) : (
              <div className="empty">
                <div className="big">🔍</div>
                &lsquo;{q.trim()}&rsquo;에 맞는 곳이 없어요
                {themeOn && (
                  <div><button className="btn sm" style={{ marginTop: 12 }} onClick={onClearTheme}>
                    칩 풀고 전체에서 찾기
                  </button></div>
                )}
              </div>
            )}
          </div>
        ) : listBody}
      </div>
    </div>
  );
  return (
    <div className="screen">
      <div className="topbar">
        <div className="plan-head">
          <h1>목록</h1>
          {viewSwitch}
        </div>
        {chips}
        {sortChip}
        {filterRow}
      </div>
      {listBody}
    </div>
  );
}
