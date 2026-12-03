import { createClient } from '@supabase/supabase-js';
import { kakaoDocToCandidate, EXPLORE_GROUPS } from '@/lib/places';

export const runtime = 'nodejs';

const json = (data, status = 200) => Response.json(data, { status });

// 로그인한 사용자만 호출 가능 (카카오 키 남용 방지)
async function requireUser(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const { data } = await sb.auth.getUser(token);
  return data?.user || null;
}

async function kakaoCategory(code, lat, lng, radius) {
  const key = process.env.KAKAO_REST_API_KEY;
  if (!key) throw new Error('서버에 KAKAO_REST_API_KEY가 설정되지 않았어요');
  const u = new URL('https://dapi.kakao.com/v2/local/search/category.json');
  u.searchParams.set('category_group_code', code);
  u.searchParams.set('x', String(lng));
  u.searchParams.set('y', String(lat));
  u.searchParams.set('radius', String(radius));
  u.searchParams.set('sort', 'distance');
  u.searchParams.set('size', '15');
  const res = await fetch(u, { headers: { Authorization: `KakaoAK ${key}` }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`카카오 검색 실패 (${res.status})`);
  const data = await res.json();
  return (data.documents || []).map(kakaoDocToCandidate);
}

// 이 근처 둘러보기: { lat, lng, theme: 'food' | 'cafe' | 'fun', radius? } → 가까운 순 장소 후보 (최대 15곳)
export async function POST(req) {
  if (!(await requireUser(req))) return json({ error: '로그인이 필요해요' }, 401);
  let body;
  try { body = await req.json(); } catch { return json({ error: '잘못된 요청' }, 400); }
  const lat = Number(body?.lat), lng = Number(body?.lng);
  const codes = EXPLORE_GROUPS[body?.theme];
  if (!codes || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return json({ error: '잘못된 요청' }, 400);
  }
  const radius = Math.min(Math.max(Number(body?.radius) || 3000, 500), 20000); // 카카오 최대 20km
  try {
    const lists = await Promise.all(codes.map((c) => kakaoCategory(c, lat, lng, radius)));
    const seen = new Set();
    const items = lists.flat()
      .filter((c) => (seen.has(c.kakaoId) ? false : seen.add(c.kakaoId)))
      .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))
      .slice(0, 15);
    return json({ items });
  } catch (e) {
    return json({ error: e.message || '근처 장소를 찾지 못했어요' }, 502);
  }
}
