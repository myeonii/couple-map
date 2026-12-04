// '우리 한 장' 다이어리 포스터: 리포트 숫자·그래프를 인스타 스토리 크기(9:16) 한 장으로 캔버스에 그림
// 모눈 종이 + 마스킹테이프 + 포스트잇 숫자 + 손으로 붙인 듯 살짝 기운 카드 + 앱 캐릭터(곰·토끼)
// 화면 미리보기와 저장이 같은 그림 (iOS 사파리에서 화면 캡처 라이브러리는 빈 그림이 나와 직접 그림)
import { tasteColor, tasteLabel } from './reportColors';

const W = 360, H = 640, S = 3; // 360×640 기준으로 그리고 3배(1080×1920)로 저장
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const INK = '#3d3631', SUB = '#8c7f74', PAPER = '#fdf7ee', GRID = '#efe3d3', POINT = '#ff7a59';

const loadImg = (src) => new Promise((res) => {
  const i = new Image();
  i.onload = () => res(i);
  i.onerror = () => res(null); // 그림을 못 읽어도 포스터는 그림
  i.src = src;
});

function rr(g, x, y, w, h, r) { // 둥근 사각형 경로
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// r: buildReport 결과, m: receiptMeta (title·names·period·since)
export async function drawDiary(r, m) {
  if (document.fonts?.ready) await document.fonts.ready;
  const TITLE = getComputedStyle(document.documentElement).getPropertyValue('--font-title').trim() || 'sans-serif';
  // 제목 글꼴의 한글은 글자 조각(unicode-range)마다 따로 받아서, 그릴 글자를 미리 불러 둠
  await document.fonts?.load?.(`30px ${TITLE}`, `${m.title}다음 장도 같이 채워요`)?.catch(() => {});
  const SANS = '-apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  const [bear, rabbit] = await Promise.all([loadImg('/bear-white.png'), loadImg('/rabbit.png')]);

  const c = document.createElement('canvas');
  c.width = W * S; c.height = H * S;
  const g = c.getContext('2d');
  g.scale(S, S);
  const text = (t, x, y, { font, color = INK, align = 'left' }) => { g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
  const tilt = (deg, cx, cy, fn) => { g.save(); g.translate(cx, cy); g.rotate((deg * Math.PI) / 180); g.translate(-cx, -cy); fn(); g.restore(); };
  // 종이 카드 (그림자 + 흰 바탕, 살짝 기울임)
  const card = (x, y, w, h, deg = 0, fill = '#fff') => tilt(deg, x + w / 2, y + h / 2, () => {
    g.save(); g.shadowColor = 'rgba(90,60,30,.12)'; g.shadowBlur = 8; g.shadowOffsetY = 2;
    rr(g, x, y, w, h, 10); g.fillStyle = fill; g.fill(); g.restore();
  });
  const tape = (x, y, w, deg, color) => tilt(deg, x + w / 2, y + 7, () => { g.fillStyle = color; g.fillRect(x, y, w, 14); });

  // 모눈 종이
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
  g.strokeStyle = GRID; g.lineWidth = 0.6;
  for (let x = 12; x < W; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 12; y < H; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  tape(-10, 18, 90, -12, 'rgba(255,170,190,.55)');
  tape(W - 84, 14, 96, 10, 'rgba(150,215,200,.55)');

  // 제목 · 이름 · 기간 (+ 오른쪽 곰)
  let y = 70;
  text(m.title, 24, y, { font: `30px ${TITLE}` });
  if (bear) g.drawImage(bear, W - 86, 38, 62, 62 * (bear.height / bear.width));
  y += 24; text(m.names, 25, y, { font: `700 14px ${SANS}`, color: '#c2255c' });
  y += 17; text(m.period, 25, y, { font: `11px ${SANS}`, color: SUB });

  // 포스트잇 숫자 셋
  y += 18;
  const notes = [
    ['만난 날', `${r.met}`, '일', '#fff3a8', -3],
    ['다녀온 곳', `${r.places}`, '곳', '#ffd9e4', 2],
    ['함께한 날', `${r.days}`, '일', '#d4f2e6', -1.5],
  ];
  const nw = 98, gap = (W - 48 - nw * 3) / 2;
  notes.forEach(([k, v, unit, color, deg], i) => {
    const x = 24 + i * (nw + gap);
    tilt(deg, x + nw / 2, y + 36, () => {
      g.save(); g.shadowColor = 'rgba(90,60,30,.15)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
      g.fillStyle = color; g.fillRect(x, y, nw, 72); g.restore();
      text(k, x + 10, y + 20, { font: `600 11px ${SANS}`, color: '#6b5d52' });
      g.font = `800 28px ${SANS}`;
      const vw = g.measureText(v).width;
      text(v, x + 10, y + 56, { font: `800 28px ${SANS}` });
      text(unit, x + 14 + vw, y + 56, { font: `600 13px ${SANS}`, color: '#6b5d52' });
    });
  });
  y += 92;

  // 언제 만났을까: 달마다 막대 + 요일 동그라미
  card(18, y, W - 36, 150, 0.6);
  text('📅 언제 만났을까', 32, y + 24, { font: `800 14px ${SANS}` });
  if (r.peakMonth) text(`${r.peakMonth}월에 제일 자주`, W - 32, y + 24, { font: `600 11px ${SANS}`, color: POINT, align: 'right' });
  const max = Math.max(1, ...r.months);
  const bw = (W - 64) / 12;
  r.months.forEach((n, i) => {
    const bh = (n / max) * 52;
    const bx = 32 + i * bw + 2;
    g.fillStyle = r.peakMonth === i + 1 ? POINT : '#ffd8cb';
    if (n) { rr(g, bx, y + 92 - bh, bw - 4, bh, 3); g.fill(); }
    text(`${i + 1}`, bx + (bw - 4) / 2, y + 106, { font: `10px ${SANS}`, color: SUB, align: 'center' });
  });
  const wmax = Math.max(1, ...r.weekdays);
  const dw = (W - 64) / 7;
  r.weekdays.forEach((n, i) => {
    const cx = 32 + dw * i + dw / 2, cy = y + 128;
    g.beginPath(); g.arc(cx, cy, 11, 0, Math.PI * 2);
    g.fillStyle = r.topWeekday === i ? POINT : `rgba(255,122,89,${0.12 + 0.5 * (n / wmax)})`; g.fill();
    text(WEEK[i], cx, cy + 4, { font: `700 10.5px ${SANS}`, color: r.topWeekday === i ? '#fff' : i === 0 ? '#e5484d' : i === 6 ? '#2f6fed' : INK, align: 'center' });
  });
  y += 166;

  // 우리 취향: 비율 막대 + 많은 순 3개
  const mix = (r.tasteMix || []).slice(0, 4);
  card(18, y, W - 36, 84, -0.8);
  text(`🍽️ 우리 취향${r.taste ? ` · ${r.taste}파` : ''}`, 32, y + 24, { font: `800 14px ${SANS}` });
  if (mix.length) {
    let bx = 32; const full = W - 64; // ratio는 전체 방문 중 비율 → 나머지는 회색
    g.save(); rr(g, 32, y + 36, full, 12, 6); g.clip();
    mix.forEach((t) => { const w = t.ratio * full; g.fillStyle = tasteColor(t); g.fillRect(bx, y + 36, w, 12); bx += w; });
    g.fillStyle = '#ddd6d2'; g.fillRect(bx, y + 36, 32 + full - bx, 12);
    g.restore();
    let lx = 32;
    mix.slice(0, 3).forEach((t) => {
      const s = `${tasteLabel(t)} ${Math.round(t.ratio * 100)}%`;
      g.beginPath(); g.arc(lx + 4, y + 66, 4, 0, Math.PI * 2); g.fillStyle = tasteColor(t); g.fill();
      text(s, lx + 12, y + 70, { font: `12px ${SANS}`, color: '#55504b' });
      g.font = `12px ${SANS}`; lx += 12 + g.measureText(s).width + 14;
    });
  } else text('아직 다녀온 기록이 없어요', 32, y + 54, { font: `12px ${SANS}`, color: SUB });
  y += 100;

  // 최애 맛집 · 단골 (폴라로이드처럼 두 장)
  const cut = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);
  const pw = (W - 48) / 2;
  const best = r.bestRated?.[0], reg = r.regulars?.[0] || (r.areas?.[0] && { place: { name: r.areas[0].key }, count: r.areas[0].count });
  [[best && '⭐ 최애 맛집', best && cut(best.place.name, 9), best && `★ ${Number(best.rating).toFixed(1)}`, -2],
   [reg && (r.regulars?.[0] ? '🔁 우리 단골' : '📍 자주 간 동네'), reg && cut(reg.place.name, 9), reg && `${reg.count}번`, 1.8]]
    .forEach(([k, name, sub, deg], i) => {
      const x = 18 + i * (pw + 12);
      card(x, y, pw, 70, deg);
      tilt(deg, x + pw / 2, y + 35, () => {
        text(k || (i ? '🔁 우리 단골' : '⭐ 최애 맛집'), x + 12, y + 22, { font: `700 11.5px ${SANS}`, color: '#6b5d52' });
        text(name || '아직 없어요', x + 12, y + 44, { font: `800 15px ${SANS}`, color: name ? INK : SUB });
        if (sub) text(sub, x + 12, y + 60, { font: `600 11px ${SANS}`, color: POINT });
      });
    });
  y += 88;

  // 위시: 할 것 달성 · 같이 본 것 (진행 막대)
  card(18, y, W - 36, r.watchRate ? 70 : 48, 0.4);
  const prog = (label, done, total, unit, yy) => {
    text(label, 32, yy, { font: `700 12.5px ${SANS}` });
    text(`${done}/${total}${unit}`, W - 32, yy, { font: `700 12px ${SANS}`, color: POINT, align: 'right' });
    rr(g, 32, yy + 7, W - 64, 7, 3.5); g.fillStyle = '#fbe3d8'; g.fill();
    if (total) { rr(g, 32, yy + 7, Math.max(7, (W - 64) * (done / total)), 7, 3.5); g.fillStyle = POINT; g.fill(); }
  };
  if (r.wishRate) prog('🎯 할 것 달성', r.wishRate.done, r.wishRate.total, '개', y + 22);
  else text('🎯 아직 적은 위시가 없어요', 32, y + 28, { font: `12.5px ${SANS}`, color: SUB });
  if (r.watchRate) prog('🎬 같이 본 것', r.watchRate.done, r.watchRate.total, '편', y + 48);

  // 아래: 토끼 + 인사
  if (rabbit) g.drawImage(rabbit, 22, H - 70, 40, 40 * (rabbit.height / rabbit.width));
  text('다음 장도 같이 채워요 💕', W - 24, H - 32, { font: `13px ${TITLE}`, color: '#c2255c', align: 'right' });
  text(m.since ? `D+${m.since} · ${m.issued}` : m.issued, W - 24, H - 16, { font: `10px ${SANS}`, color: SUB, align: 'right' });

  return new Promise((res) => c.toBlob(res, 'image/png'));
}
