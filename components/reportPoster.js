// '우리 리포트' 이미지: 리포트 카드 내용을 전부 세로로 긴 한 장에 캔버스로 그림 (심플: 옅은 바탕 + 흰 카드)
// 화면 미리보기와 저장이 같은 그림 (iOS 사파리에서 화면 캡처 라이브러리는 빈 그림이 나와 직접 그림)
// 카드는 [높이, 그리기] 조각을 쌓아 먼저 전체 높이를 재고 → 그 높이로 캔버스를 만들어 그림
import { tasteColor, tasteLabel, TAG_COLORS } from './reportColors';
import { monthGrid } from '@/lib/calendar';
import { diffWord } from '@/lib/memories';
import { wishLine } from '@/lib/tags';

const W = 360, S = 3, PAD = 18, IN = 16; // 폭 360 기준 × 3배 / 바깥 여백 / 카드 안 여백
const CW = W - PAD * 2, BW = CW - IN * 2; // 카드 폭, 카드 안 폭
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const INK = '#33302d', SUB = '#8b8580', BG = '#f7f3ee', LINE = '#eee7e0', POINT = '#ff7a59', SOFT = '#ffe3d9', REST = '#ddd6d2';
const SANS = '-apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
const dot = (ymd) => ymd.slice(5).replace('-', '.');

