import { createClient } from '@supabase/supabase-js';
import { splitSongMeta, parseYoutubeSearch, musicQuery, metaFromMusic, musicCandidates, pickMusicTop, musicAlbumIds, musicAlbumTracks, guessMusicMeta, nextVideoInfo } from '@/lib/songs';

export const runtime = 'nodejs';

// 우리의 선곡 (부르는 곳은 youtube.com·music.youtube.com 고정, 브라우저에서 바로 부르면 CORS에 막혀서 서버에서)
// - { id }: 영상 번호로 곡 이름·가수. 유튜브 뮤직에 한국어로 물어보고(한국어 곡 이름), 안 되면 유튜브 oEmbed
// - { q }: 노래 검색. 키 없이 유튜브 검색 결과 화면을 읽음 (화면 모양이 바뀌면 빈 목록 → 링크 붙여넣기 안내)
const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YTM_CONTEXT = { client: { clientName: 'WEB_REMIX', clientVersion: '1.20251201.01.00', hl: 'ko', gl: 'KR' } };
const UA ='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

async function requireUser(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const { data } = await sb.auth.getUser(token);
  return data?.user || null;
}

export async function POST(req) {
  if (!(await requireUser(req))) return Response.json({ error: '로그인이 필요해요' }, { status: 401 });
  const { id, q } = await req.json().catch(() => ({}));
  if (typeof q === 'string') return search(q.trim().slice(0, 80));
  if (!ID_RE.test(id || '')) return Response.json({ error: '유튜브 뮤직 곡 링크가 아니에요' }, { status: 400 });
  const music = await musicMeta(id);
  if (music) return Response.json({ title: music.title, artist: music.artist });
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return Response.json({ error: '곡 정보를 못 읽었어요 (비공개 곡일 수 있어요)' }, { status: 404 });
    const d = await res.json();
    return Response.json(splitSongMeta(d.title, d.author_name));
  } catch {
    return Response.json({ error: '곡 정보를 못 읽었어요. 잠시 뒤 다시 해 주세요' }, { status: 502 });
  }
}

// 유튜브 뮤직에 영상 하나를 한국어로 물어 곡 이름·가수 (유튜브 뮤직 앱에 보이는 그 이름). 실패하면 null
// 검색·oEmbed는 올린 사람이 쓴 기본 제목('No Words Can Say')인데, 여기선 '달리 표현할 수 없어요'로 옴
// 배포 서버(Vercel)에선 player가 봇 확인으로 막혀서 next(재생 목록 화면)에 한 번 더 물음 — 이름·음원 여부가 같이 옴
async function musicMeta(id) {
  try {
    const d = await ytm('player', { videoId: id });
    if (d.videoDetails?.videoId === id) return metaFromMusic(d.videoDetails);
  } catch { /* next로 */ }
  try {
    return metaFromMusic(nextVideoInfo(await ytm('next', { videoId: id }), id));
  } catch {
    return null;
  }
}

// 유튜브 검색 결과 화면 하나 읽기 (sp=EgIQAQ%3D%3D: 영상만, 채널·재생목록 빼고). 실패하면 빈 목록
async function ytSearch(query) {
  try {
    const url = `https://www.youtube.com/results?hl=ko&gl=KR&sp=EgIQAQ%253D%253D&search_query=${encodeURIComponent(query)}`;
    const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'ko-KR,ko;q=0.9' }, signal: AbortSignal.timeout(8000) });
    return res.ok ? parseYoutubeSearch(await res.text()) : [];
  } catch {
    return [];
  }
}

// 유튜브 뮤직 곡만 찾는 검색 → 후보를 유튜브 뮤직에 직접 물어 음원인지 확인하고 한국어 곡 이름으로 (넣을 때 저장되는 이름과 같게)
// 일반 영상(뮤비·가사 영상·커버)은 안 띄움 (사용자 요청: 유튜브 뮤직 곡만)
async function search(q) {
  if (!q) return Response.json({ results: [] });
  const [music, albums] = await Promise.all([ytSearch(musicQuery(q)), albumTracks(q)]);
  // 유튜브 검색 후보 뒤에 유튜브 뮤직 앨범 수록곡 (검색엔 뮤비·라이브만 나와 음원이 안 잡히는 곡이 있어서)
  const cands = musicCandidates(music);
  const ids = new Set(cands.map((v) => v.id));
  let top = pickMusicTop(await check([...cands, ...musicCandidates(albums.filter((v) => !ids.has(v.id)), 15)]), q);
  // 유튜브가 가끔 음원 없는 화면을 줘서('성시경 너의 모든 순간'이 0곡) 그땐 그냥 검색 결과도 한 번 더 물어봄
  if (!top.length) {
    const seen = new Set(music.map((v) => v.id));
    top = pickMusicTop(await check(musicCandidates((await ytSearch(q)).filter((v) => !seen.has(v.id)))), q);
  }
  if (!music.length && !albums.length && !top.length) return Response.json({ error: '검색이 안 돼요. 링크를 붙여 넣어 주세요' }, { status: 502 });
  return Response.json({ results: top });
}

// 유튜브 뮤직 검색에 나온 앨범·싱글 몇 개를 열어 수록곡 (로그인 없이는 노래를 바로 안 주고 앨범만 줘서). 실패하면 빈 목록
async function albumTracks(q) {
  try {
    const ids = musicAlbumIds(await ytm('search', { query: q }));
    const pages = await Promise.all(ids.map((id) => ytm('browse', { browseId: id }).catch(() => null)));
    return pages.flatMap((p) => (p ? musicAlbumTracks(p) : []));
  } catch {
    return [];
  }
}

async function ytm(endpoint, body) {
  const res = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://music.youtube.com', 'user-agent': UA },
    body: JSON.stringify({ context: YTM_CONTEXT, ...body }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

// 후보마다 유튜브 뮤직에 물어 곡 정보 (verified: 가수 본인 채널 — artist는 유튜브 뮤직 가수 이름으로 덮임)
// 배포 서버(Vercel)에선 유튜브가 player를 봇 확인으로 막아 전부 null → '찾는 곡이 없어요'만 떴음.
// 그땐 앨범 수록곡·'Provided to YouTube by' 표시로 음원인지 짐작 (앨범 수록곡은 가수 본인 것이라 verified)
async function check(list) {
  const checked = await Promise.all(list.map(async (v) => {
    const m = await musicMeta(v.id);
    if (m) return { ...v, verified: v.artist, ...m };
    const g = guessMusicMeta(v);
    return g && { ...v, verified: v.artist || !!v.album, ...g };
  }));
  return checked.filter(Boolean);
}
