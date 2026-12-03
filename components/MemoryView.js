'use client';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { THEMES } from '@/lib/places';
import { todayYmd } from '@/lib/dday';
import { visitsOrLegacy, buildTimeline, timelineYears, inYear, groupByMonth, groupByDay, summarize, monthLabel, pickMemory, memoryLine } from '@/lib/memories';
import ThemeIcon from './ThemeIcon';
import EasterArt from './EasterArt';
import TabIcon from './TabIcon';
import { wishLine } from '@/lib/tags';
import { Stars } from './VisitSheet';
import './MemoryView.css';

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
export default function MemoryView({ places, visits, bookings, onOpenPlace, onOpenVisited, onOpenDoneWishes, onOpenCalendar }) {
  // 해본 위시·캘린더 일정은 여기서만 써서 이 화면이 열릴 때 읽음
  const [wishes, setWishes] = useState([]);
  const [plans, setPlans] = useState([]);
  const today = todayYmd();
  useEffect(() => {
    supabase.from('wishes').select('id, content, done, done_on, updated_at').eq('done', true)
      .then(({ data }) => setWishes(data || []));
    supabase.from('plans').select('*').lte('day', today)
      .then(({ data }) => setPlans(data || []));  }, [today]);

  const thisYear = today.slice(0, 4);
  const all = useMemo(
    () => buildTimeline({ visits: visitsOrLegacy(visits, places), places, wishes, bookings, plans, today }),
    [visits, places, wishes, bookings, plans, today],
  );
  const years = timelineYears(all);
  const [picked, setPicked] = useState(null); // null = 올해 기록이 있으면 올해, 없으면 전체
  const year = picked ?? (years.includes(thisYear) ? thisYear : 'all');
  const items = inYear(all, year);
  const s = summarize(items);
  const months = groupByMonth(items);
  const [shown, setShown] = useState(PAGE_MONTHS);
  useEffect(() => { setShown(PAGE_MONTHS); }, [year]);

  // 토끼를 두 번 누르면: 지난 기록 하나 꺼내기 ('N년 전 오늘' 먼저) → 누르면 그날 캘린더
  const pickRecall = () => {
    const i = pickMemory(all, today);
    if (!i) return { text: '아직 꺼낼 추억이 없어요. ＋로 하나 남겨 볼까요?' };
    return { text: memoryLine(i, today), action: { label: '그날 보기', onClick: () => onOpenCalendar(i.date) } };
  };

  const heroTitle =year === 'all' ? '지금까지 우리는' : year === thisYear ? '올해 우리는' : `${year}년 우리는`;
  const yearChips = [...years.map((y) => [y, y === thisYear ? '올해' : `${y}`]), ['all', '전체']];

  return (
    <div className="screen">
      <div className="topbar">
        <h1 className="title-with-art">추억 <EasterArt bouncy className="list-art" src="/rabbit.png" width={36} height={52} onTap={pickRecall} /></h1>
        {years.length > 0 && (
          <div className="chips">
            {yearChips.map(([k, l]) => (
              <button key={k} className={`chip ${year === k ? 'on' : ''}`} onClick={() => setPicked(k)}>{l}</button>
            ))}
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
            <div className="mem-hero">
              <div className="mem-hero-title">{heroTitle}</div>
              {/* 만난 날 = 캘린더 하트 찍은 날 수. 숫자를 누르면 그 내용으로: 만난 날 → 캘린더, 다녀온 곳 → 목록 '다녀온 곳', 위시 → 위시 '해본 것' */}
              <div className="mem-stats">
                <button onClick={() => onOpenCalendar()}><b>{s.days}<small>일</small></b><span>데이트</span></button>
                <button onClick={onOpenVisited}>
                  <b>{s.places}<small>곳</small></b><span>방문</span>
                  {s.visits > s.places && <span className="mem-stat-sub">또 간 것까지 {s.visits}번</span>}
                </button>
                <button onClick={onOpenDoneWishes}><b>{s.wishes}<small>개</small></b><span>위시달성</span></button>
              </div>
              {(s.best || s.topArea) && (
                <div className="mem-facts">
                  {s.best && (
                    <button className="mem-fact" onClick={() => onOpenPlace(s.best.place)}>
                      <span className="mem-fact-k">별점 최고</span>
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

            {items.length === 0 && <div className="mem-none small">이 해에는 아직 기록이 없어요</div>}
            {months.slice(0, shown).map((g) => {
              const days = groupByDay(g.items);
              return (
                <section key={g.month || 'none'} className="mem-month">
                  <div className="mem-month-title"><span>{monthLabel(g.month, thisYear)}</span>{g.month && <span className="mem-month-n">{days.length}일</span>}</div>
                  <div className="mem-line">
                    {days.map((d) => (
                      <Day key={d.date || 'none'} d={d} onOpenCalendar={onOpenCalendar} />
                    ))}
                  </div>
                </section>
              );
            })}
            {months.length > shown && (
              <button className="btn block mem-more" onClick={() => setShown((n) => n + PAGE_MONTHS)}>지난 달 더 보기</button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const isPlainDate = (p) => !p.title || p.title.trim() === '데이트';

// 하루: 날짜는 첫 줄에만
// 제목이 그냥 '데이트'인 하트는 따로 줄을 안 만듦 (그날 다른 기록이 없을 때만 '만났어요' 한 줄)
// 타임라인 줄은 뭘 눌러도 그 날짜 캘린더 창으로 (날짜 없는 건 캘린더 이번 달)
// 캘린더 날짜 메모는 타임라인에 안 띄움 (캘린더 그날 창에서만)
function Day({ d, onOpenCalendar }) {
  const rows = d.items.filter((i) => !(i.kind === 'date' && isPlainDate(i.plan) && d.items.length > 1));
  return (
    <div className="mem-dayblock">
      {rows.map((i, n) => (
        <Item key={i.key} i={i} day={n === 0 ? dayLabel(d.date) : ''} onOpenCalendar={onOpenCalendar} />
      ))}    </div>
  );
}

function Item({ i, day, onOpenCalendar }) {
  const dayCol = <span className="mem-day">{day}</span>;
  if (i.kind === 'date' || i.kind === 'plan') {
    const plain = i.kind === 'date' && isPlainDate(i.plan);
    return (
      <button className="mem-item" onClick={() => onOpenCalendar(i.date)}>
        {dayCol}
        <span className={`mem-dot mem-k-${i.kind}`}><TabIcon name={i.kind === 'date' ? 'heart' : 'calendar'} /></span>
        <span className="mem-body">
          <span className="mem-name">{plain ? '만났어요' : i.plan.title}</span>
        </span>
      </button>
    );
  }
  if (i.kind === 'visit') {
    const t = THEMES[i.place.theme] || THEMES.etc;
    return (
      <button className="mem-item" onClick={() => onOpenCalendar(i.date)}>
        {dayCol}
        <span className="mem-dot" style={{ background: `linear-gradient(${t.color}22, ${t.color}22), #fff` }}><ThemeIcon theme={i.place.theme} size={17} /></span>
        <span className="mem-body">
          <span className="mem-name">{i.place.name}</span>
          {(i.rating || i.review) && (
            <span className="mem-sub">
              {i.rating ? <><Stars value={i.rating} size={11} /><span className="mem-score">{i.rating.toFixed(1)}</span></> : null}
              {i.review && <span className="mem-review">{i.review}</span>}
            </span>
          )}
        </span>
      </button>
    );
  }
  if (i.kind === 'wish') {
    return (
      <button className="mem-item" onClick={() => onOpenCalendar(i.date)}>
        {dayCol}
        <span className="mem-dot mem-k-wish"><TabIcon name="badge" /></span>
        <span className="mem-body"><span className="mem-name clamp">{wishLine(i.wish.content)}</span></span>
      </button>
    );
  }
  return (
    <button className="mem-item" onClick={() => onOpenCalendar(i.date)}>
      {dayCol}
      <span className="mem-dot mem-k-ticket"><TabIcon name="ticket" /></span>
      <span className="mem-body"><span className="mem-name">{i.ticket.title}</span></span>
    </button>
  );
}
