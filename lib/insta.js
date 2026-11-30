// 인스타그램 게시물/릴스 링크 해석 (순수 함수 — 테스트 가능)

const HOSTS = ['instagram.com', 'www.instagram.com', 'm.instagram.com'];
const KINDS = { p: 'p', reel: 'reel', reels: 'reel', tv: 'tv' };

// 'https://www.instagram.com/p/ABC/?igsh=..' → { kind: 'p', code: 'ABC', url, embed }
export function parseInstaUrl(input) {
  let u;
  try { u = new URL(String(input).trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !HOSTS.includes(u.hostname.toLowerCase())) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  // /p/CODE, /reel/CODE, 또는 /아이디/p/CODE
  for (let i = 0; i < parts.length - 1; i++) {
    const kind = KINDS[parts[i].toLowerCase()];
    const code = parts[i + 1];
    if (kind && /^[A-Za-z0-9_-]{5,64}$/.test(code)) {
      const url = `https://www.instagram.com/${kind}/${code}/`;
      return { kind, code, url, embed: `${url}embed/` };
    }
  }
  return null;
}

// 공유 문구에서 인스타 링크를 모두 찾아 정규화된 URL 배열로 (중복 제거)
export function extractInstaUrls(text) {
  const found = String(text || '').match(/https?:\/\/[^\s<>"']+/g) || [];
  const out = [];
  for (const raw of found) {
    const p = parseInstaUrl(raw);
    if (p && !out.includes(p.url)) out.push(p.url);
  }
  return out;
}