function rr(g, x, y, w, h, r) { // 둥근 사각형 경로
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

export async function drawReport(r, m) {
  if (document.fonts?.ready) await document.fonts.ready;
  const TITLE = getComputedStyle(document.documentElement).getPropertyValue('--font-title').trim() || SANS;
  // 제목 글꼴의 한글은 글자 조각(unicode-range)마다 따로 받아서, 그릴 글자를 미리 불러 둠
  await document.fonts?.load?.(`24px ${TITLE}`, m.reportTitle)?.catch(() => {});

  // 재기용 붓 (높이 잴 때 글자 폭이 필요)
  const mg = document.createElement('canvas').getContext('2d');
  const width = (t, font) => { mg.font = font; return mg.measureText(t).width; };
  const fit = (t, font, max) => { // 칸보다 길면 … 로 자름
    if (width(t, font) <= max) return t;
    let s = t;
    while (s.length > 1 && width(`${s}…`, font) > max) s = s.slice(0, -1);
    return `${s}…`;
  };

  let g; // 실제 그릴 붓 (높이를 잰 뒤 만듦)
  const text = (t, x, y, font, color = INK, align = 'left') => { g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };

  // ── 카드 안 조각: { h, draw(x, y) } ──
  const line = (t, color = SUB) => ({ h: 18, draw: (x, y) => text(fit(t, `12.5px ${SANS}`, BW), x, y + 13, `12.5px ${SANS}`, color) });
  // 앞에 색 점 하나 + 글 (위시: 보라, 본 것: 청록 — 타임라인 아이콘 색)
  const dotLine = (t, color) => ({
    h: 20,
    draw: (x, y) => {
      g.beginPath(); g.arc(x + 4, y + 9, 4, 0, Math.PI * 2); g.fillStyle = color; g.fill();
      text(fit(t, `13px ${SANS}`, BW - 14), x + 14, y + 14, `13px ${SANS}`, INK);
    },
  });
  // 지난달과 비교 2×2 칸: 이름 / 숫자 + 늘면 주황·줄면 파랑
  const compareGrid = (list) => {
    const cw = (BW - 8) / 2, ch = 50, rowsN = Math.ceil(list.length / 2);
    return {
      h: rowsN * (ch + 8) - 8,
      draw: (x, y) => list.forEach((c, i) => {
        const cx = x + (i % 2) * (cw + 8), cy = y + Math.floor(i / 2) * (ch + 8);
        rr(g, cx, cy, cw, ch, 10); g.fillStyle = '#faf7f5'; g.fill();
        text(c.label, cx + 12, cy + 18, `11.5px ${SANS}`, SUB);
        const v = `${c.now}`;
        text(v, cx + 12, cy + 40, `800 17px ${SANS}`);
        const vw = width(v, `800 17px ${SANS}`);
        text(c.unit, cx + 13 + vw, cy + 40, `600 11px ${SANS}`, SUB);
        const d = c.diff === 0 ? '그대로' : diffWord(c.diff, '');
        text(d, cx + 18 + vw + width(c.unit, `600 11px ${SANS}`), cy + 40, `700 12px ${SANS}`, c.diff > 0 ? POINT : c.diff < 0 ? '#228be6' : SUB);
      }),
    };
  };
  const kv = (k, v) => ({
    h: 22,
    draw: (x, y) => {
      text(k, x, y + 15, `13px ${SANS}`, SUB);
      text(fit(v, `700 13.5px ${SANS}`, BW - width(k, `13px ${SANS}`) - 12), x + BW, y + 15, `700 13.5px ${SANS}`, INK, 'right');
    },
  });
  const progress = (done, total, words) => ({
    h: 36,
    draw: (x, y) => {
      rr(g, x, y + 2, BW, 8, 4); g.fillStyle = SOFT; g.fill();
      if (total && done) { rr(g, x, y + 2, Math.max(8, BW * (done / total)), 8, 4); g.fillStyle = POINT; g.fill(); }
      text(`${done}/${total}${words}`, x, y + 30, `700 13px ${SANS}`);
      text(`${total ? Math.round((done / total) * 100) : 0}%`, x + BW, y + 30, `800 13px ${SANS}`, POINT, 'right');
    },
  });
  const rows = (list) => ({ // [이름, 값] 순위 줄
    h: list.length * 26,
    draw: (x, y) => list.forEach(([name, val], i) => {
      const yy = y + i * 26;
      g.beginPath(); g.arc(x + 9, yy + 11, 9, 0, Math.PI * 2); g.fillStyle = i === 0 ? POINT : SOFT; g.fill();
      text(`${i + 1}`, x + 9, yy + 15, `800 11px ${SANS}`, i === 0 ? '#fff' : POINT, 'center');
      const vw = width(val, `700 13px ${SANS}`);
      text(fit(name, `13.5px ${SANS}`, BW - 30 - vw - 10), x + 26, yy + 16, `13.5px ${SANS}`);
      text(val, x + BW, yy + 16, `700 13px ${SANS}`, SUB, 'right');
    }),
  });
  // 비율 막대 + 이름표(줄 넘김)
  const stack = (parts, rest) => {
    const items = parts.map((p) => ({ color: p.color, t: `${p.label} ${Math.round(p.ratio * 100)}%` }));
    if (rest > 0.005) items.push({ color: REST, t: `그 밖 ${Math.round(rest * 100)}%` });
    const F = `12px ${SANS}`;
    const lines = [[]]; let lw = 0;
    items.forEach((it) => {
      const w = 12 + width(it.t, F) + 12;
      if (lw + w > BW && lines[lines.length - 1].length) { lines.push([]); lw = 0; }
      lines[lines.length - 1].push({ ...it, x: lw }); lw += w;
    });
    return {
      h: 20 + lines.length * 18,
      draw: (x, y) => {
        g.save(); rr(g, x, y, BW, 10, 5); g.clip();
        let bx = x;
        parts.forEach((p) => { const w = p.ratio * BW; g.fillStyle = p.color; g.fillRect(bx, y, w, 10); bx += w; });
        g.fillStyle = REST; g.fillRect(bx, y, x + BW - bx, 10);
        g.restore();
        lines.forEach((ln, li) => ln.forEach((it) => {
          const yy = y + 24 + li * 18;
          g.beginPath(); g.arc(x + it.x + 4, yy + 5, 4, 0, Math.PI * 2); g.fillStyle = it.color; g.fill();
          text(it.t, x + it.x + 12, yy + 9, F, '#55504b');
        }));
      },
    };
  };
  const bars = (values, peak) => ({
    h: 76,
    draw: (x, y) => {
      const max = Math.max(1, ...values), bw = BW / values.length;
      values.forEach((n, i) => {
        const bh = (n / max) * 50, bx = x + i * bw + 3;
        if (n) { rr(g, bx, y + 54 - bh, bw - 6, bh, 3); g.fillStyle = i === peak ? POINT : '#ffcdbd'; g.fill(); }
        else { g.fillStyle = LINE; g.fillRect(bx, y + 52, bw - 6, 2); }
        text(`${i + 1}`, bx + (bw - 6) / 2, y + 70, `10.5px ${SANS}`, i === peak ? POINT : SUB, 'center');
      });
    },
  });
  // 이번 달 달력: 하트 찍은 날 진하게, 그 밖에 함께한 날 옅게
  const monthCal = (ym, dates, metDates) => {
    const [yy, mm] = ym.split('-').map(Number);
    const cells = monthGrid(yy, mm), met = new Set(metDates), withs = new Set(dates);
    const rowsN = cells.length / 7, cw = BW / 7, RH = 30;
    return {
      h: 18 + rowsN * RH,
      draw: (x, y) => {
        WEEK.forEach((w, i) => text(w, x + cw * i + cw / 2, y + 11, `11px ${SANS}`, SUB, 'center'));
        cells.forEach((c, i) => {
          if (!c.inMonth) return;
          const cx = x + cw * (i % 7) + cw / 2, cy = y + 18 + Math.floor(i / 7) * RH + RH / 2;
          const on = met.has(c.ymd), w = withs.has(c.ymd);
          if (on || w) { g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI * 2); g.fillStyle = on ? POINT : SOFT; g.fill(); }
          text(`${c.day}`, cx, cy + 4, `${on || w ? 700 : 400} 12px ${SANS}`, on ? '#fff' : w ? '#d9480f' : '#55504b', 'center');
        });
      },
    };
  };
  const weekDots = (values, peak) => ({
    h: 30,
    draw: (x, y) => {
      const max = Math.max(1, ...values), dw = BW / 7;
      values.forEach((n, i) => {
        const cx = x + dw * i + dw / 2, cy = y + 14;
        g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI * 2);
        g.fillStyle = i === peak ? POINT : `rgba(255,122,89,${0.08 + 0.45 * (n / max)})`; g.fill();
        text(WEEK[i], cx, cy + 4, `700 11px ${SANS}`, i === peak ? '#fff' : INK, 'center');
      });
    },
  });

  // ── 카드 · 섹션 쌓기 ──
  const blocks = []; // { h, draw(y) }
  const card = (title, parts) => {
    const list = parts.filter(Boolean);
    if (!list.length) return;
    const h = IN + 18 + list.reduce((n, p) => n + p.h + 8, 0) - 8 + IN + 4;
    blocks.push({
      h: h + 10,
      draw: (y) => {
        rr(g, PAD, y, CW, h, 14); g.fillStyle = '#fff'; g.fill();
        g.strokeStyle = LINE; g.lineWidth = 1; g.stroke();
        text(title, PAD + IN, y + IN + 12, `800 14px ${SANS}`);
        let yy = y + IN + 26;
        list.forEach((p) => { p.draw(PAD + IN, yy); yy += p.h + 8; });
      },
    });
  };
  const section = (t) => blocks.push({ h: 32, draw: (y) => text(t, PAD + 2, y + 22, `800 15px ${SANS}`, '#6b625b') });

  // 맨 위 숫자 네 칸
  const nums = [['함께한 날', r.days, '일'], ['만난 날', r.met, '일'], ['다녀온 곳', r.places, '곳'], ['해본 위시', r.wishes, '개']];
  blocks.push({
    h: 84,
    draw: (y) => {
      rr(g, PAD, y, CW, 74, 14); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = LINE; g.lineWidth = 1; g.stroke();
      const cw = CW / nums.length;
      nums.forEach(([k, v, u], i) => {
        const cx = PAD + cw * i + cw / 2;
        if (i) { g.fillStyle = LINE; g.fillRect(PAD + cw * i, y + 18, 1, 38); }
        g.font = `800 22px ${SANS}`; const vw = g.measureText(`${v}`).width;
        g.font = `600 11px ${SANS}`; const uw = g.measureText(u).width;
        text(`${v}`, cx - (vw + uw + 2) / 2, y + 36, `800 22px ${SANS}`, i === 0 ? POINT : INK);
        text(u, cx - (vw + uw + 2) / 2 + vw + 2, y + 36, `600 11px ${SANS}`, SUB);
        text(k, cx, y + 58, `12px ${SANS}`, SUB, 'center');
      });
    },
  });

  // 만남
  if (r.days > 0 || r.gaps || r.restDays || r.compare?.length) section('💕 만남');
  if (r.days > 0 || r.compare?.length) {
    // 월별이면 그 달 달력 + 아래 지난달과 비교 ('OO요일파'·'제일 자주 만난 달'은 월별엔 뜻이 없어서 뺌)
    const tail = r.month ? '' : [r.peakMonth && `제일 자주 만난 달은 ${r.peakMonth}월`, r.topWeekday != null && `${WEEK[r.topWeekday]}요일파`].filter(Boolean).join(' · ');
    card('📅 언제 만났을까', [
      r.days > 0 && (r.month ? monthCal(r.month, r.dates, r.metDates) : bars(r.months, r.peakMonth ? r.peakMonth - 1 : -1)),
      r.days > 0 && !r.month && weekDots(r.weekdays, r.topWeekday ?? -1), // 월별은 달력 칸이 이미 요일별
      tail && line(tail),
      r.compare?.length && line('지난달과 비교', SUB),
      r.compare?.length && compareGrid(r.compare),
    ]);
  }
  if (r.gaps) {
    const lg = r.gaps.longest && r.gaps.longest.days > 1 ? r.gaps.longest : null;
    card('⏱️ 만남 간격', [kv('평균', `${r.gaps.avg}일마다`), lg && kv('제일 오래 못 본 날', `${lg.days}일 (${dot(lg.from)}~${dot(lg.to)})`)]);
  }
  if (r.restDays) card('🛋️ 둘 다 쉬는 날', [progress(r.restDays.met, r.restDays.total, '일 만났어요')]);

  // 장소
  if (r.themes.length || r.regions || r.areas.length || r.bestRated.length || r.regulars.length || r.backlog) section('📍 장소');
  if (r.backlog) card('💭 가고 싶은 곳', [progress(r.backlog.visited, r.backlog.total, '곳 가 봤어요')]);
  if (r.tasteMix.length) {
    card('🍽️ 우리 취향', [
      stack(r.tasteMix.map((t) => ({ label: tasteLabel(t), ratio: t.ratio, color: tasteColor(t) })), r.tasteRest),
      r.taste && line(`우리는 ${r.taste}파`, INK),
    ]);
  }
  if (r.regions) {
    const f = r.regions.farthest;
    card('🗺️ 가 본 지역', [kv('시·도', `${r.regions.sidos}곳`), kv('구·시·군', `${r.regions.sigungus}곳`), f && kv('제일 멀리', `${f.place.name} ${Math.round(f.km)}km`)]);
  }
  if (r.areas.length) card('📍 자주 간 동네', [rows(r.areas.map((a) => [a.key, `${a.count}번`]))]);
  if (r.bestRated.length) {
    card(`⭐ 맛집 별점 TOP${r.avgRating != null ? ` · 평균 ${r.avgRating.toFixed(1)}` : ''}`, [rows(r.bestRated.map((b) => [b.place.name, `★ ${b.rating.toFixed(1)}`]))]);
  }
  if (r.regulars.length) card('🔁 우리 단골', [rows(r.regulars.map((x) => [x.place.name, `${x.count}번`]))]);

  // 위시
  const tagCard = (title, t, doneWord) => card(title, [
    stack(t.top.map((x, i) => ({ label: `#${x.tag}`, ratio: x.ratio, color: TAG_COLORS[i] })), t.rest),
    t.mostDone && line(`제일 많이 ${doneWord} 건 #${t.mostDone}`, INK),
  ]);
  if (r.wishRate || r.wishTags || r.watchRate || r.watchTags || r.monthWishes?.length) section('🌱 위시');
  if (r.monthWishes?.length) { // 월별: 그 달에 해본 것·본 것
    card(`이 달 해본 것 · ${r.monthWishes.length}개`, r.monthWishes.map((w) => dotLine(wishLine(w.content), w.kind === 'watch' ? '#0ca678' : '#7048e8')));
  }
  if (r.wishRate) card('🎯 할 것 달성', [progress(r.wishRate.done, r.wishRate.total, '개 해 봤어요')]);
  if (r.wishTags) tagCard('🏷️ 할 것 취향', r.wishTags, '해 본');
  if (r.watchRate) card('🎬 같이 본 것', [progress(r.watchRate.done, r.watchRate.total, '편 봤어요')]);
  if (r.watchTags) tagCard('🍿 볼 것 취향', r.watchTags, '본');

  // ── 높이 재고 그리기 ──
  const HEAD = 104, FOOT = 46;
  const H = HEAD + blocks.reduce((n, b) => n + b.h, 0) + FOOT;
  const c = document.createElement('canvas');
  c.width = W * S; c.height = Math.ceil(H * S);
  g = c.getContext('2d');
  g.scale(S, S);
  g.fillStyle = BG; g.fillRect(0, 0, W, H);

  // 머리: 제목 · 이름 · 기간
  text('OUR REPORT', PAD + 2, 34, `700 11px ${SANS}`, '#b3a79c');
  text(m.reportTitle, PAD + 2, 64, `24px ${TITLE}`);
  text(`${m.names}  ·  ${m.period}`, PAD + 2, 86, `12.5px ${SANS}`, SUB);

  let y = HEAD;
  blocks.forEach((b) => { b.draw(y); y += b.h; });

  text(`우리의 서랍장 · ${m.issued}${m.since ? ` · D+${m.since}` : ''}`, W / 2, H - 22, `11px ${SANS}`, '#b3a79c', 'center');
  return new Promise((res) => c.toBlob(res, 'image/png'));
}
