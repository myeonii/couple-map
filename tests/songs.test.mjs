import test from 'node:test';
import assert from 'node:assert/strict';
import { youtubeId, musicUrl, splitSongMeta, preferHangul, koreanArtist, parseYoutubeSearch, rankSongResults, mergeSongSearch, musicQuery, metaFromMusic, musicCandidates, pickMusicTop, musicAlbumTracks, guessMusicMeta, nextVideoInfo, postedSong, playlistOrder, addedOn } from '../lib/songs.js';

test('유튜브 링크에서 영상 번호', () => {
  assert.equal(youtubeId('https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=abc'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://youtu.be/dQw4w9WgXcQ?si=x'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RD'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://m.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('이 노래 들어봐 https://music.youtube.com/watch?v=dQw4w9WgXcQ&feature=share'), 'dQw4w9WgXcQ');
});

test('유튜브가 아니거나 번호가 없으면 null', () => {
  assert.equal(youtubeId('https://music.youtube.com/playlist?list=PL123'), null);
  assert.equal(youtubeId('https://example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(youtubeId('그냥 글'), null);
  assert.equal(youtubeId('https://youtu.be/short'), null);
});

test('유튜브 뮤직 앱 주소', () => {
  assert.equal(musicUrl('dQw4w9WgXcQ'), 'https://music.youtube.com/watch?v=dQw4w9WgXcQ');
});

test('곡 이름·가수 나누기', () => {
  // 자동 생성 곡: 채널 '가수 - Topic'
  assert.deepEqual(splitSongMeta('사랑은 늘 도망가', '임영웅 - Topic'), { title: '사랑은 늘 도망가', artist: '임영웅' });
  // 뮤직비디오: '가수 - 곡 (Official MV)'
  assert.deepEqual(splitSongMeta("IU(아이유) - 'Love wins all' MV", 'Rabbit'), { title: 'Love wins all', artist: '아이유' });
  assert.deepEqual(splitSongMeta('NewJeans - Ditto (Official MV)', 'HYBE LABELS'), { title: 'Ditto', artist: 'NewJeans' });
  assert.deepEqual(splitSongMeta('AKMU - 어떻게 이별까지 사랑하겠어 [M/V]', 'YG'), { title: '어떻게 이별까지 사랑하겠어', artist: 'AKMU' });
  assert.deepEqual(splitSongMeta("NewJeans (뉴진스) 'Attention' Official MV", 'HYBE LABELS'), { title: 'Attention', artist: '뉴진스' });
  assert.deepEqual(splitSongMeta('Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)', 'Rick Astley'),
    { title: 'Never Gonna Give You Up', artist: 'Rick Astley' });
  // 하이픈 없음: 채널 이름이 가수
  assert.deepEqual(splitSongMeta('밤양갱', '비비 BIBI Official'), { title: '밤양갱', artist: '비비 BIBI' });
});

test('괄호 안 한글 이름을 골라 씀 (유튜브에서 실제로 받은 제목들)', () => {
  assert.equal(preferHangul('Through the Night (밤편지)'), '밤편지');
  assert.equal(preferHangul('IU(아이유)'), '아이유');
  assert.equal(preferHangul('밤편지'), '밤편지');
  assert.equal(preferHangul('사랑 (Love)'), '사랑 (Love)'); // 바깥이 한글이면 그대로
  assert.equal(preferHangul('Ditto'), 'Ditto');            // 한글 이름이 없으면 영어 그대로
  // 자동 생성 곡
  assert.deepEqual(splitSongMeta('Through the Night (밤편지)', 'IU - Topic'), { title: '밤편지', artist: 'IU' });
  // 원더케이: '[MV] 가수 _ 영어(한글)'
  assert.deepEqual(splitSongMeta('[MV] IU(아이유) _ Through the Night(밤편지)', '1theK (원더케이)'), { title: '밤편지', artist: '아이유' });
  assert.deepEqual(splitSongMeta('[MV] 성시경 _ Every Moment Of You(너의 모든 순간) (Original) (My Love From the Star(별에서 온 그대) OST)', '1theK (원더케이)'),
    { title: '너의 모든 순간', artist: '성시경' });
  // 가사 채널
  assert.deepEqual(splitSongMeta('아이유(IU) - 밤편지 [가사/Lyrics]', '웅키'), { title: '밤편지', artist: '아이유(IU)' });
  assert.deepEqual(splitSongMeta('아이유- 밤편지 [가사 Lyrics]', 'RESTSTOP'), { title: '밤편지', artist: '아이유' });
});

// 유튜브 검색 결과 화면 흉내 (실제 '밤편지' 검색에서 받은 값 일부)
const vr = (videoId, title, channel, length, badge, desc) => ({ videoRenderer: {
  videoId, title: { runs: [{ text: title }] }, ownerText: { runs: [{ text: channel }] },
  ...(desc ? { detailedMetadataSnippets: [{ snippetText: { runs: [{ text: desc }] } }] } : {}),
  ...(length ? { lengthText: { simpleText: length } } : {}),
  ...(badge ? { ownerBadges: [{ metadataBadgeRenderer: { style: badge } }] } : {}),
} });
const page = (items) => `<script>var ytInitialData = ${JSON.stringify({ contents: { list: items } })};</script>`;

test('검색 결과 화면에서 영상 꺼내기', () => {
  const html = page([
    vr('EjMTw4xLcBI', '아이유(IU) - 밤편지 [가사/Lyrics]', '웅키', '4:14', 'BADGE_STYLE_TYPE_VERIFIED'),
    { shelfRenderer: { items: [vr('6744glqD6lk', 'Through the Night (밤편지)', '이지금 [IU Official]', '4:14', 'BADGE_STYLE_TYPE_VERIFIED_ARTIST', 'Provided to YouTube by Kakao Entertainment')] } },
    vr('EjMTw4xLcBI', '중복', '웅키', '4:14'),
  ]);
  assert.deepEqual(parseYoutubeSearch(html), [
    { id: 'EjMTw4xLcBI', raw: '아이유(IU) - 밤편지 [가사/Lyrics]', channel: '웅키', length: '4:14', artist: false, music: false },
    { id: '6744glqD6lk', raw: 'Through the Night (밤편지)', channel: '이지금 [IU Official]', length: '4:14', artist: true, music: true },
  ]);
  assert.deepEqual(parseYoutubeSearch('<html>바뀐 화면</html>'), []);
});

test('검색 결과 순서: 가수 채널·공식 위로, 노래방·커버·긴 영상 아래로', () => {
  const list = parseYoutubeSearch(page([
    vr('EjMTw4xLcBI', '아이유(IU) - 밤편지 [가사/Lyrics]', '웅키', '4:14'),
    vr('D67jNiKLWC8', '[TJ노래방] 밤편지 - IU / TJ Karaoke', 'TJ노래방', '4:20'),
    vr('X___ocs7Pl0', "존박이 부르는 아이유 '밤편지' 커버", '존박 John Park', '4:57', 'BADGE_STYLE_TYPE_VERIFIED_ARTIST'),
    vr('15Gbo7Xcy80', '연애운 주파수 STUDY WITH ME', 'NEW밤편지타로', '3:49:53'),
    vr('6744glqD6lk', 'Through the Night (밤편지)', '이지금 [IU Official]', '4:14', 'BADGE_STYLE_TYPE_VERIFIED_ARTIST'),
  ]));
  const r = rankSongResults(list);
  assert.deepEqual(r.map((x) => x.id), ['6744glqD6lk', 'EjMTw4xLcBI', 'X___ocs7Pl0', 'D67jNiKLWC8', '15Gbo7Xcy80']);
  assert.equal(r[0].title, '밤편지');
  assert.equal(r[1].title, '밤편지');
  assert.equal(rankSongResults(list, 2).length, 2);
});

test('검색 결과 제목 정리: 따옴표 뒤 꼬리·대괄호·방송 정보·채널의 [가수 Official]', () => {
  assert.deepEqual(splitSongMeta("NewJeans (뉴진스) 'Ditto' Performance Video", 'NewJeans'), { title: 'Ditto', artist: '뉴진스' });
  assert.deepEqual(splitSongMeta('Through the Night (밤편지)', '이지금 [IU Official]'), { title: '밤편지', artist: 'IU' });
  assert.deepEqual(splitSongMeta('아이유 - 밤편지 [유희열의 스케치북/You Heeyeol’s Sketchbook] | KBS 200918 방송', 'KBS Kpop'), { title: '밤편지', artist: '아이유' });
  assert.deepEqual(splitSongMeta('[피크닉라이브소풍] 아이유 - 밤편지 (IU - Through the Night) l S2 EP.104 (ENG)', 'ALL THE K-POP'),
    { title: '밤편지 (IU - Through the Night)', artist: '아이유' });
});

test('검색어가 제목에 든 곡이 가수 채널의 다른 곡보다 위', () => {
  const list = [
    { id: 'LajvR3lH1cg', raw: 'Meaning of you (너의 의미)', channel: '이지금 [IU Official]', length: '3:16', artist: true },
    { id: 'EjMTw4xLcBI', raw: '아이유(IU) - 밤편지 [가사/Lyrics]', channel: '웅키', length: '4:14', artist: false },
    { id: 'Km71Rr9K-Bw', raw: '아이유 밤편지 댄스 연습', channel: '이지금 [IU Official]', length: '3:11', artist: true },
  ];
  assert.deepEqual(rankSongResults(list, 8, '밤편지').map((r) => r.id), ['EjMTw4xLcBI', 'LajvR3lH1cg', 'Km71Rr9K-Bw']);
});

test('유튜브 뮤직이 준 한국어 곡 정보 (실제 응답)', () => {
  assert.deepEqual(metaFromMusic({ title: '달리 표현할 수 없어요', author: '로이킴', musicVideoType: 'MUSIC_VIDEO_TYPE_ATV' }),
    { title: '달리 표현할 수 없어요', artist: '로이킴', atv: true });
  assert.deepEqual(metaFromMusic({ title: '밤편지', author: '아이유(IU)', musicVideoType: 'MUSIC_VIDEO_TYPE_ATV' }), { title: '밤편지', artist: '아이유', atv: true });
  assert.deepEqual(metaFromMusic({ title: 'Ditto', author: 'NewJeans', musicVideoType: 'MUSIC_VIDEO_TYPE_OMV' }), { title: 'Ditto', artist: 'NewJeans', atv: false });
  // 일반 영상·'가수 - 곡' 모양은 나눠서
  assert.deepEqual(metaFromMusic({ title: '아이유(IU) - 밤편지 [가사/Lyrics]', author: '웅키', musicVideoType: 'MUSIC_VIDEO_TYPE_UGC' }), { title: '밤편지', artist: '아이유', atv: false });
  assert.deepEqual(metaFromMusic({ title: '로이킴(Roy Kim) - 달리 표현할 수 없어요 | 세로라이브', author: '로이킴', musicVideoType: 'MUSIC_VIDEO_TYPE_ATV' }),
    { title: '달리 표현할 수 없어요', artist: '로이킴', atv: true });
  assert.equal(metaFromMusic({}), null);
  assert.equal(metaFromMusic(null), null);
});

test('유튜브 뮤직 곡 후보: 유튜브 순서대로, 연주곡·리믹스·다른 언어판·같은 영상 빼고 앞쪽 n개', () => {
  const v = (id, raw, channel) => ({ id, raw, channel, length: '4:04', artist: true, music: false }); // 설명 문구가 빠진 화면이어도
  const r = musicCandidates([
    v('8cGEiru8z8M', '君のすべての瞬間 -Japanese ver.-', '성시경 SUNG SI KYUNG'),
    v('OdFVPP_Rcos', 'Every moment of you', '성시경 SUNG SI KYUNG'),
    v('OdFVPP_Rco2', 'Every moment of you', '성시경 SUNG SI KYUNG - Topic'),
    v('Ja4cIsLZ8YI', 'Every moment of you (Instrumental)', '성시경 SUNG SI KYUNG'),
    v('Dk9L4P1qP2g', 'Ditto – 250 Remix', 'NewJeans'),
    v('eXLhaj9RXRw', 'Every Moment of you (너의 모든 순간)', '임영웅'),
  ], 6);
  assert.deepEqual(r.map((x) => x.id), ['OdFVPP_Rcos', 'eXLhaj9RXRw']);
});

test('위에 올릴 유튜브 뮤직 곡: 음원만, 한국어 이름으로 같은 곡 하나만, 맨 위 + 검색어 든 곡', () => {
  const c = (id, title, artist, atv = true) => ({ id, raw: '', channel: '', title, artist, atv });
  // '달리 표현할 수 없어요': 앨범만 다른 같은 곡 두 개 (하나는 원래 'No Words Can Say')
  assert.deepEqual(pickMusicTop([
    c('nwksfZMJXXs', '달리 표현할 수 없어요', '로이킴'),
    c('xxxxxxxxxxx', '달리 표현할 수 없어요', '로이킴(Roy Kim)'),
    c('m58jTRmfBJc', '달리 표현할 수 없어요 (Inst.)', '로이킴'),
    c('yyyyyyyyyyy', '달리 표현할 수 없어요 (No Other Words)', 'Cloud Atlas'),
  ], '달리 표현할 수 없어요').map((x) => [x.id, x.music]), [['nwksfZMJXXs', true], ['yyyyyyyyyyy', true]]);
  // 뉴진스 디토: 맨 위 Ditto는 검색어가 없어도, 뒤의 ETA는 빼고. 뮤비(OMV)는 위에 안 올림
  assert.deepEqual(pickMusicTop([
    c('pSUydWEqKwE', 'Ditto', 'NewJeans', false),
    c('V6TEcoNUmc8', 'Ditto', 'NewJeans'),
    c('aaaaaaaaaaa', 'ETA', 'NewJeans'),
  ], '뉴진스 디토').map((x) => x.id), ['V6TEcoNUmc8']);
  // 영어 원제목이어도 유튜브 뮤직이 준 한국어 이름으로 검색어를 봄
  assert.deepEqual(pickMusicTop([
    c('OdFVPP_Rcos', '너의 모든 순간', '성시경'),
    c('eXLhaj9RXRw', '너의 모든 순간', '임영웅'),
    c('bbbbbbbbbbb', '거리에서', '성시경'),
  ], '성시경 너의 모든 순간').map((x) => x.id), ['OdFVPP_Rcos', 'eXLhaj9RXRw']);
});

test('유튜브 뮤직 곡 + 나머지 영상: 같은 영상은 한 번만, 합쳐서 max개', () => {
  const top = [{ id: '6744glqD6lk', title: '밤편지', artist: '아이유(IU)', music: true }];
  const videos = [
    { id: '6744glqD6lk', raw: 'Through the Night (밤편지)', channel: '이지금 [IU Official]', length: '4:14', artist: true, music: true },
    { id: 'EjMTw4xLcBI', raw: '아이유(IU) - 밤편지 [가사/Lyrics]', channel: '웅키', length: '4:14', artist: false, music: false },
    { id: 'D67jNiKLWC8', raw: '[TJ노래방] 밤편지 - IU / TJ Karaoke', channel: 'TJ노래방', length: '4:20', artist: false, music: false },
  ];
  const r = mergeSongSearch(top, videos, '밤편지', 2);
  assert.deepEqual(r.map((x) => [x.id, x.music]), [['6744glqD6lk', true], ['EjMTw4xLcBI', false]]);
  assert.equal(musicQuery('밤편지'), '밤편지 "Provided to YouTube by"');
});

test('koreanArtist: 가수 이름은 한글만', () => {
  assert.equal(koreanArtist('로이킴 Roy Kim'), '로이킴');
  assert.equal(koreanArtist('로이킴 ROY KIM'), '로이킴');
  assert.equal(koreanArtist('로이킴(Roy Kim)'), '로이킴');
  assert.equal(koreanArtist('Roy Kim(로이킴)'), '로이킴');
  assert.equal(koreanArtist('아이유'), '아이유');
  assert.equal(koreanArtist('NewJeans'), 'NewJeans');
  assert.equal(koreanArtist('박종민 및 로이킴'), '박종민 및 로이킴');
  assert.equal(koreanArtist('로이킴 Roy Kim, 김선재 Kim Sun Jae'), '로이킴, 김선재');
  assert.equal(koreanArtist('Roy Kim 로이킴'), '로이킴');
  assert.equal(koreanArtist('아이유(IU) & 이적 Lee Juck'), '아이유 & 이적');
  assert.equal(koreanArtist('NewJeans, 아이유'), 'NewJeans, 아이유');
  assert.equal(koreanArtist('Earth, Wind & Fire'), 'Earth, Wind & Fire');
});

test('가수 이름 한 낱말로 찾으면: 가수 본인 채널 음원을 맨 위로, 같은 가수 음원만 10개까지', () => {
  const c = (id, title, artist, verified = true) => ({ id, raw: '', channel: '', title, artist, verified, atv: true });
  // 실제 '뉴진스' 검색: 남이 올린 '뉴진스 스탈 배경'이 먼저 와도 가수 본인 곡부터
  const r = pickMusicTop([
    c('95FsjcgZSHU', '뉴진스 스탈 배경', '왕즈 푸른바람', false),
    c('2Kff0U8w-aU', 'OMG', 'NewJeans'),
    c('B1Vv1zQyR04', 'Right Now', 'NewJeans'),
    c('aaaaaaaaaaa', 'Attention', 'NewJeans'),
    c('bbbbbbbbbbb', 'Hype Boy', 'NewJeans'),
    c('ccccccccccc', 'Ditto', 'NewJeans'),
    c('ddddddddddd', 'ETA', 'NewJeans'),
  ], '뉴진스');
  assert.deepEqual(r.map((x) => x.title), ['OMG', 'Right Now', 'Attention', 'Hype Boy', 'Ditto', 'ETA']);
  // 실제 '로이킴' 검색: 가수 이름이 곡마다 '로이킴'·'로이킴 Roy Kim'·'로이킴 ROY KIM'로 달라도 같은 가수 (예전엔 4곡만 떴음)
  const roy = (id, title, artist, length = '4:00') => ({ id, raw: '', channel: '로이킴 Roy Kim', title, artist, verified: true, atv: true, length });
  const r2 = pickMusicTop([
    roy('a1aaaaaaaaa', '사랑 TWO', '로이킴'),
    roy('b1bbbbbbbbb', '상상해봤니 Only if', '로이킴 Roy Kim'),
    roy('c1ccccccccc', '그때 헤어지면 돼, 봄봄봄', '로이킴(Roy Kim)의 킬링보이스를 라이브로!', '25:31'),
    roy('d1ddddddddd', '파도 The Wave', '로이킴 ROY KIM'),
    { ...roy('e1eeeeeeeee', '푸르른 마음 (Prod. 로이킴)', '박종민 및 로이킴'), channel: 'Release - Topic', verified: false },
  ], '로이킴');
  assert.deepEqual(r2.map((x) => x.title), ['사랑 TWO', '상상해봤니 Only if', '파도 The Wave']);
  // 곡 이름에 검색어가 있으면 가수 모드가 아님 (밤편지)
  assert.deepEqual(pickMusicTop([
    c('6744glqD6lk', '밤편지', '아이유(IU)'), c('xxxxxxxxxxx', '라일락', '아이유(IU)'), c('yyyyyyyyyyy', '밤 편지', '자장가', false),
  ], '밤편지').map((x) => x.id), ['6744glqD6lk', 'yyyyyyyyyyy']);
});

test('유튜브 뮤직 앨범 화면 → 수록곡에 가수·길이까지 (가수는 앨범 머리, 수록곡에 따로 있으면 그것)', () => {
  const col = (t) => ({ musicResponsiveListItemFlexColumnRenderer: { text: t ? { runs: [{ text: t }] } : undefined } });
  const track = (id, title, who, len) => ({ musicResponsiveListItemRenderer: {
    playlistItemData: { videoId: id }, flexColumns: [col(title), col(who)],
    fixedColumns: [{ musicResponsiveListItemFixedColumnRenderer: { text: { runs: [{ text: len }] } } }],
  } });
  const json = { header: { musicResponsiveHeaderRenderer: { straplineTextOne: { runs: [{ text: '최유리 (Choi Yu Ree)' }] } } },
    list: [track('aaaaaaaaaaa', '숲', '', '4:21'), track('bbbbbbbbbbb', '함께 부른 곡', '최유리, 하현상', '3:30')] };
  assert.deepEqual(musicAlbumTracks(json), [
    { id: 'aaaaaaaaaaa', raw: '숲', channel: '', length: '4:21', album: true, by: '최유리 (Choi Yu Ree)' },
    { id: 'bbbbbbbbbbb', raw: '함께 부른 곡', channel: '', length: '3:30', album: true, by: '최유리, 하현상' },
  ]);
});

test('next(재생 목록 화면) 응답 → 곡 이름·가수·음원 여부 (player가 막힐 때)', () => {
  const json = { contents: { panel: [{ playlistPanelVideoRenderer: {
    videoId: '6744glqD6lk', title: { runs: [{ text: '밤편지' }] },
    longBylineText: { runs: [{ text: '아이유(IU)' }, { text: ' • ' }, { text: 'Palette' }, { text: ' • ' }, { text: '2017년' }] },
    navigationEndpoint: { watchEndpoint: { watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: 'MUSIC_VIDEO_TYPE_ATV' } } } },
  } }] } };
  const info = nextVideoInfo(json, '6744glqD6lk');
  assert.deepEqual(info, { title: '밤편지', author: '아이유(IU)', musicVideoType: 'MUSIC_VIDEO_TYPE_ATV' });
  assert.deepEqual(metaFromMusic(info), { title: '밤편지', artist: '아이유', atv: true });
  assert.equal(nextVideoInfo(json, 'zzzzzzzzzzz'), null);
  assert.equal(metaFromMusic(nextVideoInfo({}, 'x')), null);
});

test('유튜브 뮤직에 못 물어볼 때 짐작: 앨범 수록곡·Provided to YouTube만 음원으로', () => {
  assert.deepEqual(guessMusicMeta({ album: true, raw: '숲', by: '최유리 (Choi Yu Ree)' }), { title: '숲', artist: '최유리', atv: true });
  assert.deepEqual(guessMusicMeta({ music: true, raw: 'Through the Night (밤편지)', channel: '아이유 - Topic' }), { title: '밤편지', artist: '아이유', atv: true });
  assert.equal(guessMusicMeta({ raw: '[MV] IU(아이유) _ Through the Night(밤편지)', channel: '1theK (원더케이)' }), null);
});

test('오늘의 선곡: 게시 누른 시각·넣은 시각 중 늦은 쪽이 제일 최근인 곡', () => {
  const a = { id: 'a', created_at: '2026-12-01T00:00:00Z' };
  const b = { id: 'b', created_at: '2026-12-05T00:00:00Z' };
  assert.equal(postedSong([b, a]).id, 'b');
  assert.equal(postedSong([b, { ...a, posted_at: '2026-12-10T00:00:00Z' }]).id, 'a');
  assert.equal(postedSong([{ ...b, created_at: '2026-12-11T00:00:00Z' }, { ...a, posted_at: '2026-12-10T00:00:00Z' }]).id, 'b');
  assert.equal(postedSong([]), null);
});

test('플리 순서: 게시 중인 곡 맨 위, 나머지는 그대로', () => {
  const a = { id: 'a', created_at: '2026-12-05T00:00:00Z' };
  const b = { id: 'b', created_at: '2026-12-03T00:00:00Z', posted_at: '2026-12-10T00:00:00Z' };
  const c = { id: 'c', created_at: '2026-12-01T00:00:00Z' };
  assert.deepEqual(playlistOrder([a, b, c]).map((s) => s.id), ['b', 'a', 'c']);
  assert.deepEqual(playlistOrder([a, c]).map((s) => s.id), ['a', 'c']);
  assert.deepEqual(playlistOrder([]), []);
});

test('오늘 넣은 곡인지 (기기 날짜 기준)', () => {
  const at = new Date(2026, 11, 11, 23, 30).toISOString(); // 이 기기 시각 2026-12-11 23:30
  assert.equal(addedOn({ created_at: at }, '2026-12-11'), true);
  assert.equal(addedOn({ created_at: at }, '2026-12-12'), false);
  assert.equal(addedOn({}, '2026-12-11'), false);
});
