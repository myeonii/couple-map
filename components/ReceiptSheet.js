'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { receiptLines, monthEnd } from '@/lib/memories';
import { drawReport } from './reportPoster';
import './ReceiptSheet.css';

// 연말정산 영수증: 리포트에서 핵심만 한 줄씩 뽑아 화면 가득 띄움 (리포트 연도 칩을 따라감)
// '이미지로 저장'은 같은 내용을 캔버스에 다시 그려 PNG로 → 폰은 공유 창(사진에 저장), 안 되면 내려받기
// (화면 캡처 라이브러리는 iOS 사파리에서 빈 그림이 나오기도 해서 직접 그림)
const dot = (ymd) => ymd.replaceAll('-', '.');

export function receiptMeta({ year, thisYear, today, startedOn, names }) {
  // year: 'YYYY' | 'all' | 'YYYY-MM'(월별)
  const month = year.length === 7 ? +year.slice(5) : null;
  const title = year === 'all' ? '지금까지 정산' : month ? `${month}월 정산` : `${year} 연말정산`;
  const reportTitle = year === 'all' ? '지금까지 우리 리포트' : month ? `${month}월 우리 리포트` : `${year} 우리 리포트`;
  const period = year === 'all' ? (startedOn ? `${dot(startedOn)} – ${dot(today)}` : `~ ${dot(today)}`)
    : month ? `${dot(year)}.01 – ${dot(year === today.slice(0, 7) ? today : monthEnd(year))}`
    : `${year}.01.01 – ${year === thisYear ? dot(today) : `${year}.12.31`}`;
  const since = startedOn && startedOn <= today ? Math.round((Date.parse(today) - Date.parse(startedOn)) / 86400000) + 1 : null;
  return { title, reportTitle, period, issued: dot(today), names: names.length ? names.join(' ♥ ') : '우리 둘', since };
}

// 바코드 줄 굵기 (그림·화면 같은 무늬)
const BARS = [2, 1, 3, 1, 1, 2, 3, 1, 2, 2, 1, 3, 1, 2, 1, 1, 3, 2, 1, 2, 3, 1, 1, 2, 2, 1, 3, 1, 2, 1, 3, 2];

