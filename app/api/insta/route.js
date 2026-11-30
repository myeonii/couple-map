import { createClient } from '@supabase/supabase-js';
import { parseInstaShareUrl, parseInstaUrl } from '@/lib/insta';

export const runtime = 'nodejs';

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const json = (data, status = 200) => Response.json(data, { status });

async function requireUser(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const { data } = await sb.auth.getUser(token);
  return data?.user || null;
}

const isInstaHost = (url) => {
  try { return ['instagram.com', 'www.instagram.com', 'm.instagram.com'].includes(new URL(url).hostname.toLowerCase()); }
  catch { return false; }
};

// 인스타 공유 단축 링크(/share/…) → 실제 게시물·릴스 주소
// 리다이렉트를 한 단계씩 따라가며 인스타 도메인만 허용 (SSRF 방지)
export async function POST(req) {
  if (!(await requireUser(req))) return json({ error: '로그인이 필요해요' }, 401);
  let body;
  try { body = await req.json(); } catch { return json({ error: '잘못된 요청' }, 400); }

  let current = parseInstaShareUrl(body?.url);
  if (!current) return json({ error: '인스타 공유 링크가 아니에요' }, 400);
  try {
    for (let i = 0; i < 4; i++) {
      const res = await fetch(current, {
        redirect: 'manual',
        headers: { 'user-agent': UA, accept: 'text/html' },
        signal: AbortSignal.timeout(6000),
      });
      const loc = res.headers.get('location');
      if (!(res.status >= 300 && res.status < 400 && loc)) break;
      current = new URL(loc, current).toString();
      const post = parseInstaUrl(current);
      if (post) return json({ url: post.url });
      if (!isInstaHost(current)) break;
    }
  } catch {
    return json({ error: '인스타에 연결하지 못했어요. 잠시 뒤 다시 해 주세요' }, 502);
  }
  return json({ error: '게시물 주소를 찾지 못했어요. 게시물 화면의 링크 복사로 다시 해 주세요' }, 422);
}
