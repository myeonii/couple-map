'use client';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { THEMES } from '@/lib/places';
import { todayYmd } from '@/lib/dday';
import { bothOffDays, addDays, weekday, monthGrid } from '@/lib/calendar';
import { readLastPos } from './lastPos';
import { visitsOrLegacy, buildTimeline, timelineYears, inYear, groupByMonth, groupByDay, mergeDay, doneRangeLabel, summarize, monthLabel, pickMemory, memoryLine, buildReport, upcomingDays, monthCompare, diffWord, prevMonthKey, nextMonthKey, monthEnd } from '@/lib/memories';
import ThemeIcon from './ThemeIcon';
import { PlaylistButton } from './SongBar';
import EasterArt from './EasterArt';
import TabIcon from './TabIcon';
import { wishLine } from '@/lib/tags';
import { Stars } from './VisitSheet';
import ReceiptSheet from './ReceiptSheet';
import { tasteColor, TAG_COLORS } from './reportColors';
import './MemoryView.css';
import WishIcon from './WishIcon';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
// 달마다 묶어 보여 주니 날짜는 '2일(월)'만
const dayLabel = (ymd) => {
  if (!ymd) return '';
  const [y, mo, d] = ymd.split('-').map(Number);
  return `${d}일(${WEEK[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()]})`;
};

const PAGE_MONTHS = 3; // 처음에 보여 줄 달 수 ('지난 달 더 보기'로 같은 만큼씩 더)

