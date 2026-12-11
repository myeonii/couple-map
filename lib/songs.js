// 우리의 선곡: 유튜브(뮤직) 링크에서 영상 번호를 꺼내고, 유튜브가 알려 준 제목·채널을 '곡 · 가수'로 나눔
// 유튜브 뮤직 곡은 유튜브 영상과 번호가 같아서 music.youtube.com/watch?v=번호 로 앱에서 바로 열림

const ID_RE = /^[A-Za-z0-9_-]{11}$/;

// 붙여 넣은 글(공유 문구 포함)에서 유튜브 영상 번호. 못 찾으면 null
export function youtubeId(text = '') {
  const m = String(text).match(/https?:\/\/[^\s<>"')\]]+/i);
  if (!m) return null;
  let u;
  try { u = new URL(m[0]); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'music.youtube.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else {
      const p = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/);
      if (p) id = p[1];
    }
  }
  return id && ID_RE.test(id) ? id : null;
}

export const musicUrl = (id) => `https://music.youtube.com/watch?v=${id}`;
export const songThumb = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

// 제목 뒤에 붙는 군더더기: (Official MV), [M/V], (Lyrics) 등
const NOISE_RE = /\s*[([【]\s*(?:official|offical|공식|m\s*\/?\s*v|mv|music video|lyric|lyrics|가사|audio|visualizer|performance video|teaser|4k|hd|hq|original)[^)\]】]*[)\]】]/gi;

// '(… OST)' 묶음: 괄호 안에 괄호가 한 번 더 있어도 통째로 ("(My Love From the Star(별에서 온 그대) OST)")
const OST_RE = /\s*\((?:[^()]|\([^()]*\))*\bOST\)/gi;
const HANGUL = /[가-힣]/;

// 영어 이름 뒤 괄호에 한글이 있으면 한글로: "Through the Night (밤편지)" → "밤편지", "IU(아이유)" → "아이유"
// (유튜브는 올린 사람이 쓴 제목 그대로 주고, 한국어 설정으로 불러도 안 바뀜 → 제목 안의 한글을 골라 씀)
export function preferHangul(s = '') {
  const m = String(s).trim().match(/^(.+?)\s*\(([^()]*)\)$/);
  if (m && HANGUL.test(m[2]) && !HANGUL.test(m[1])) return m[2].trim();
  return String(s).trim();
}

