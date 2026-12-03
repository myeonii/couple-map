'use client';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { THEMES } from '@/lib/places';
import { todayYmd } from '@/lib/dday';
import { visitsOrLegacy, buildTimeline, timelineYears, inYear, groupByMonth, summarize, monthLabel } from '@/lib/memories';
import ThemeIcon from './ThemeIcon';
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

// 추억 탭: 위에 '올해 우리는' 요약, 아래에 다녀온 곳·해본 위시·다 쓴 티켓을 달마다 묶은 타임라인
export default function MemoryView({ places, visits, bookings, onOpenPlace, onOpenWish, onOpenTickets }) {
  // 해본 위시는 여기서만 써서 이 화면이 열릴 때 읽음
  const [wishes, setWishes] = useState([]);
  useEffect(() => {
    supabase.from('wishes').select('id, content, done, done_on, updated_at').eq('done', true)
      .then(({ data }) => setWishes(data || []));
  }, []);

  const thisYear = todayYmd().slice(0, 4);
  const all = useMemo(
    () => buildTimeline({ visits: visitsOrLegacy(visits, places), places, wishes, bookings }),
    [visits, places, wishes, bookings],
  );
  const years = timelineYears(all);
  const [picked, setPicked] = useState(null); // null = 올해 기록이 있으면 올해, 없으면 전체
  const year = picked ?? (years.includes(thisYear) ? thisYear : 'all');
  const items = inYear(all, year);
  const s = summarize(items);
  const months = groupByMonth(items);
  const [shown, setShown] = useState(PAGE_MONTHS);
  useEffect(() => { setShown(PAGE_MONTHS); }, [year]);

  const heroTitle = year === 'all' ? '지금까지 우리는' : year === thisYear ? '올해 우리는' : `${year}년 우리는`;
  const yearChips = [...years.map((y) => [y, y === thisYear ? `올해` : `${y}`]), ['all', '전체']];

  return (
    <div className="screen">
      <div className="topbar">
        <h1>추억</h1>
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
            다녀온 곳에 &lsquo;다녀옴&rsquo;을 누르거나 위시를 &lsquo;해봤어요&rsquo;로 바꾸면 여기 모여요
          </div>
        ) : (
          <>
            <div className="mem-hero">
              <div className="mem-hero-title">{heroTitle}</div>
              <div className="mem-stats">
                <div><b>{s.places}</b><span>곳 다녀옴</span></div>
                <div><b>{s.visits}</b><span>번 방문</span></div>
                <div><b>{s.wishes}</b><span>위시 해봄</span></div>
                <div><b>{s.tickets}</b><span>티켓 씀</span></div>
              </div>
              {(s.topTheme || s.best || s.topArea) && (
                <div className="mem-facts">
                  {s.topTheme && (
                    <div className="mem-fact">
                      <span className="mem-fact-k">제일 많이 간 곳</span>
                      <span className="mem-fact-v"><ThemeIcon theme={s.topTheme.theme} size={15} /> {(THEMES[s.topTheme.theme] || THEMES.etc).label} <em>{s.topTheme.count}번</em></span>
                    </div>
                  )}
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
            {months.slice(0, shown).map((g) => (
              <section key={g.month || 'none'} className="mem-month">
                <div className="mem-month-title"><span>{monthLabel(g.month, thisYear)}</span><span className="mem-month-n">{g.items.length}</span></div>
                <div className="mem-line">
                  {g.items.map((i) => <Item key={i.key} i={i} onOpenPlace={onOpenPlace} onOpenWish={onOpenWish} onOpenTickets={onOpenTickets} />)}
                </div>
              </section>
            ))}
            {months.length > shown && (
              <button className="btn block mem-more" onClick={() => setShown((n) => n + PAGE_MONTHS)}>지난 달 더 보기</button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Item({ i, onOpenPlace, onOpenWish, onOpenTickets }) {
  const day = dayLabel(i.date);
  if (i.kind === 'visit') {
    const t = THEMES[i.place.theme] || THEMES.etc;
    return (
      <button className="mem-item" onClick={() => onOpenPlace(i.place)}>
        <span className="mem-day">{day}</span>
        <span className="mem-dot" style={{ background: `linear-gradient(${t.color}22, ${t.color}22), #fff` }}><ThemeIcon theme={i.place.theme} size={17} /></span>
        <span className="mem-body">
          <span className="mem-name">{i.place.name}</span>
          {(i.rating || i.review) && (
            <span className="mem-sub">{i.rating ? <Stars value={i.rating} size={11} /> : null}{i.review && <span className="mem-review">{i.review}</span>}</span>
          )}
        </span>
      </button>
    );
  }
  if (i.kind === 'wish') {
    return (
      <button className="mem-item" onClick={() => onOpenWish(i.wish.id)}>
        <span className="mem-day">{day}</span>
        <span className="mem-dot wish">✍️</span>
        <span className="mem-body">
          <span className="mem-name clamp">{i.wish.content}</span>
          <span className="mem-sub">위시 해봤어요</span>
        </span>
      </button>
    );
  }
  return (
    <button className="mem-item" onClick={onOpenTickets}>
      <span className="mem-day">{day}</span>
      <span className="mem-dot ticket">🎫</span>
      <span className="mem-body">
        <span className="mem-name">{i.ticket.title}</span>
        <span className="mem-sub">티켓</span>
      </span>
    </button>
  );
}
