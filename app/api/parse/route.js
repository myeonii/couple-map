import { createClient } from '@supabase/supabase-js';
import {
  isAllowedHost, extractUrl, sourceOf, extractPlaceId, parseShareText,
  cleanOgTitle, readMeta, addressScore, parseKakaoPlacePage,
} from '@/lib/share';
import { guessTheme, splitRegion } from '@/lib/places';

export const runtime = 'nodejs';

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function json(data, status = 200) {
  return Response.json(data, { status });
}

// 로그인한 사용자만 호출 가능 (카카오 키 남용 방지)
async function requireUser(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const { data } = await sb.auth.getUser(token);
  return data?.user || null;
}

// 리다이렉트를 한 단계씩 따라가며 허용된 도메인인지 확인 (SSRF 방지)
async function resolveUrl(url, maxHops = 6) {
  let current = url;
  for (let i = 0; i < maxHops; i++) {
    if (!isAllowedHost(current)) {
      if (i === 0) throw new Error('지원하지 않는 링크예요 (네이버/카카오 지도만 가능)');
      // 지도 회사가 중간 주소를 바꿔도 멈추지 않게: 모르는 곳은 열지 않고 주소(장소 ID)만 씀
      return { finalUrl: current, html: '' };
    }
    const res = await fetch(current, {
      redirect: 'manual',
      headers: { 'user-agent': UA, accept: 'text/html' },
      signal: AbortSignal.timeout(6000),
    });
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) {
      current = new URL(loc, current).toString();
      continue;
    }
    const html = res.ok ? (await res.text()).slice(0, 300_000) : '';
    return { finalUrl: current, html };
  }
  return { finalUrl: current, html: '' };
}

// 카카오 장소 페이지는 전체 브라우저 UA로 부르면 403이라 짧은 UA를 씀
const KAKAO_PAGE_UA = 'Mozilla/5.0';

async function fetchHtml(url, ua = UA) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': ua }, signal: AbortSignal.timeout(6000) });
    return res.ok ? (await res.text()).slice(0, 300_000) : '';
  } catch {
    return '';
  }
}

async function kakaoKeyword(query) {
  const key = process.env.KAKAO_REST_API_KEY;
  if (!key) throw new Error('서버에 KAKAO_REST_API_KEY가 설정되지 않았어요');
  const u = new URL('https://dapi.kakao.com/v2/local/search/keyword.json');
  u.searchParams.set('query', query);
  u.searchParams.set('size', '10');
  const res = await fetch(u, {
    headers: { Authorization: `KakaoAK ${key}` },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`카카오 검색 실패 (${res.status})`);
  const data = await res.json();
  return (data.documents || []).map((d) => {
    const address = d.road_address_name || d.address_name || '';
    const { sido, sigungu } = splitRegion(d.address_name || address);
    return {
      kakaoId: d.id,
      name: d.place_name,
      address,
      lat: Number(d.y),
      lng: Number(d.x),
      category: d.category_name,
      theme: guessTheme(d.category_name, d.category_group_code),
      sido,
      sigungu,
      placeUrl: d.place_url,
    };
  });
}

export async function POST(req) {
  const user = await requireUser(req);
  if (!user) return json({ error: '로그인이 필요해요' }, 401);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: '잘못된 요청' }, 400);
  }

  try {
    // 1) 이름으로 직접 검색
    if (body.q) {
      const candidates = await kakaoKeyword(String(body.q).slice(0, 80));
      return json({ source: 'manual', sourceUrl: null, query: body.q, candidates });
    }

    // 2) 공유 텍스트/링크 해석
    const text = String(body.text || '').slice(0, 2000);
    const hint = parseShareText(text);
    const url = extractUrl(text);
    if (!url) {
      if (!hint.name) return json({ error: '링크나 장소 이름을 입력해 주세요' }, 400);
      const candidates = await kakaoKeyword(hint.name);
      return json({ source: 'manual', sourceUrl: null, query: hint.name, candidates });
    }

    const source = sourceOf(url);
    if (!source) return json({ error: '네이버 지도나 카카오맵 링크만 지원해요' }, 400);

    const { finalUrl, html } = await resolveUrl(url);
    const placeId = extractPlaceId(finalUrl);

    let name = hint.name;
    if (!name) name = cleanOgTitle(readMeta(html, 'og:title'));
    if (!name && placeId && source === 'naver') {
      const h = await fetchHtml(`https://m.place.naver.com/place/${placeId}/home`);
      name = cleanOgTitle(readMeta(h, 'og:title'));
    }
    if (!name && placeId && source === 'kakao') {
      const h = await fetchHtml(`https://place.map.kakao.com/${placeId}`, KAKAO_PAGE_UA);
      name = cleanOgTitle(readMeta(h, 'og:title'));
    }
    if (!name) {
      return json({
        source, sourceUrl: url, query: '', candidates: [],
        error: '링크에서 장소 이름을 못 찾았어요. 이름으로 검색해 주세요',
      });
    }

    let candidates = await kakaoKeyword(name);
    // 카카오 검색 API에는 지도 앱에 있는 가게가 다 들어 있지 않음(새로 생겼거나 이름이 바뀐 곳 등)
    // 카카오 링크인데 검색 결과에 그 가게가 없으면, 공개 장소 페이지에서 이름·주소·좌표를 읽어 맨 앞에 넣음
    if (source === 'kakao' && /^\d+$/.test(placeId || '') && !candidates.some((c) => c.kakaoId === placeId)) {
      const page = parseKakaoPlacePage(await fetchHtml(`https://place.map.kakao.com/${placeId}`, KAKAO_PAGE_UA), placeId);
      if (page) {
        const { sido, sigungu } = splitRegion(page.address);
        candidates.unshift({ ...page, category: '', theme: guessTheme(page.name), sido, sigungu });
      }
    }
    // 카카오 링크면 같은 ID를, 아니면 주소가 비슷한 곳을 맨 위로
    candidates.sort((a, b) => {
      if (source === 'kakao' && placeId) {
        if (a.kakaoId === placeId) return -1;
        if (b.kakaoId === placeId) return 1;
      }
      return addressScore(hint.address, b.address) - addressScore(hint.address, a.address);
    });

    return json({ source, sourceUrl: url, query: name, candidates });
  } catch (e) {
    return json({ error: e.message || '알 수 없는 오류' }, 500);
  }
}