// 가수 이름은 한글만: 유튜브 뮤직은 같은 가수도 곡마다 '로이킴'·'로이킴 Roy Kim'·'로이킴(Roy Kim)'·'Roy Kim(로이킴)'로 줌
// 여럿이면 사람마다 ('로이킴 Roy Kim, 김선재 Kim Sun Jae' → '로이킴, 김선재'), 영어가 앞이어도 ('Roy Kim 로이킴' → '로이킴')
// 한글 이름이 없으면 그대로 ('NewJeans')
export function koreanArtist(s = '') {
  return String(s).trim().split(/(\s*,\s*|\s+&\s+|\s+및\s+)/).map((part, i) => (i % 2 ? part : oneKoreanArtist(part))).join('');
}
function oneKoreanArtist(s) {
  const t = preferHangul(s);
  const m = t.match(/^([가-힣][가-힣0-9\s]*?)\s*(?:\(\s*[A-Za-z][^()]*\)|\s[A-Za-z][A-Za-z0-9\s.&'-]*)$/)
    || t.match(/^[A-Za-z][A-Za-z0-9\s.&'-]*?\s+([가-힣][가-힣0-9\s]*)$/);
  return m ? m[1].trim() : t;
}

// 유튜브 제목·채널(oEmbed의 title·author_name) → { title, artist }
// - 자동 생성 곡('가수 - Topic' 채널): 제목이 곧 곡 이름
// - 뮤직비디오 '가수 - 곡 (Official MV)', 원더케이 '[MV] 가수 _ 곡': 구분자 앞뒤로 나눔
// - 그 밖엔 채널 이름을 가수로
// 마지막에 둘 다 한글 이름이 괄호에 있으면 한글로
export function splitSongMeta(title = '', author = '') {
  const t = String(title).replace(NOISE_RE, '').replace(OST_RE, '')
    .replace(/\s*[[【][^\]】]*[\]】]/g, '')   // [MV]·[가사/Lyrics]·[유희열의 스케치북…] 같은 대괄호는 통째로
    .replace(/\s+[|│l]\s+.*$/, '')            // "곡 | KBS 방송", "곡 l S2 EP.104" 뒤쪽
    .replace(/\s+(?:official\s+)?(?:m\s*\/\s*v|mv)$/i, '')
    .replace(/\s+/g, ' ').trim();
  const a = String(author).trim();
  const out = (title, artist) => ({ title: preferHangul(title), artist: preferHangul(artist) });
  const topic = a.match(/^(.*?)\s*-\s*Topic$/i);
  if (topic) return out(t, topic[1]);
  // 케이팝: "NewJeans (뉴진스) 'Attention' Official MV", "… 'Ditto' Performance Video" → 따옴표 안이 곡, 앞이 가수
  const quoted = t.match(/^([^'"‘“-]+?)\s+['‘"“]([^'’"”]+)['’"”]/);
  if (quoted) return out(quoted[2], quoted[1]);
  // "가수 - 곡", "가수- 곡"(앞 칸 없음), "가수 _ 곡"
  const dash = t.match(/^(.+?)\s*[-–—]\s+(.+)$/) || t.match(/^(.+?)\s+_\s+(.+)$/);
  if (dash) return out(dash[2].replace(/^['"‘“]|['"’”]$/g, ''), dash[1]);
  // 채널 이름이 가수: "이지금 [IU Official]" → IU, "비비 BIBI Official" → 비비 BIBI
  const off = a.match(/[[(]\s*(.+?)\s+official\s*[\])]/i);
  return out(t, off ? off[1] : a.replace(/\s*(?:official|공식)\s*$/i, ''));
}

// ── 노래 검색 (키 없이 유튜브 검색 결과 화면을 읽음) ──
// 유튜브가 화면 모양을 바꾸면 빈 목록이 될 수 있음 → 그땐 링크 붙여넣기로

// 검색 결과 HTML 안 ytInitialData에서 영상들: [{ id, raw, channel, length, artist, music }]
// artist: 가수 본인 채널(인증 음표 배지)인지
// music: 유튜브 뮤직 곡(음원사가 올린 자동 생성 곡)인지 — 설명이 늘 'Provided to YouTube by 유통사'로 시작함
export function parseYoutubeSearch(html = '') {
  const m = String(html).match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!m) return [];
  let data;
  try { data = JSON.parse(m[1]); } catch { return []; }
  const out = [];
  (function walk(o) {
    if (!o || typeof o !== 'object') return;
    if (o.videoRenderer) {
      const v = o.videoRenderer;
      const raw = (v.title?.runs || []).map((r) => r.text).join('');
      if (v.videoId && ID_RE.test(v.videoId) && raw) {
        out.push({
          id: v.videoId, raw,
          channel: v.ownerText?.runs?.[0]?.text || '',
          length: v.lengthText?.simpleText || '',
          artist: (v.ownerBadges || []).some((b) => /ARTIST/.test(b.metadataBadgeRenderer?.style || '')),
          music: /^\s*Provided to YouTube by/i.test((v.detailedMetadataSnippets?.[0]?.snippetText?.runs || []).map((r) => r.text).join('')),
        });
      }
      return;
    }
    for (const x of Object.values(o)) walk(x);
  })(data);
  return out.filter((v, i) => out.findIndex((w) => w.id === v.id) === i);
}

const LEN_MIN = (s) => s.split(':').map(Number).reduce((a, n) => a * 60 + n, 0) / 60;
// 유튜브 뮤직 곡만 찾는 검색어: 자동 생성 곡 설명 첫 문구를 붙임 (유튜브 뮤직 검색은 로그인 없이는 곡을 안 줌)
export const musicQuery = (q) => `${q} "Provided to YouTube by"`;

const JUNK_RE = /노래방|karaoke|\bMR\b|\binst\b|instrumental|연주곡|cover|커버|tutorial|강좌|1시간|연속\s*듣기|playlist|플레이리스트|반복|tarot|타로|reaction|리액션|practice|연습|직캠|fancam|단독샷|교차편집|shorts/i;
const SOFT_RE = /piano|피아노|acapella|a cappella|remix|sped up|slowed|8d|lo-?fi|music box|오르골|ver\.?\)/i;
const STAGE_RE = /stage|live|라이브|무대|performance|스케치북|인기가요|뮤직뱅크|music bank|@/i;
const squash = (s) => String(s).toLowerCase().replace(/\s+/g, '');

// 점수: 찾은 말이 제목에 있으면 +3(채널 이름에만 있으면 +1)·가수 본인 채널 +2·공식 +1,
// 무대·라이브 −1, 피아노·리믹스 같은 다른 버전 −2, 노래방·커버·연습·연주곡·1시간 반복·긴 영상 −3
function songScore(v, words) {
  const inTitle = words.some((w) => squash(v.raw).includes(w));
  const inChannel = !inTitle && words.some((w) => squash(v.channel).includes(w));
  return (inTitle ? 3 : inChannel ? 1 : 0) + (v.artist ? 2 : 0) + (/official|공식/i.test(v.raw) ? 1 : 0)
    - (STAGE_RE.test(v.raw) ? 1 : 0) - (SOFT_RE.test(v.raw) ? 2 : 0)
    - (JUNK_RE.test(v.raw) ? 3 : 0) - (v.length && LEN_MIN(v.length) > 10 ? 3 : 0) - (!v.length ? 3 : 0);
}
const qWords = (q) => String(q).split(/\s+/).map(squash).filter(Boolean);

// 노래 고르기 쉬운 순으로 (점수가 같으면 유튜브 순서 그대로). minScore보다 낮으면 뺌
export function rankSongResults(list = [], max = 8, q = '', minScore = -Infinity) {
  const words = qWords(q);
  return list.map((v, i) => ({ v, s: songScore(v, words), i }))
    .filter(({ s }) => s >= minScore)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, max)
    .map(({ v }) => ({ ...v, ...splitSongMeta(v.raw, v.channel) }));
}

// 유튜브 뮤직 곡에서 뺄 것: 연주곡·노래방 등(JUNK) + 피아노·리믹스·다른 언어판
const OTHER_VER_RE = /japanese|english|chinese|일본어|영어|중국어/i;
const notSong = (s) => JUNK_RE.test(s) || SOFT_RE.test(s) || OTHER_VER_RE.test(s);
const artistKey = (s) => squash(s).replace(/\(.*?\)/g, '');

// 유튜브 뮤직 곡 후보: musicQuery 검색 결과에서 유튜브 순서 그대로 앞쪽 n개 (연주곡·리믹스·다른 언어판 빼고)
// 설명 첫 문구(music)는 유튜브가 화면을 다르게 줄 때 빠지기도 해서 여기선 안 따짐 → 유튜브 뮤직에 물어 음원인지 확인(route)
export function musicCandidates(list = [], n = 20) {
  const seen = new Set();
  return list.filter((v) => {
    const key = squash(v.raw) + '|' + v.channel.replace(/\s*-\s*Topic$/i, '');
    if (notSong(v.raw) || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, n);
}

// 유튜브 뮤직 검색(로그인 없이) 응답 → 앨범·싱글 번호(MPREb_…) 몇 개
// 로그인 없이는 '노래' 칸을 안 주고 앨범·싱글만 줌. 유튜브 일반 검색엔 뮤비·라이브만 잔뜩이라 음원이 안 잡히는 곡('최유리 숲')을 여기서 찾음
export function musicAlbumIds(json, n = 4) {
  const ids = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object' || ids.length >= n) return;
    const r = o.musicResponsiveListItemRenderer || o.musicCardShelfRenderer;
    const id = r && JSON.stringify(r).match(/"browseId":"(MPREb_[\w-]+)"/)?.[1];
    if (id && !ids.includes(id)) ids.push(id);
    for (const k in o) walk(o[k]);
  };
  walk(json);
  return ids.slice(0, n);
}

// 유튜브 뮤직 앨범 화면 응답 → 수록곡 [{ id, raw, channel: '', length, album: true, by }]
// by: 수록곡 둘째 칸 가수(여럿이 부른 앨범) 또는 앨범 머리의 가수 (hl=ko라 '최유리 (Choi Yu Ree)'처럼 한국어)
// 곡 정보는 route가 player에 다시 묻고, 막히면(배포 서버) 이 값으로 (guessMusicMeta)
export function musicAlbumTracks(json) {
  const out = [];
  let by = '';
  const runs = (c) => c?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (o.musicResponsiveHeaderRenderer && !by) by = (o.musicResponsiveHeaderRenderer.straplineTextOne?.runs || []).map((r) => r.text).join('').trim();
    const it = o.musicResponsiveListItemRenderer;
    if (it) {
      const id = it.playlistItemData?.videoId;
      const raw = runs(it.flexColumns?.[0])[0]?.text || '';
      const who = runs(it.flexColumns?.[1]).map((r) => r.text).join('').trim();
      const length = it.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs?.[0]?.text || '';
      if (/^[\w-]{11}$/.test(id || '') && !out.some((v) => v.id === id)) out.push({ id, raw, channel: '', length, album: true, by: who });
      return;
    }
    for (const k in o) walk(o[k]);
  };
  walk(json);
  return out.map((v) => ({ ...v, by: v.by || by }));
}

// 유튜브 뮤직 next(재생 목록 화면) 응답 → metaFromMusic에 넣을 { title, author, musicVideoType } | null
// player가 봇 확인으로 막힐 때 대신 씀. 가수 줄은 '아이유(IU) • Palette • 2017년'이라 첫 토막만
export function nextVideoInfo(json, id) {
  let hit = null;
  const walk = (o) => {
    if (hit || !o || typeof o !== 'object') return;
    const p = o.playlistPanelVideoRenderer;
    if (p && p.videoId === id) { hit = p; return; }
    for (const k in o) walk(o[k]);
  };
  walk(json);
  if (!hit) return null;
  const text = (t) => (t?.runs || []).map((r) => r.text).join('').trim();
  const title = text(hit.title);
  if (!title) return null;
  return {
    title,
    author: text(hit.longBylineText || hit.shortBylineText).split(' • ')[0].trim(),
    musicVideoType: hit.navigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType || '',
  };
}

// player·next 둘 다 못 물어볼 때(배포 서버 IP는 유튜브가 봇 확인으로 막음) 후보만 보고 곡 정보 → { title, artist, atv } | null
// - 유튜브 뮤직 앨범 수록곡: 곧 음원. 이름·가수는 앨범 화면 그대로
// - 유튜브 검색에서 설명이 'Provided to YouTube by'로 시작(music): 음원. 제목·채널을 나눔
// - 그 밖(뮤비·가사 영상): 음원인지 몰라서 null (음원만 띄움)
export function guessMusicMeta(v = {}) {
  if (v.album && v.raw) return { title: String(v.raw).trim(), artist: koreanArtist(v.by || ''), atv: true };
  if (v.music && v.raw) {
    const m = splitSongMeta(v.raw, v.channel);
    return { title: m.title, artist: koreanArtist(m.artist), atv: true };
  }
  return null;
}

// 유튜브 뮤직에 물어본 후보들 [{ ...v, verified, title, artist, atv }] (verified: 가수 본인 채널) → 위에 올릴 유튜브 뮤직 곡 (최대 n개, 유튜브 순서 그대로)
// - 음원(atv)만. 한국어 이름에 (Inst.) 같은 게 붙었으면 다시 뺌
// - 같은 곡이 앨범마다 따로 있어서 곡 이름·가수가 같으면 하나만 ('No Words Can Say'·'달리 표현할 수 없어요' → 같은 곡)
// - 곡 이름으로 찾았을 때(곡 이름에 검색어가 든 음원이 있을 때): 맨 위 하나 + 그 뒤로는 곡 이름에 검색어가 든 곡만, 3개까지
//   (뉴진스 디토 → Ditto 뒤에 ETA·Attention이 줄줄이 왔음. 'Ditto · NewJeans'처럼 한글로 찾았는데 영어 이름인 곡이 있어서
//   맨 위 하나는 검색어가 없어도 둠)
// - 가수 이름 한 낱말로 찾았을 때('뉴진스'·'아이유': 곡 이름엔 검색어가 없음): 맨 위 곡과 같은 가수의 음원만 5개까지.
//   맨 위는 가수 본인 채널 음원 먼저 (안 그러면 '뉴진스 스탈 배경' 같은 남의 곡이 끼었음)
// (점수로 다시 매기면 '성시경 너의 모든 순간'에 임영웅 버전이 먼저 와서 유튜브 순서를 씀)
export function pickMusicTop(checked = [], q = '', n = 10, nArtist = 10) {
  const words = qWords(q);
  const inTitle = (v) => words.some((w) => squash(v.title).includes(w));
  // 10분 넘는 건 곡 모음 라이브('로이킴의 킬링보이스를 라이브로!')
  const songs = checked.filter((v) => v.atv && !notSong(v.title) && !JUNK_RE.test(v.artist || '') && !(v.length && LEN_MIN(v.length) > 10));
  // 같은 가수: 같은 채널이거나 이름이 같음 (이름은 곡마다 영어가 붙었다 말았다 해서 채널도 봄 — 로이킴이 4곡만 떴음)
  const same = (a, b) => (a.verified && b.verified && a.channel === b.channel) || artistKey(koreanArtist(a.artist)) === artistKey(koreanArtist(b.artist));
  // 가수 본인 곡 중 곡 이름에 검색어가 든 게 없으면 가수 이름으로 찾은 것 (남이 올린 '뉴진스 스탈 배경' 같은 곡 이름은 안 봄)
  const byArtist = words.length === 1 && songs.some((v) => v.verified) && !songs.some((v) => v.verified && inTitle(v));
  // 곡 이름이 검색어 한 낱말과 똑같은 곡이 있으면 그게 맨 위 ('최유리 숲' → '숲'. 안 그러면 '여행ㅣ들어봐! 유리의 숲'이 먼저 왔음)
  const exact = songs.find((v) => words.includes(squash(v.title)));
  const first = (byArtist && songs.find((v) => v.verified)) || exact || songs[0];
  if (!first) return [];
  const max = byArtist ? nArtist : n;
  const seen = new Set();
  const top = [];
  for (const v of [first, ...songs.filter((x) => x !== first)]) {
    if (top.length >= max) break;
    const key = squash(v.title) + '|' + artistKey(v.artist);
    if (seen.has(key)) continue;
    if (top.length && !(byArtist ? same(v, first) : inTitle(v))) continue;
    seen.add(key);
    top.push({ ...v, music: true });
  }
  return top;
}

// 위에 올린 유튜브 뮤직 곡 + 나머지 영상(점수 순, 같은 영상은 빼고) → 최대 max개
export function mergeSongSearch(top = [], videoList = [], q = '', max = 8) {
  const ids = new Set(top.map((v) => v.id));
  const rest = rankSongResults(videoList.filter((v) => !ids.has(v.id)), max - top.length, q).map((v) => ({ ...v, music: false }));
  return [...top, ...rest];
}

// 유튜브 뮤직(WEB_REMIX player)이 준 영상 정보 → { title, artist, atv } (모르면 null)
// 유튜브 뮤직은 한국어로 물으면 곡 이름을 한국어로 줌: 검색·oEmbed엔 'No Words Can Say'인데 여기선 '달리 표현할 수 없어요'
// 음원(ATV)·공식 뮤비(OMV)는 이미 곡 이름·가수로 정리돼 와서 그대로, 일반 영상(UGC)이나 '가수 - 곡' 모양이면 나눠서
// atv: 유튜브 뮤직 음원인지 (검색 결과 위에 '유튜브 뮤직'으로 올릴 것)
export function metaFromMusic(d) {
  const title = String(d?.title || '').trim();
  const author = String(d?.author || '').trim();
  if (!title) return null;
  const type = d?.musicVideoType || '';
  const clean = /MUSIC_VIDEO_TYPE_(ATV|OMV)/.test(type) && !/\s[-–—|_]\s/.test(title);
  const meta = clean ? { title, artist: author.replace(/\s*-\s*Topic$/i, '') } : splitSongMeta(title, author);
  return { ...meta, artist: koreanArtist(meta.artist), atv: type === 'MUSIC_VIDEO_TYPE_ATV' };
}

// 지도 위 '오늘의 선곡'에 띄울 곡: 플리에서 게시를 누른 시각(posted_at)·넣은 시각(created_at) 중 늦은 쪽이 제일 최근인 곡
// (새로 넣으면 그 곡이, 예전 곡을 게시하면 그 곡이)
export function postedSong(songs = []) {
  const at = (s) => Math.max(Date.parse(s.created_at) || 0, Date.parse(s.posted_at) || 0);
  return songs.reduce((best, s) => (!best || at(s) > at(best) ? s : best), null);
}

// 플리 창 순서: 게시 중인 곡 맨 위, 나머지는 받은 순서(최근 넣은 순) 그대로
export function playlistOrder(songs = []) {
  const top = postedSong(songs);
  return top ? [top, ...songs.filter((s) => s !== top)] : [...songs];
}

// 오늘(이 기기 날짜 기준) 넣은 곡인지 — 플리에서 '오늘' 표시
export function addedOn(s, ymd) {
  const d = new Date(s?.created_at || '');
  if (Number.isNaN(d.getTime())) return false;
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` === ymd;
}
