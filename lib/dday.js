// 디데이/기념일 계산 (순수 함수 — 테스트 가능)
// 날짜는 'YYYY-MM-DD' 문자열. 시작한 날을 1일로 세요 (한국식).

const DAY = 86400000;

function toUtc(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3]);
}

export function todayYmd(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

function fmt(utc) {
  const d = new Date(utc);
  return `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}`;
}

// 시작일부터 오늘까지 며칠째인지 (시작일 = 1). 미래면 0 이하.
export function dayCount(start, today) {
  const s = toUtc(start), t = toUtc(today);
  if (s == null || t == null) return null;
  return Math.round((t - s) / DAY) + 1;
}

// 오늘 이후(오늘 포함) 가장 가까운 기념일: 100일 단위, 매년 주년
export function nextAnniversary(start, today) {
  const s = toUtc(start), t = toUtc(today);
  if (s == null || t == null || t < s) return null;
  const count = Math.round((t - s) / DAY) + 1;

  const hundred = Math.ceil(count / 100) * 100;
  const cands = [{ label: `${hundred}일`, utc: s + (hundred - 1) * DAY }];

  const sd = new Date(s);
  for (let y = 1; y < 200; y++) {
    const utc = Date.UTC(sd.getUTCFullYear() + y, sd.getUTCMonth(), sd.getUTCDate());
    if (utc >= t) { cands.push({ label: `${y}주년`, utc }); break; }
  }

  const best = cands.sort((a, b) => a.utc - b.utc)[0];
  return { label: best.label, date: fmt(best.utc), dLeft: Math.round((best.utc - t) / DAY) };
}

export function formatYmd(ymd) {
  const u = toUtc(ymd);
  return u == null ? '' : fmt(u);
}

// 다음 데이트 표시: { date: '12.6(일)', when: 'D-6' | '내일' | '오늘' }. 지났거나 없으면 null
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export function nextDateLabel(ymd, today) {
  const d = toUtc(ymd), t = toUtc(today);
  if (d == null || t == null || d < t) return null;
  const left = Math.round((d - t) / DAY);
  const x = new Date(d);
  return {
    date: `${x.getUTCMonth() + 1}.${x.getUTCDate()}(${WEEK[x.getUTCDay()]})`,
    when: left === 0 ? '오늘' : left === 1 ? '내일' : `D-${left}`,
  };
}

// 날짜별로 묶을 때 제목 (지난 쪽지 등): '오늘' · '어제' · '12월 1일 (월)' · 다른 해면 '2025년 12월 1일 (월)'
export function dayHeading(ymd, today) {
  const d = toUtc(ymd), t = toUtc(today);
  if (d == null) return '';
  if (t != null && d === t) return '오늘';
  if (t != null && d === t - DAY) return '어제';
  const x = new Date(d);
  const md = `${x.getUTCMonth() + 1}월 ${x.getUTCDate()}일 (${WEEK[x.getUTCDay()]})`;
  return String(ymd).slice(0, 4) === String(today || '').slice(0, 4) ? md : `${x.getUTCFullYear()}년 ${md}`;
}

// 목록 카드용 짧은 날짜: 올해면 '12.1', 아니면 '25.12.1'
export function shortYmd(ymd, today) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
  if (!m) return '';
  const md = `${Number(m[2])}.${Number(m[3])}`;
  return m[1] === String(today || '').slice(0, 4) ? md : `${m[1].slice(2)}.${md}`;
}

// 그날의 기념일들 (캘린더 표시용): 100일 단위 · 매년 주년 · 생일(양력, 매년 같은 월·일)
//   start: 시작한 날 / birthdays: [{ name, ymd }]
//   → [{ kind: 'days' | 'year' | 'birthday', label }]  예: '300일', '1주년', '도니'
export function specialDays(ymd, start, birthdays = []) {
  const out = [];
  const md = (s) => (s || '').slice(5, 10);
  if (start && ymd > start) {
    const n = dayCount(start, ymd);
    if (n % 100 === 0) out.push({ kind: 'days', label: `${n}일` });
    const years = +ymd.slice(0, 4) - +start.slice(0, 4);
    if (years > 0 && md(ymd) === md(start)) out.push({ kind: 'year', label: `${years}주년` });
  }
  birthdays.forEach((b) => {
    if (b.ymd && md(b.ymd) === md(ymd) && ymd >= b.ymd) out.push({ kind: 'birthday', label: b.name });
  });
  return out;
}
