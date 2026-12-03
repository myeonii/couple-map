'use client';
import { useEffect, useState } from 'react';
import { THEMES, distanceKm, formatDistance, searchPlaces } from '@/lib/places';
import { ThemeChips } from './Filters';
import { VisitLine } from './VisitSheet';
import ThemeIcon from './ThemeIcon';
import EasterArt from './EasterArt';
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

// 한 화면에서 거르기: 테마 칩 + [지역 ▾][구 ▾] ··· [✓ 다녀온 곳]
// 평소엔 가고싶은 곳만. 지역에서 '내 주변'(기본값)을 고르면 지역 묶음 대신 가까운 순으로 나열
// '다녀온 곳' 칩을 켜면 다녀온 곳만 최근에 다녀온 순으로 (내 주변이면 지역은 거르지 않음)
export const DEFAULT_FILTERS = { theme: 'all', sido: 'near', sigungu: 'all', status: 'want' };

// 다녀온 날짜 최근 순 (날짜 없으면 뒤로, 그다음 저장한 순)
const byVisitedRecent = (a, b) =>
  (b.visited_on || '').localeCompare(a.visited_on || '') || (b.created_at || '').localeCompare(a.created_at || '');

const PAGE = 5;  // 목록 처음에 보여 줄 장소 수
const MORE = 10; // '더보기' 한 번에 더 보여 줄 수

