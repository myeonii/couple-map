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

// 인스타 앱 '공유'의 단축 링크: instagram.com/share/CODE (또는 /share/reel/CODE, /share/p/CODE)
// 실제 게시물 주소는 서버에서 리다이렉트를 따라가야 알 수 있어서 정규화된 단축 링크만 돌려줌
export function parseInstaShareUrl(input) {
  let u;
  try { u = new URL(String(input).trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !HOSTS.includes(u.hostname.toLowerCase())) return null;
  const m = u.pathname.match(/^\/share\/(?:(p|reel|reels|tv)\/)?([A-Za-z0-9_-]{5,64})\/?$/i);
  if (!m) return null;
  return `https://www.instagram.com/share/${m[1] ? `${m[1].toLowerCase()}/` : ''}${m[2]}`;
}

// 공유 문구에서 인스타 단축 링크(/share/…)만 찾기 (중복 제거)
export function extractInstaShareUrls(text) {
  const found = String(text || '').match(/https?:\/\/[^\s<>"']+/g) || [];
  const out = [];
  for (const raw of found) {
    const s = parseInstaShareUrl(raw);
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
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