// 추억 탭: 위에 '올해 우리는' 요약, 아래에 만난 날·다녀온 곳·해본 위시·다 쓴 티켓을 하루씩, 달마다 묶은 타임라인
// 캘린더 하트(데이트 날)·같이 한 일정도 넣어서 장소·위시 없이 만난 날(배달 시켜 먹은 날 등)도 남음
// onOpenPlace는 '별점 최고' 줄에서만 (타임라인 줄은 모두 캘린더로)
export default function MemoryView({ coupleId, toast, places, visits, bookings, members = [], onOpenPlace, onOpenVisited, onOpenDoneWishes, onOpenCalendar, onOpenDay }) {
  // 위시·캘린더 일정·근무표는 여기서만 써서 이 화면이 열릴 때 읽음
  // 위시는 전부 읽음 (타임라인엔 해본 것만, 리포트 달성률엔 전체가 필요)
  const [wishes, setWishes] = useState([]);
  const [plans, setPlans] = useState([]);
  const [shifts, setShifts] = useState([]); // 리포트 '둘 다 쉬는 날' 계산용
  const [upcoming, setUpcoming] = useState([]);
  const [startedOn, setStartedOn] = useState(null); // 사귄 첫날 (리포트 만남 간격은 이날부터)
  const today = todayYmd();
  useEffect(() => {
    supabase.from('wishes').select('*')
      .then(({ data }) => setWishes(data || []));
    supabase.from('plans').select('*').lte('day', today)
      .then(({ data }) => setPlans(data || []));
    // 다가오는 우리: 오늘 뒤 석 달 안 우리 일정 (타임라인과 따로, 접어 둔 한 줄)
    supabase.from('plans').select('day, title, is_date, for_user, pending').gt('day', today).lte('day', addDays(today, 90)).order('day')
      .then(({ data }) => setUpcoming(upcomingDays(data || [], today)));
    supabase.from('shifts').select('user_id, day, kind').lte('day', today)
      .then(({ data }) => setShifts(data || []));
    supabase.from('couples').select('started_on').limit(1).maybeSingle()
      .then(({ data }) => setStartedOn(data?.started_on || null));
  }, [today]);

  const thisYear = today.slice(0, 4);
  const all = useMemo(
    () => buildTimeline({ visits: visitsOrLegacy(visits, places), places, wishes, bookings, plans, today }),
    [visits, places, wishes, bookings, plans, today],
  );
  const years = timelineYears(all);
  const thisMonth = today.slice(0, 7);
  const [picked, setPicked] = useState(null); // null = 올해 기록이 있으면 올해, 없으면 전체 / 'YYYY-MM' = 월별(리포트에서만)
  const [report, setReport] = useState(false); // true면 아래를 '우리 리포트' 대시보드로
  // '월별'은 리포트 칩이라 타임라인으로 돌아가면 기본(올해)으로
  // 기본: 타임라인은 올해(없으면 전체). 리포트도 올해지만 1~2월이거나 올해 함께한 날이 5일 안 되면 전체 (연초엔 올해가 텅 비어서)
  const thinYear = useMemo(() => {
    if (+today.slice(5, 7) <= 2) return true;
    const ds = new Set(inYear(all, thisYear).filter((i) => i.date && !i.approx && i.kind !== 'ticket').map((i) => i.date));
    return ds.size < 5;
  }, [all, thisYear, today]);
  const defaultYear = !years.includes(thisYear) || (report && thinYear) ? 'all' : thisYear;
  const year = (picked && (report || picked.length !== 7) ? picked : null) ?? defaultYear;
  const isMonth = year.length === 7;
  const items = inYear(all, year);
  const s = summarize(items);
  const months = groupByMonth(items);
  const [shown, setShown] = useState(PAGE_MONTHS);
  useEffect(() => { setShown(PAGE_MONTHS); }, [year]);

  // 토끼를 두 번 누르면: 지난 기록 하나 꺼내기 ('N년 전 오늘' 먼저) → 누르면 그날 캘린더
  const pickRecall = () => {
    const i = pickMemory(all, today);
    if (!i) return { text: '아직 꺼낼 추억이 없어요. ＋로 하나 남겨 볼까요?' };
    return { text: memoryLine(i, today), action: { label: '그날 보기', onClick: () => onOpenDay(i.date) } };
  };

  const [receipt, setReceipt] = useState(false); // 연말정산·리포트 이미지 창 (리포트일 때 연도 칩 줄 오른쪽 '출력')
  const rep = useMemo(() => {
    if (!report) return null;
    // 둘 다 쉬는 날: 고른 해(전체면 근무표 첫날부터) ~ 오늘. 교대 근무하는 사람 = 모닝·야간 칸이 있는 사람
    const shiftIds = [...new Set(shifts.filter((x) => ['morning', 'night', 'sub_morning', 'sub_night'].includes(x.kind)).map((x) => x.user_id))];
    const firstShift = shifts.reduce((m, x) => (!m || x.day < m ? x.day : m), null);
    const from = year === 'all' ? firstShift : isMonth ? `${year}-01` : `${year}-01-01`;
    const to = year === 'all' || year === thisYear ? today : isMonth ? (year === thisMonth ? today : monthEnd(year)) : `${year}-12-31`;
    const offDays = shiftIds.length ? bothOffDays(shifts, members.map((m) => m.user_id), shiftIds, from, to) : [];
    const r = buildReport(items, { wishes, places, today, home: readLastPos(), offDays, startedOn });
    if (!isMonth) return r;
    // 월별: 달마다 막대 대신 그 달 달력, '제일 자주 만난 달'은 빼고, 그 전 달과 비교 줄
    // '지금까지' 기준 카드(가고 싶은 곳·할 것 달성·같이 본 것·위시 취향)는 매달 같아서, 취향은 한 달치론 적어서 뺌
    // 대신 그 달에 해본 것·본 것 목록 (monthWishes)
    return {
      ...r, month: year, peakMonth: null, compare: monthCompare(r, buildReport(inYear(all, prevMonthKey(year)))),
      backlog: null, tasteMix: [], tasteRest: 0, taste: null, themes: [],
      wishRate: null, wishTags: null, watchRate: null, watchTags: null,
      monthWishes: items.filter((i) => i.kind === 'wish').map((i) => i.wish),
    };
  }, [report, items, all, shifts, members, wishes, places, today, year, isMonth, thisYear, thisMonth, startedOn]);
  // 월별 이름: 이번 달 / 올해면 '11월' / 다른 해면 '2025년 11월'
  const monthName = (ym) => (ym === thisMonth ? '이번 달' : ym.startsWith(thisYear) ? `${+ym.slice(5)}월` : `${ym.slice(0, 4)}년 ${+ym.slice(5)}월`);
  const heroTitle = year === 'all' ? '지금까지 우리는' : isMonth ? `${monthName(year)} 우리는` : year === thisYear ? '올해 우리는' : `${year}년 우리는`;
  // 월별 칩을 처음 누르면: 이번 달에 기록이 있으면 이번 달, 없으면(월초) 지난달
  const firstMonth = all.reduce((m, i) => (i.date && (!m || i.date < m) ? i.date : m), null)?.slice(0, 7) || thisMonth;
  const monthStart = inYear(all, thisMonth).length ? thisMonth : prevMonthKey(thisMonth);
  // '월별'은 리포트일 때만 맨 뒤에 (리포트를 켜고 꺼도 기존 칩 자리가 안 밀리게)
  const yearChips = [...years.map((y) => [y, y === thisYear ? '올해' : `${y}`]), ['all', '전체'], ...(report ? [[isMonth ? year : monthStart, '월별']] : [])];

  return (
    <div className="screen">
      <div className="topbar">
        {/* 오른쪽 '우리 리포트': 누르면 아래가 타임라인 ↔ 대시보드로 바뀜 (연도 칩은 그대로 같이 씀) */}
        <div className="plan-head mem-head">
          <h1 className="title-with-art">추억 <EasterArt bouncy className="list-art" src="/rabbit.png" width={36} height={52} onTap={pickRecall} /></h1>
          <div className="mem-head-btns">
          {/* 지도 탭 '우리의 선곡'과 같은 곡 목록을 창으로 */}
          {coupleId && <PlaylistButton coupleId={coupleId} members={members} toast={toast} />}
          {all.length > 0 && (
            <button className={`mem-report-btn ${report ? 'on' : ''}`} aria-pressed={report} onClick={() => { setReport(!report); setReceipt(false); }}>
              {report ? '📔 타임라인' : '💌 우리 리포트'}
            </button>
          )}
          </div>
        </div>
        {years.length > 0 && (
          // 리포트일 때 연도 칩 줄 오른쪽 끝에 '🖨️ 출력' (연말정산 영수증 | 리포트 한 장 → 이미지로 저장)
          <div className="mem-year-row">
            <div className="chips">
              {yearChips.map(([k, l]) => (
                <button key={k} className={`chip ${year === k ? 'on' : ''}`} onClick={() => setPicked(k)}>{l}</button>
              ))}
            </div>
            {rep && (rep.days || rep.visits || rep.wishes) ? (
              <button className="mem-save-btn" onClick={() => setReceipt(true)}>🖨️ 출력</button>
            ) : null}
          </div>
        )}
        {report && isMonth && (
          // 월별: ‹ 11월 › 로 달 넘기기 (첫 기록 달 ~ 이번 달)
          <div className="mem-month-step">
            <button aria-label="이전 달" disabled={year <= firstMonth} onClick={() => setPicked(prevMonthKey(year))}>‹</button>
            <b>{year.slice(0, 4)}년 {+year.slice(5)}월</b>
            <button aria-label="다음 달" disabled={year >= thisMonth} onClick={() => setPicked(nextMonthKey(year))}>›</button>
          </div>
        )}
      </div>

      <div className="mem-wrap">
        {all.length === 0 ? (
          <div className="mem-none">
            <div className="mem-none-big">📔</div>
            아직 쌓인 추억이 없어요<br />
            캘린더에 데이트 날을 찍거나 ＋로 다녀온 곳을 남기면 여기 모여요
          </div>
        ) : (
          <>
            {/* 위 요약 카드는 타임라인·리포트가 같이 씀 (리포트에선 별점·동네 줄은 아래 카드와 겹쳐서 뺌) */}
            <div className="mem-hero">
              <div className="mem-hero-title">{heroTitle}</div>
              {/* 만난 날 = 캘린더 하트 찍은 날 수. 숫자를 누르면 그 내용으로: 만난 날 → 캘린더, 다녀온 곳 → 목록 '다녀온 곳', 위시 → 위시 '해본 것' */}
              {/* 월별 리포트면 숫자 아래에 '지난달 대비 +2' (글자는 회색, 늘면 연한 빨강 · 줄면 연한 파랑) */}
              <div className="mem-stats">
                <button onClick={() => onOpenCalendar()}><b>{s.days}<small>일</small></b><span>데이트</span>{statDiff(rep, 'met')}</button>
                <button onClick={onOpenVisited}>
                  <b>{s.places}<small>곳</small></b><span>방문</span>
                  {s.visits > s.places && <span className="mem-stat-sub">또 간 것까지 {s.visits}번</span>}
                  {statDiff(rep, 'places')}
                </button>
                <button onClick={onOpenDoneWishes}><b>{s.wishes}<small>개</small></b><span>위시달성</span>{statDiff(rep, 'wishes')}</button>
              </div>
              {!rep && (s.best || s.topArea) && (
                <div className="mem-facts">
                  {s.best && (
                    <button className="mem-fact" onClick={() => onOpenPlace(s.best.place)}>
                      <span className="mem-fact-k">별점 최고 맛집</span>
                      <span className="mem-fact-v"><span className="mem-ellipsis">{s.best.place.name}</span> <Stars value={s.best.rating} size={12} /></span>
                    </button>
                  )}
                  {s.topArea && (
                    <div className="mem-fact">
                      <span className="mem-fact-k">자주 간 동네</span>
                      <span className="mem-fact-v">📍 {s.topArea.name} <em>{s.topArea.count}번</em></span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {rep && receipt && <ReceiptSheet r={rep} onClose={() => setReceipt(false)}
              cover={{ year, thisYear, today, startedOn, names: members.map((m) => m.nickname).filter(Boolean) }} />}
            {rep ? <Report r={rep} onOpenPlace={onOpenPlace} onOpenDay={onOpenDay} onOpenDoneWishes={onOpenDoneWishes} /> : (<>
            {(year === thisYear || year === 'all') && <Upcoming days={upcoming} onOpenDay={onOpenDay} />}
            {items.length === 0 && <div className="mem-none small">이 해에는 아직 기록이 없어요</div>}
            {months.slice(0, shown).map((g) => {
              const days = groupByDay(g.items);
              return (
                <section key={g.month || 'none'} className="mem-month">
                  <div className="mem-month-title"><span>{monthLabel(g.month, thisYear)}</span>{g.month && <span className="mem-month-n">{days.length}일</span>}</div>
                  <div className="mem-line">
                    {days.map((d) => (
                      <Day key={d.date || 'none'} d={d} onOpenDay={onOpenDay} />
                    ))}
                  </div>
                </section>
              );
            })}
            {months.length > shown && (
              <button className="btn block mem-more" onClick={() => setShown((n) => n + PAGE_MONTHS)}>지난 달 더 보기</button>
            )}
            </>)}
          </>
        )}
      </div>
    </div>
  );
}

// 타임라인 위 '다가오는 우리': 추억과 섞이지 않게 기본은 접힌 회색 한 줄 (화면이 다시 열리면 접힘)
function Upcoming({ days, onOpenDay }) {
  const [open, setOpen] = useState(false); // 탭을 옮겼다 오면 늘 접힌 채로
  if (!days.length) return null;
  const toggle = () => setOpen((v) => !v);
  return (
    <div className={`mem-up ${open ? 'open' : ''}`}>
      <button className="mem-up-head" onClick={toggle} aria-expanded={open}>
        <span>다가오는 우리 <em>{days.length}</em></span>
        {!open && <span className="mem-up-peek">D-{days[0].dday} {days[0].titles[0]}</span>}
        <span className="mem-up-arrow" aria-hidden>{open ? '▴' : '▾'}</span>
      </button>
      {/* 아래 타임라인(최근 → 옛날)과 한 줄로 이어지게 먼 날 → 가까운 날. 가장 가까운 날이 타임라인 바로 위 */}
      {open && [...days].reverse().map((d) => (
        <button key={d.date} className="mem-up-row" onClick={() => onOpenDay(d.date)}>
          <span className="mem-up-dday">D-{d.dday}</span>
          <span className="mem-up-date">{+d.date.slice(5, 7)}.{+d.date.slice(8)}({WEEK[weekday(d.date)]})</span>
          <span className="mem-up-t">{d.heart && <span className="mem-up-heart">♥</span>}{d.titles.join(' · ')}</span>
        </button>
      ))}
    </div>
  );
}

const isPlainDate = (p) => !p.title || p.title.trim() === '데이트';

// 하루: 날짜는 첫 줄에만
// 제목이 그냥 '데이트'인 하트는 따로 줄을 안 만듦 (그날 다른 기록이 없을 때만 '만났어요' 한 줄)
// 타임라인 줄은 뭘 눌러도 그 날짜 캘린더 창으로 (날짜 없는 건 캘린더 이번 달)
// 캘린더 날짜 메모는 타임라인에 안 띄움 (캘린더 그날 창에서만)
function Day({ d, onOpenDay }) {
  // 같은 날 한 일은 한 줄로: 일정 아래에 붙인 장소 방문·위시, 위시 아래에 붙인 장소 방문
  const merged = mergeDay(d.items);
  const rows = merged.filter((i) => !(i.kind === 'date' && isPlainDate(i.plan) && merged.length > 1));
  return (
    <div className="mem-dayblock">
      {rows.map((i, n) => (
        <Item key={i.key} i={i} day={n === 0 ? dayLabel(d.date) : ''} onOpenDay={onOpenDay} />
      ))}    </div>
  );
}

// 줄 아래 작은 한 줄: 다녀온 장소 이름 · ★ 별점
function PlaceSub({ v }) {
  return (
    <span className="mem-sub">
      <span className="mem-wish-place"><ThemeIcon theme={v.place.theme} size={12} /> {v.place.name}</span>
      {v.rating ? <span className="mem-score">★ {v.rating.toFixed(1)}</span> : null}
    </span>
  );
}

// 윗줄 이름 (+ 같은 이름 장소를 다녀왔으면 옆에 ★ 별점)
function TopName({ text, rating, clamp = false }) {
  if (!rating) return <span className={`mem-name ${clamp ? 'clamp' : ''}`}>{text}</span>;
  return (
    <span className="mem-body-row">
      <span className="mem-name">{text}</span>
      <span className="mem-score">★ {rating.toFixed(1)}</span>
    </span>
  );
}

// 줄 아래 작은 줄들: 다녀온 곳 / 해본 위시 / 같이 한 일정 (각자 붙은 장소는 그 아래로 이어서)
// 본 것(볼 것 위시)은 위시 보라 배지 대신 청록 TV 아이콘 (위시 탭 '볼 것'과 같은 아이콘)
const SUB_ICO = { wish: ['mem-k-wish', 'badge'], watch: ['mem-k-watch', 'tv'], plan: ['mem-k-plan', 'calendar'] };
function SubLines({ items = [] }) {
  return items.map((c) => {
    if (c.kind === 'visit') return <PlaceSub key={c.key} v={c} />;
    const [cls, ico] = c.kind === 'wish' && c.wish.kind === 'watch' ? SUB_ICO.watch : SUB_ICO[c.kind] || SUB_ICO.plan;
    const ico2 = c.kind === 'plan' && c.done ? (c.watch ? SUB_ICO.watch : SUB_ICO.wish) : [cls, ico];
    return (
      <span key={c.key} className="mem-sub-group">
        <span className="mem-sub"><span className="mem-wish-place">
          <span className={`mem-sub-ico ${ico2[0]}`}><TabIcon name={ico2[1]} /></span> {c.kind === 'wish' ? wishLine(c.wish.content) : c.plan.title}
        </span></span>
        <SubLines items={c.children || c.visits} />
      </span>
    );
  });
}

function Item({ i, day, onOpenDay }) {
  const dayCol = <span className="mem-day">{day}</span>;
  if (i.kind === 'date' || i.kind === 'plan') {
    const plain = i.kind === 'date' && isPlainDate(i.plan);
    return (
      <button className="mem-item" onClick={() => onOpenDay(i.date)}>
        {dayCol}
        {/* 붙인 위시를 해본 일정은 위시 달성 아이콘으로 (위시 줄을 따로 안 띄우니) */}
        <span className={`mem-dot mem-k-${i.kind === 'plan' && i.done ? (i.watch ? 'watch' : 'wish') : i.kind}`}>
          <TabIcon name={i.kind === 'date' ? 'heart' : i.done ? (i.watch ? 'tv' : 'badge') : 'calendar'} />
        </span>
        <span className="mem-body">
          <TopName text={plain ? '만났어요' : i.plan.title} rating={i.rating} />
          {i.until && <span className="mem-sub">📅 {doneRangeLabel(i.date, i.until)}</span>}
          <SubLines items={i.children} />
        </span>
      </button>
    );
  }
  if (i.kind === 'visit') {
    const t = THEMES[i.place.theme] || THEMES.etc;
    return (
      <button className="mem-item" onClick={() => onOpenDay(i.date)}>
        {dayCol}
        <span className="mem-dot" style={{ color: t.color }}><ThemeIcon theme={i.place.theme} size={17} /></span>
        {/* 장소 이름(너비 고정) 옆에 ★ 숫자만 (한줄평은 캘린더 그날 창·장소 상세에서) */}
        <span className="mem-body mem-body-row">
          <span className="mem-name">{i.place.name}</span>
          {i.rating ? <span className="mem-score">★ {i.rating.toFixed(1)}</span> : null}
        </span>
      </button>
    );
  }
  if (i.kind === 'wish') {
    return (
      <button className="mem-item" onClick={() => onOpenDay(i.date)}>
        {dayCol}
        {i.wish.kind === 'watch'
          ? <span className="mem-dot mem-k-watch"><TabIcon name="tv" /></span>
          : <span className="mem-dot mem-k-wish"><TabIcon name="badge" /></span>}
        <span className="mem-body">
          <TopName text={wishLine(i.wish.content)} rating={i.rating} clamp />
          {/* 기간으로 해본 위시(여행 등): 12.1~3 */}
          {i.until && <span className="mem-sub">📅 {doneRangeLabel(i.date, i.until)}</span>}
          {/* 같은 날 다녀온 붙인 장소 (visits), 그날 다른 일정·다녀온 곳 (children) */}
          <SubLines items={i.children || i.visits} />
        </span>
      </button>
    );
  }
  return (
    <button className="mem-item" onClick={() => onOpenDay(i.date)}>
      {dayCol}
      <span className="mem-dot mem-k-ticket"><TabIcon name="ticket" /></span>
      <span className="mem-body"><span className="mem-name">{i.ticket.title}</span></span>
    </button>
  );
}

const MONTH_SHORT = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
const fmtDay = (ymd) => (ymd ? `${+ymd.slice(5, 7)}월 ${+ymd.slice(8, 10)}일` : '');

// 막대 그래프 한 줄 (달마다·요일): 제일 많은 칸은 진하게
function Bars({ values, labels, peak }) {
  const max = Math.max(1, ...values);
  return (
    <div className="rep-bars" style={{ gridTemplateColumns: `repeat(${values.length}, 1fr)` }}>
      {values.map((v, i) => (
        <div key={i} className={`rep-bar ${i === peak && v ? 'peak' : ''}`}>
          <span className="rep-bar-n">{v || ''}</span>
          <span className="rep-bar-fill" style={{ height: `${Math.max(v ? 8 : 3, (v / max) * 100)}%` }} />
          <span className="rep-bar-l">{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

// 요일 줄: 일~토 동그라미, 많이 만난 요일일수록 진하게 (제일 많은 요일은 꽉 찬 색)
function WeekDots({ values, peak }) {
  const max = Math.max(1, ...values);
  return (
    <div className="rep-week">
      {values.map((v, i) => (
        <div key={i} className={`rep-wd ${i === peak && v ? 'peak' : ''}`}>
          <span className="rep-wd-dot" style={{ '--a': v ? 0.15 + (v / max) * 0.6 : 0.06 }}>{v || ''}</span>
          <span className="rep-wd-l">{WEEK[i]}</span>
        </div>
      ))}
    </div>
  );
}

// 진행 막대: 몇 % 채웠는지
function Progress({ done, total }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="rep-prog">
      <span className="rep-prog-track"><span className="rep-prog-fill" style={{ width: `${pct}%` }} /></span>
      <b>{pct}%</b>
    </div>
  );
}

// 월별 리포트 위 요약 카드 숫자 아래 '지난달 대비 +2' (지난달 기록이 없으면 안 띄움)
function statDiff(rep, key) {
  const c = rep?.compare?.find((x) => x.key === key);
  if (!c) return null;
  return (
    <span className="mem-stat-diff">
      지난달 대비 <b className={c.diff > 0 ? 'up' : c.diff < 0 ? 'down' : ''}>{c.diff === 0 ? '그대로' : diffWord(c.diff, '')}</b>
    </span>
  );
}

// 이번 달 리포트 '언제 만났을까': 이번 달 달력 (하트 찍은 날 진하게, 그 밖에 함께한 날 옅게)
function MonthDots({ ym, dates, metDates }) {
  const [y, m] = ym.split('-').map(Number);
  const met = new Set(metDates), together = new Set(dates);
  return (
    <div className="rep-mcal">
      {WEEK.map((w) => <span key={w} className="rep-mcal-w">{w}</span>)}
      {monthGrid(y, m).map((c) => (
        <span key={c.ymd} className={`rep-mcal-d ${!c.inMonth ? 'out' : met.has(c.ymd) ? 'met' : together.has(c.ymd) ? 'with' : ''}`}>
          {c.inMonth ? c.day : ''}
        </span>
      ))}
    </div>
  );
}

// '우리 리포트': 고른 해의 숫자를 카드로 (계산은 lib/memories.js buildReport)
// 별점·단골 줄은 누르면 장소 상세, 처음 줄은 그날 캘린더
// 맨 위 숫자(데이트·방문·위시)는 타임라인과 같이 쓰는 요약 카드에 있어서 여기선 그 아래 내용만
// 위시 취향 카드: #태그 비율 막대 + 많은 순 5개 이름, 나머지는 회색 '그 밖'
function TagTaste({ title, t, doneWord }) {
  const shown = t.top;
  const rest = t.rest;
  return (
    <div className="rep-card">
      <div className="rep-k">{title}</div>
      <div className="rep-stack">
        {shown.map((x, i) => <span key={x.tag} style={{ flexGrow: x.ratio, background: TAG_COLORS[i] }} />)}
        {rest > 0 && <span style={{ flexGrow: rest, background: '#ddd6d2' }} />}
      </div>
      <div className="rep-legend">
        {shown.map((x, i) => <span key={x.tag}><i style={{ background: TAG_COLORS[i] }} />#{x.tag} {Math.round(x.ratio * 100)}%</span>)}
        {rest > 0.005 && <span><i style={{ background: '#ddd6d2' }} />그 밖 {Math.round(rest * 100)}%</span>}
      </div>
      {t.mostDone && <p className="rep-line">제일 많이 {doneWord} 건 <b>#{t.mostDone}</b></p>}
    </div>
  );
}
// 출력(연말정산 영수증 | 리포트 전체 한 장 → 이미지로 저장, ReceiptSheet)은 연도 칩 줄 오른쪽 버튼에서 엶
function Report({ r, onOpenPlace, onOpenDay, onOpenDoneWishes }) {
  if (!r.days && !r.visits && !r.wishes) return <div className="mem-none small">이 해에는 아직 기록이 없어요</div>;
  return (
    <div className="rep">
      {/* 만남 → 장소 → 위시 순으로 묶어서, 묶음마다 작은 제목 */}
      {/* 만남 → 장소 → 위시 묶음 */}
      <div className="rep-group rep-g-meet">
      {(r.days > 0 || r.gaps || r.restDays) && <div className="rep-sec">만남</div>}
      {r.days > 0 && (
        <div className="rep-card">
          {/* 한 카드에: 달마다는 막대(월별이면 그 달 달력), 요일은 진하기로 보여 주는 동그라미 줄. 지난달과 비교는 위 요약 카드 숫자 아래 */}
          <div className="rep-k">언제 만났을까</div>
          {r.month ? <MonthDots ym={r.month} dates={r.dates} metDates={r.metDates} />
            : <Bars values={r.months} labels={MONTH_SHORT} peak={r.peakMonth ? r.peakMonth - 1 : -1} />}
          {/* 요일 줄은 월별엔 안 띄움 (달력 칸이 이미 요일별) */}
          {!r.month && <WeekDots values={r.weekdays} peak={r.topWeekday ?? -1} />}
          {/* 'OO요일파'·'제일 자주 만난 달'은 1년 넘게 모아야 뜻이 있어서 월별엔 안 띄움 */}
          {!r.month && (r.peakMonth || r.topWeekday != null) && (
            <p className="rep-line">
              {r.peakMonth && <>제일 자주 만난 달은 <b>{r.peakMonth}월</b></>}
              {r.peakMonth && r.topWeekday != null && ', '}
              {r.topWeekday != null && <>우리는 <b>{WEEK[r.topWeekday]}요일파</b></>}
            </p>
          )}
        </div>
      )}

      {(r.gaps || r.restDays) && (
        // 만남 간격 | 둘 다 쉬는 날 (좌우 반 칸씩, 하나뿐이면 한 줄 다)
        <div className="rep-pair">
          {r.gaps && (
            <div className="rep-card">
              <div className="rep-k">만남 간격</div>
              <div className="rep-big"><b>{r.gaps.avg}</b>일마다</div>
              {r.gaps.longest && r.gaps.longest.days > 1 && (
                <button className="rep-far" onClick={() => onOpenDay(r.gaps.longest.to)}>
                  제일 오래 못 본 건 <b>{r.gaps.longest.days}일</b>
                  <span className="rep-far-sub">{fmtDay(r.gaps.longest.from)} ~ {fmtDay(r.gaps.longest.to)}</span>
                </button>
              )}
            </div>
          )}
          {r.restDays && (
            <div className="rep-card">
              <div className="rep-k">둘 다 쉬는 날</div>
              <Progress done={r.restDays.met} total={r.restDays.total} />
              <p className="rep-line"><b>{r.restDays.met}</b>/{r.restDays.total}일 만났어요</p>
            </div>
          )}
        </div>
      )}

      </div>
      <div className="rep-group rep-g-place">
      {(r.themes.length > 0 || r.regions || r.areas.length > 0 || r.bestRated.length > 0 || r.regulars.length > 0 || r.backlog) && <div className="rep-sec">장소</div>}
      {(r.backlog || r.tasteMix.length > 0) && (() => {
        // 가고 싶은 곳 → 우리 취향 (위아래, 한 줄씩 다)
        // 취향: 음식점은 종류(한식·일식…)로 쪼개서 → 음식점 한 색으로 몰리지 않게
        const shown = r.tasteMix;
        const rest = r.tasteRest;
        return (
          <>
            {r.backlog && (
              // 가고 싶은 곳 소화율 (연도 상관없이 지금까지)
              <div className="rep-card">
                <div className="rep-k">가고 싶은 곳</div>
                <Progress done={r.backlog.visited} total={r.backlog.total} />
                <p className="rep-line"><b>{r.backlog.visited}</b>/{r.backlog.total}곳 가 봤어요</p>
              </div>
            )}
            {shown.length > 0 && (
              <div className="rep-card">
                <div className="rep-k">우리 취향</div>
                <div className="rep-stack">
                  {shown.map((t) => <span key={t.key} style={{ flexGrow: t.ratio, background: tasteColor(t) }} />)}
                  {rest > 0 && <span style={{ flexGrow: rest, background: '#ddd6d2' }} />}
                </div>
                <div className="rep-legend">
                  {shown.map((t) => (
                    <span key={t.key}><i style={{ background: tasteColor(t) }} />{t.label || (THEMES[t.theme] || THEMES.etc).label} {Math.round(t.ratio * 100)}%</span>
                  ))}
                  {rest > 0.005 && <span><i style={{ background: '#ddd6d2' }} />그 밖 {Math.round(rest * 100)}%</span>}
                </div>
                {r.taste && <p className="rep-line">우리는 <b>{r.taste}파</b></p>}
              </div>
            )}
          </>
        );
      })()}

      {(r.regions || r.areas.length > 0) && (
        // 가 본 지역 | 자주 간 동네 (좌우 반 칸씩, 하나뿐이면 한 줄 다)
        <div className="rep-pair">
          {r.regions && (
            <div className="rep-card">
              <div className="rep-k">가 본 지역</div>
              <div className="rep-big"><b>{r.regions.sidos}</b>개 시·도</div>
              <div className="rep-big"><b>{r.regions.sigungus}</b>개 구·시·군</div>
              {r.regions.farthest && (
                <button className="rep-far" onClick={() => onOpenPlace(r.regions.farthest.place)}>
                  제일 멀리 <b>{r.regions.farthest.place.name}</b> {Math.round(r.regions.farthest.km)}km
                </button>
              )}
            </div>
          )}
          {r.areas.length > 0 && (
            <div className="rep-card">
              <div className="rep-k">자주 간 동네</div>
              {r.areas.map((a, i) => (
                <div key={a.key} className="rep-row compact">
                  <span className="rep-rank">{i + 1}</span>
                  <span className="rep-name">{a.key.split(' ').slice(-1)[0]}</span>
                  <span className="rep-val">{a.count}번</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {r.bestRated.length > 0 && (
        <div className="rep-card">
          <div className="rep-k">맛집 별점 TOP {r.avgRating != null && <em>평균 {r.avgRating.toFixed(1)}</em>}</div>
          {r.bestRated.map((b, i) => (
            <button key={b.place.id} className="rep-row" onClick={() => onOpenPlace(b.place)}>
              <span className="rep-rank">{i + 1}</span>
              <span className="rep-name">{b.place.name}</span>
              <span className="rep-val"><Stars value={b.rating} size={11} /> {b.rating.toFixed(1)}</span>
            </button>
          ))}
        </div>
      )}

      {r.regulars.length > 0 && (
        <div className="rep-card">
          <div className="rep-k">우리 단골</div>
          {r.regulars.map((x, i) => (
            <button key={x.place.id} className="rep-row" onClick={() => onOpenPlace(x.place)}>
              <span className="rep-rank">{i + 1}</span>
              <span className="rep-name">{x.place.name}</span>
              <span className="rep-val">{x.count}번</span>
            </button>
          ))}
        </div>
      )}


      </div>
      <div className="rep-group rep-g-wish">
      {(r.wishRate || r.wishTags || r.watchRate || r.watchTags || r.monthWishes?.length > 0) && <div className="rep-sec">위시</div>}
      {r.monthWishes?.length > 0 && (
        // 월별: 그 달에 해본 것·본 것 (아이콘은 타임라인과 같은 보라 배지 / 청록 TV)
        <button className="rep-card rep-card-btn" onClick={onOpenDoneWishes}>
          <div className="rep-k">이 달 해본 것 <em>{r.monthWishes.length}개</em></div>
          {r.monthWishes.map((w) => (
            <div key={w.id} className="rep-row compact">
              <WishIcon w={w} />
              <span className="rep-name">{wishLine(w.content)}</span>
            </div>
          ))}
        </button>
      )}
      {/* 할 것: 달성 → 취향 (위아래) */}
      {(r.wishRate || r.wishTags) && (
        <>
          {r.wishRate && (
            <button className="rep-card rep-card-btn" onClick={onOpenDoneWishes}>
              <div className="rep-k">할 것 달성</div>
              <Progress done={r.wishRate.done} total={r.wishRate.total} />
              <p className="rep-line"><b>{r.wishRate.done}</b>/{r.wishRate.total}개 해 봤어요</p>
            </button>
          )}
          {r.wishTags && <TagTaste title="할 것 취향" t={r.wishTags} doneWord="해 본" />}
        </>
      )}
      {/* 볼 것(영화·드라마): 할 것 달성률엔 안 섞고 따로 같이 본 것 → 볼 것 취향 */}
      {(r.watchRate || r.watchTags) && (
        <>
          {r.watchRate && (
            <div className="rep-card">
              <div className="rep-k">같이 본 것</div>
              <Progress done={r.watchRate.done} total={r.watchRate.total} />
              <p className="rep-line"><b>{r.watchRate.done}</b>/{r.watchRate.total}편 봤어요</p>
            </div>
          )}
          {r.watchTags && <TagTaste title="볼 것 취향" t={r.watchTags} doneWord="본" />}
        </>
      )}
      </div>
    </div>
  );
}