// header가 있으면 지도 화면과 같은 위쪽(헤더 + 테마 칩 + [지도|목록])을 쓰고, 그 아래 지역 줄·목록만 스크롤
export default function ListView({ places, allPlaces, filters, setFilters, onSelect, viewSwitch, header }) {
  const set = (patch) => setFilters({ ...filters, ...patch });
  // 토끼를 누르면: 가고싶은 곳 하나 랜덤 뽑기 → 누르면 지도로
  const pickToday = () => {
    const want = allPlaces.filter((p) => p.status !== 'visited');
    if (!want.length) return { text: '아직 가고싶은 곳이 없어요. ＋로 하나 담아 볼까요?' };
    const p = want[Math.floor(Math.random() * want.length)];
    return { text: `우사기 pick! 📍 ${p.name}`, action: { label: '보러 가기', onClick: () => onSelect(p) } };
  };
  const visited = filters.status === 'visited';
  const wantNear = filters.sido === 'near' && !visited; // 다녀온 곳은 최근 순이라 위치 불필요
  const [me, setMe] = useState(null);         // { lat, lng }
  const [locErr, setLocErr] = useState('');
  const near = wantNear && !locErr;            // 위치를 못 받으면 지역별 묶음으로 대신 보여 줌
  const [folded, setFolded] = useState(() => new Set()); // 접어 둔 지역 이름들
  const toggleFold = (k) => setFolded((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  // 처음엔 PAGE곳만, '더보기'로 MORE씩 더 (끝없이 길어지지 않게). 필터를 바꾸면 처음부터
  const [shown, setShown] = useState(PAGE);
  // 검색: 🔍를 누르면 아랫줄이 입력창으로. 찾는 동안은 지역·다녀온 곳 필터 무시 (테마 칩만 따름)
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState('');
  const results = q.trim()
    ? searchPlaces(filters.theme === 'all' ? allPlaces : allPlaces.filter((p) => p.theme === filters.theme), q)
    : null;
  const closeSearch = () => { setQ(''); setSearchOpen(false); };
  const filterKey = JSON.stringify(filters);
  useEffect(() => { setShown(PAGE); }, [filterKey]);

  // '내 주변'을 고르면 현재 위치 받기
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
  const sigungus = !wantNear && filters.sido !== 'all'
    ? countBy(allPlaces.filter((p) => p.region_sido === filters.sido), 'region_sigungu') : [];
  const filtered = Object.keys(DEFAULT_FILTERS).some((k) => filters[k] !== DEFAULT_FILTERS[k]);

  // 내 주변: 거리순 (좌표 없는 곳은 맨 뒤)
  const nearList = near && me
    ? places.map((p) => ({ p, d: distanceKm(me.lat, me.lng, p.lat, p.lng) }))
      .sort((a, b) => (a.d ?? Infinity) - (b.d ?? Infinity))
    : [];

  // 다녀온 곳: 최근 순 한 줄
  const visitedList = visited ? [...places].sort(byVisitedRecent) : [];
  const visitedCount = allPlaces.filter((p) => p.status === 'visited' && (filters.theme === 'all' || p.theme === filters.theme)).length;

  // 지역별 묶기
  const groups = new Map();
  if (!near && !visited) {
    places.forEach((p) => {
      const k = p.region_sido ? `${p.region_sido} ${p.region_sigungu || ''}`.trim() : '지역 미상';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(p);
    });
  }
  const entries = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const empty = visited ? visitedList.length === 0 : near ? (me && nearList.length === 0) : entries.length === 0;
  const allFolded = entries.length > 0 && entries.every(([k]) => folded.has(k));

  // 지역 묶음 모두 접기/펼치기 (header가 있는 화면에선 필터 줄이 좁아서 아랫줄로)
  // 아랫줄에선 늘 보이게 두고, 묶음이 없을 때(내 주변·다녀온 곳·한 지역뿐)는 흐리게
  const canFold = !near && !visited && entries.length > 1;
  const foldBtn = (header || canFold) && (
    <button className="fold-all" disabled={!canFold} onClick={() => setFolded(allFolded ? new Set() : new Set(entries.map(([k]) => k)))}>
      {allFolded ? '모두 펼치기' : '모두 접기'}
    </button>
  );
  const filterRow = (
        <div className="list-filter-row">
          <SelectChip ariaLabel="지역" on={filters.sido !== 'all'} value={filters.sido}
            label={wantNear ? '🧭 내 주변' : `📍 ${filters.sido === 'all' || filters.sido === 'near' ? '전국' : filters.sido}`}
            onChange={(sido) => set({ sido, sigungu: 'all' })}>
            <option value="all">전국 ({allPlaces.length})</option>
            <option value="near">🧭 내 주변 (가까운 순)</option>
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
            {!header && foldBtn}
            <button className={`visited-toggle ${visited ? 'on' : ''}`} aria-pressed={visited}
              onClick={() => set({ status: visited ? 'want' : 'visited' })}>
              ✓ 다녀온 곳 <span className="n">{visitedCount}</span>
            </button>
          </div>
        </div>
  );
  const listBody = (
      <div className="list">
        {wantNear && !me && !locErr && <div className="empty"><span className="spinner dark" /><div style={{ marginTop: 8 }}>내 위치 찾는 중…</div></div>}
        {wantNear && locErr && <div className="error">{locErr} · 지금은 지역별로 보여 드려요</div>}

        {empty && (
          <div className="empty">
            <div className="big">🫙</div>
            {!allPlaces.length ? '아직 저장한 곳이 없어요'
              : visited ? '아직 다녀온 곳이 없어요' : '조건에 맞는 가고싶은 곳이 없어요'}
            {filtered && allPlaces.length > 0 && (
              <div><button className="btn sm" style={{ marginTop: 12 }}
                onClick={() => setFilters(DEFAULT_FILTERS)}>필터 모두 풀기</button></div>
            )}
          </div>
        )}

        {visited && visitedList.length > 0 && (
          <section>
            <div className="group-title"><span>✓ 다녀온 곳 · 최근 순</span><span>{visitedList.length}</span></div>
            {visitedList.slice(0, shown).map((p) => <Card key={p.id} p={p} onSelect={onSelect} />)}
          </section>
        )}

        {near && nearList.length > 0 && (
          <section>
            <div className="group-title"><span>🧭 가까운 순</span><span>{nearList.length}</span></div>
            {nearList.slice(0, shown).map(({ p, d }) => <Card key={p.id} p={p} dist={d} onSelect={onSelect} />)}
          </section>
        )}

        {!near && !visited && (() => {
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
          const total = visited ? visitedList.length : near ? nearList.length
            : entries.reduce((n, [k, items]) => n + (folded.has(k) ? 0 : items.length), 0);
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
      <ThemeChips places={allPlaces} value={filters.theme} onChange={(theme) => set({ theme: theme === filters.theme ? 'all' : theme })} className="home-chips" />
      {viewSwitch}
      <div className="places-list-scroll">
        <div className={`places-list-filter ${results ? 'dim' : ''}`}>{filterRow}</div>
        {/* 얇은 아랫줄: 왼쪽 🔍·모두 접기(🔍를 누르면 입력창으로 펼쳐짐), 오른쪽 토끼(목록 위에 앉아 있는 느낌) */}
        <div className="places-list-tools">
          {searchOpen ? (
            <div className="place-search">
              <span className="place-search-ico" aria-hidden="true">🔍</span>
              <input autoFocus type="search" enterKeyHint="search" value={q} placeholder="이름·주소·메모로 찾기"
                onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                aria-label="장소 찾기" />
              <button className="place-search-x" onClick={closeSearch} aria-label="검색 닫기">✕</button>
            </div>
          ) : (
            <div className="places-tools-left">
              <button className="place-search-open" onClick={() => setSearchOpen(true)}>🔍 찾기</button>
              {foldBtn}
            </div>
          )}
          <EasterArt bouncy className="list-art places-rabbit" src="/rabbit.png" width={30} height={43} onTap={pickToday} />
        </div>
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
                {filters.theme !== 'all' && (
                  <div><button className="btn sm" style={{ marginTop: 12 }} onClick={() => set({ theme: 'all' })}>
                    {(THEMES[filters.theme] || THEMES.etc).label} 말고 전체에서 찾기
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
          <h1 className="title-with-art">목록 <EasterArt bouncy className="list-art" src="/rabbit.png" width={36} height={52} onTap={pickToday} /></h1>
          {viewSwitch}
        </div>
        <ThemeChips places={allPlaces} value={filters.theme} onChange={(theme) => set({ theme })} />
        {filterRow}
      </div>
      {listBody}
    </div>
  );
}
