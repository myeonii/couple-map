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

// 위시 목록에서 태그별 개수 (많은 순, 같으면 가나다)
export function countTags(items, getText = (x) => x) {
  const m = new Map();
  items.forEach((it) => extractTags(getText(it)).forEach((t) => m.set(t, (m.get(t) || 0) + 1)));
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