export default function ReceiptSheet({ r, cover, onClose }) {
  const lines = receiptLines(r);
  const m = receiptMeta(cover);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState('receipt'); // receipt 영수증 | report 리포트 전체 한 장
  const [imgUrl, setImgUrl] = useState(null);

  // 리포트는 저장할 그림을 그대로 미리 보여 줌 (화면과 저장이 같게)
  useEffect(() => {
    if (mode !== 'report') return;
    let url = null, alive = true;
    drawReport(r, m).then((blob) => {
      if (!alive || !blob) return;
      url = URL.createObjectURL(blob);
      setImgUrl(url);
    });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); setImgUrl(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, r]);

  async function saveImage() {
    if (saving) return;
    setSaving(true);
    try {
      const blob = mode === 'report' ? await drawReport(r, m) : await drawReceipt(lines, m, r.days);
      const name = `우리-${m.title.replace(/\s+/g, '-')}${mode === 'report' ? '-리포트' : ''}.png`;
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: m.title }).catch(() => {}); // 공유 창을 닫아도 오류 아님
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div className="rcpt-overlay" role="dialog" aria-label={m.title} onClick={onClose}>
      <div className="rcpt-scroll">
        <div className="rcpt-modes" onClick={(e) => e.stopPropagation()}>
          {[['receipt', '🧾 영수증'], ['report', '📊 리포트']].map(([k, label]) => (
            <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{label}</button>
          ))}
        </div>
        {mode === 'report' ? (
          <div className="rcpt-img" onClick={(e) => e.stopPropagation()}>
            {imgUrl ? <img src={imgUrl} alt={`${m.title} 리포트`} /> : <span className="spinner" />}
          </div>
        ) : (
        <div className="rcpt" onClick={(e) => e.stopPropagation()}>
          <div className="rcpt-brand">OUR RECEIPT</div>
          <div className="rcpt-title">{m.title}</div>
          <div className="rcpt-names">{m.names}</div>
          <div className="rcpt-meta"><span>기간</span><span>{m.period}</span></div>
          <div className="rcpt-meta"><span>발행</span><span>{m.issued}</span></div>
          <div className="rcpt-rule" />
          {lines.map((l) => (
            <div key={l.label} className="rcpt-line">
              <span>{l.label}</span><i />
              {/* 이름(value)만 …로 줄고 별점·횟수(tail)는 늘 보임 */}
              <b><span className="rcpt-v">{l.value}</span>{l.tail && <em className="rcpt-tail">{l.tail}</em>}</b>
            </div>
          ))}
          {lines.length === 0 && <div className="rcpt-meta" style={{ justifyContent: 'center' }}>아직 정산할 기록이 없어요</div>}
          <div className="rcpt-total"><span>TOTAL 함께한 날</span><b>{r.days}일</b></div>
          {m.since && <div className="rcpt-meta"><span>사귄 지</span><span>D+{m.since}</span></div>}
          <div className="rcpt-barcode" aria-hidden="true">
            {BARS.map((w, i) => <span key={i} style={{ width: w * 2, marginRight: (i % 3) + 1 }} />)}
          </div>
          <div className="rcpt-thanks">다음 장도 같이 채워요 💕</div>
        </div>
        )}
        <div className="rcpt-actions" onClick={(e) => e.stopPropagation()}>
          <button className="btn" onClick={onClose}>닫기</button>
          <button className="btn dark" disabled={saving} onClick={saveImage}>
            {saving ? <span className="spinner" /> : '📥 이미지로 저장'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// 캔버스에 영수증 그리기 (폭 360 기준 × 3배로 또렷하게)
async function drawReceipt(lines, m, days) {
  const S = 3, W = 360, PAD = 26, LINE = 30;
  // 아래 y 쌓는 값과 맞춤: 머리 198 + 줄들 + TOTAL 58 + (사귄 지 18) + 바코드·인사 70 + 아래 여백
  const H = 350 + lines.length * LINE + (m.since ? 18 : 0) + (lines.length ? 0 : 30);
  const c = document.createElement('canvas');
  c.width = W * S; c.height = H * S;
  const g = c.getContext('2d');
  g.scale(S, S);
  const SANS = '-apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  const MONO = 'ui-monospace, Menlo, monospace';
  const INK = '#3b3531', SUB = '#8a7b6e', RULE = '#d9c9b6', PAPER = '#fffaf2', POINT = '#ff7a59';
  // 배경 + 위아래 톱니
  g.fillStyle = '#f1e8dc'; g.fillRect(0, 0, W, H);
  g.fillStyle = PAPER; g.fillRect(0, 8, W, H - 16);
  for (let x = 7; x < W + 7; x += 14) {
    g.beginPath(); g.arc(x, 8, 7, Math.PI, 0); g.fill();
    g.beginPath(); g.arc(x, H - 8, 7, 0, Math.PI); g.fill();
  }
  const text = (t, x, y, { font, color = INK, align = 'left' }) => { g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
  const dash = (y, w = 1, gap = [4, 4]) => { g.save(); g.strokeStyle = RULE; g.lineWidth = w; g.setLineDash(gap); g.beginPath(); g.moveTo(PAD, y); g.lineTo(W - PAD, y); g.stroke(); g.restore(); };
  let y = 44;
  text('OUR RECEIPT', W / 2, y, { font: `12px ${MONO}`, color: '#a08f80', align: 'center' }); y += 34;
  text(m.title, W / 2, y, { font: `800 26px ${SANS}`, align: 'center' }); y += 26;
  text(m.names, W / 2, y, { font: `700 15px ${SANS}`, color: '#c2255c', align: 'center' }); y += 28;
  const meta = (a, b) => { text(a, PAD, y, { font: `12.5px ${SANS}`, color: SUB }); text(b, W - PAD, y, { font: `12.5px ${SANS}`, color: SUB, align: 'right' }); y += 18; };
  meta('기간', m.period); meta('발행', m.issued);
  y += 4; dash(y, 1.5); y += 26;
  for (const l of lines) {
    text(l.label, PAD, y, { font: `14px ${SANS}`, color: '#55504b' });
    g.font = `14px ${SANS}`;
    const lw = g.measureText(l.label).width;
    // 값 = 이름 + (별점·횟수). 이름만 줄이고 뒤쪽은 늘 그림
    g.font = `700 14px ${SANS}`;
    const tw = l.tail ? g.measureText(l.tail).width + 6 : 0;
    const room = W - PAD * 2 - lw - 30 - tw; // 이름이 쓸 수 있는 폭 (점선 최소 몫 빼고)
    let v = l.value;
    if (g.measureText(v).width > room) {
      while (v.length > 1 && g.measureText(`${v}…`).width > room) v = v.slice(0, -1);
      v = `${v}…`;
    }
    if (l.tail) text(l.tail, W - PAD, y, { font: `700 14px ${SANS}`, color: POINT, align: 'right' });
    text(v, W - PAD - tw, y, { font: `700 14px ${SANS}`, align: 'right' });
    const vw = g.measureText(v).width + tw;
    // 이름과 값 사이 점선 이음
    g.save(); g.strokeStyle = RULE; g.setLineDash([1.5, 3.5]); g.beginPath();
    g.moveTo(PAD + lw + 8, y - 4); g.lineTo(W - PAD - vw - 8, y - 4); g.stroke(); g.restore();
    y += LINE;
  }
  if (!lines.length) { text('아직 정산할 기록이 없어요', W / 2, y, { font: `13px ${SANS}`, color: SUB, align: 'center' }); y += 30; }
  // TOTAL
  g.fillStyle = INK; g.fillRect(PAD, y - 8, W - PAD * 2, 2);
  y += 22;
  text('TOTAL 함께한 날', PAD, y, { font: `700 13px ${MONO}` });
  text(`${days}일`, W - PAD, y + 2, { font: `800 20px ${SANS}`, color: POINT, align: 'right' });
  y += 14; g.fillStyle = INK; g.fillRect(PAD, y, W - PAD * 2, 2); y += 22;
  if (m.since) meta('사귄 지', `D+${m.since}`);
  // 바코드
  y += 6;
  let bx = (W - BARS.reduce((n, w, i) => n + w * 2 + (i % 3) + 1, 0)) / 2;
  g.fillStyle = INK;
  BARS.forEach((w, i) => { g.fillRect(bx, y, w * 2, 40); bx += w * 2 + (i % 3) + 1; });
  y += 64;
  text('다음 장도 같이 채워요 💕', W / 2, y, { font: `13px ${SANS}`, color: SUB, align: 'center' });
  return new Promise((res) => c.toBlob(res, 'image/png'));
}
