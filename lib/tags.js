// 위시 태그: 글 안의 '#여행' 같은 해시태그 (순수 함수 — 테스트 가능)
// 맨 앞이나 띄어쓰기 뒤의 #만 태그로 봄 (링크 안의 #는 무시)

const TAG_RE = /(^|\s)#([0-9A-Za-z가-힣ㄱ-ㅎ_]{1,20})/g;

// '강릉 가기 #여행 #기차' → ['여행', '기차'] (순서 유지, 중복 제거)
export function extractTags(text) {
  const out = [];
  for (const m of String(text || '').matchAll(TAG_RE)) if (!out.includes(m[2])) out.push(m[2]);
  return out;
}

// 태그를 뺀 본문 (남는 띄어쓰기 정리, 줄바꿈은 유지)
export function stripTags(text) {
  return String(text || '')
    .replace(TAG_RE, '$1')
    .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n')
    .trim();
}

// 위시 칩 말고 다른 곳(타임라인·캘린더·상세 등)에 글로 보여 줄 때: 태그는 빼고 한 줄로
// 태그만 적은 위시('#여행')면 빈 글이 되니 그땐 원래 글 (# 없이)
export function wishLine(text) {
  const s = String(text || '');
  const plain = stripTags(s).replace(/\s+/g, ' ').trim();
  return plain || s.replace(/#/g, '').replace(/\s+/g, ' ').trim();
}

// 위시 목록에서 태그별 개수 (많은 순, 같으면 가나다)
export function countTags(items, getText = (x) => x) {
  const m = new Map();
  items.forEach((it) => extractTags(getText(it)).forEach((t) => m.set(t, (m.get(t) || 0) + 1)));
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// 필터 줄에 보일 태그: 많은 순 앞 n개. 고른 태그가 그 밖이면 맨 앞에 붙여서 늘 보이게
// counts: countTags 결과 [[태그, 개수]...]
export function topTags(counts, active, n) {
  const top = counts.slice(0, n);
  if (active && active !== 'all' && !top.some(([t]) => t === active)) {
    const hit = counts.find(([t]) => t === active);
    if (hit) return [hit, ...top];
  }
  return top;
}

// 커서 바로 앞에 쓰는 중인 태그: '강릉 #여' + 커서 → { start: 3, q: '여' }. '#'만 쳤으면 q는 ''
// 맨 앞이나 띄어쓰기 뒤의 #만 (링크 안 # 무시). 아니면 null
export function tagQueryAt(text, caret) {
  const before = String(text || '').slice(0, caret);
  const m = before.match(/(^|\s)#([0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ_]{0,20})$/);
  if (!m) return null;
  return { start: before.length - m[2].length - 1, q: m[2] };
}

// 추천할 기존 태그: q로 시작하는 것 먼저, 그다음 q가 들어 있는 것. 이미 글에 있는 태그·q와 똑같은 것은 뺌
// all: 많이 쓴 순 태그 이름 목록
export function suggestTags(all, q, exclude = [], limit = 8) {
  const pool = all.filter((t) => !exclude.includes(t) && t !== q);
  const starts = pool.filter((t) => t.startsWith(q));
  const contains = q ? pool.filter((t) => !t.startsWith(q) && t.includes(q)) : [];
  return [...starts, ...contains].slice(0, limit);
}

// 쓰는 중인 '#여' 자리를 '#여행 '으로 바꿈 → { text, caret }
export function insertTag(text, start, caret, tag) {
  const s = String(text || '');
  const after = s.slice(caret).replace(/^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ_]*/, ''); // 커서 뒤에 붙은 글자도 같이 바꿈
  const head = `${s.slice(0, start)}#${tag}`;
  const sep = after.startsWith(' ') || after.startsWith('\n') ? '' : ' ';
  return { text: head + sep + after, caret: head.length + 1 };
}
