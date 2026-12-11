'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { youtubeId, musicUrl, songThumb, koreanArtist, postedSong, playlistOrder, addedOn } from '@/lib/songs';
import { todayYmd } from '@/lib/dday';
import Sheet from './Sheet';
import SwipeRow from './SwipeRow';
import Marquee from './Marquee';

const NEED_SQL = "schema.sql 맨 아래 '우리의 선곡' 블록을 실행해 주세요";
const noTable = (e) => e && (e.code === '42P01' || e.code === 'PGRST205' || /songs/.test(e.message || ''));

function NoteIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
    </svg>
  );
}

// 둘이 쌓은 곡 목록 (최근 넣은 순) + 실시간. where: 구독 채널 이름이 겹치지 않게
function useSongs(coupleId, where) {
  const [songs, setSongs] = useState(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('songs').select('*').order('created_at', { ascending: false });
    setSongs(error ? [] : data);
  }, []);
  useEffect(() => {
    load();
    const ch = supabase
      .channel(`songs-${where}-${coupleId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'songs', filter: `couple_id=eq.${coupleId}` }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [coupleId, where, load]);
  return [songs, load];
}

// 지도 탭 테마 칩 위 한 줄 '오늘의 선곡': 플리에서 게시한 곡(없으면 맨 마지막에 넣은 곡) 하나만 (postedSong). 누르면 바로 유튜브 뮤직 앱으로 (앱 안 재생은 화면을 끄면 멈춰서 안 씀)
// 목록 보기·넣기·빼기는 추억 탭 [플리]에서. 아직 곡이 없을 때만 눌러서 넣는 창을 엶
export default function SongBar({ coupleId, members = [], toast }) {
  const [songs, load] = useSongs(coupleId, 'bar');
  const [open, setOpen] = useState(false);
  const last = postedSong(songs || []);
  if (!songs) return <div className="song-bar song-bar-wait" aria-hidden="true" />; // 불러오는 동안 자리만 (칩 줄이 안 튀게)
  if (last) {
    return (
      <a className="song-bar" href={musicUrl(last.video_id)} target="_blank" rel="noopener noreferrer"
        aria-label={`오늘의 선곡 ${last.title} 유튜브 뮤직에서 듣기`}>
        <span className="song-bar-label"><NoteIcon size={13} /></span>
        {/* 곡 이름만 넘치면 흐르고, 가수는 말줄임 */}
        <span className="song-bar-now">
          <Marquee className="song-bar-title">{last.title}</Marquee>
          {last.artist && <span className="song-bar-artist">· {koreanArtist(last.artist)}</span>}
        </span>
        <span className="song-bar-play" aria-hidden="true">▶</span>
      </a>
    );
  }
  return (
    <>
      <button className="song-bar" onClick={() => setOpen(true)}>
        <span className="song-bar-label"><NoteIcon size={13} /></span>
        <span className="song-bar-now"><span className="song-bar-artist">오늘의 선곡을 넣어 봐요</span></span>
        <span className="song-bar-play" aria-hidden="true">＋</span>
      </button>
      {open && <SongSheet title="우리의 플레이리스트" songs={songs} members={members} coupleId={coupleId} toast={toast}
        onChanged={load} onClose={() => setOpen(false)} />}
    </>
  );
}

// 추억 탭 위쪽 '플리' 칩 (헤더가 좁아 짧게): 누르면 '우리의 플레이리스트' 창에 목록 전부 + 찾아 넣기·밀어서 빼기
export function PlaylistButton({ coupleId, members = [], toast }) {
  const [songs, load] = useSongs(coupleId, 'mem');
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="mem-song-btn" onClick={() => setOpen(true)}>
        <NoteIcon size={14} /> 플리{songs?.length > 0 && <span className="n">{songs.length}</span>}
      </button>
      {open && <SongSheet title="우리의 플레이리스트" songs={songs || []} members={members} coupleId={coupleId} toast={toast}
        onChanged={load} onClose={() => setOpen(false)} />}
    </>
  );
}

function SongSheet({ title = '우리의 선곡', songs, members, coupleId, toast, onChanged, onClose }) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [swiped, setSwiped] = useState(null);
  const [results, setResults] = useState(null); // 검색 결과 (null: 검색 안 함 → 우리 목록)
  const [addingId, setAddingId] = useState(null);
  const [postingId, setPostingId] = useState(null);
  const nick = (uid) => members.find((m) => m.user_id === uid)?.nickname || '';
  const linkId = youtubeId(draft); // 링크를 붙였으면 바로 추가, 글이면 검색
  const have = new Set(songs.map((s) => s.video_id));
  const today = todayYmd();

  const api = async (body) => {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/song', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify(body),
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || '잠시 뒤 다시 해 주세요');
    return d;
  };

  // 영상 번호로 곡 이름·가수를 받아 저장 (링크 붙여넣기). 검색 결과 ＋는 보이는 이름 그대로(known) — 다시 물으면 배포 서버에선 막힐 수 있어서
  const addById = async (id, known) => {
    if (have.has(id)) { toast('이미 넣은 곡이에요'); return false; }
    const meta = known?.title ? known : await api({ id });
    const { error } = await supabase.from('songs').insert({
      couple_id: coupleId, video_id: id,
      title: (meta.title || '제목 없는 곡').slice(0, 200), artist: meta.artist ? meta.artist.slice(0, 200) : null,
    });
    if (error) throw new Error(noTable(error) ? NEED_SQL : error.code === '23505' ? '이미 넣은 곡이에요' : error.message);
    onChanged();
    toast(`'${meta.title}' 넣었어요 🎵`);
    return true;
  };

  const go = async () => {
    const q = draft.trim();
    if (!q || busy) return;
    setBusy(true);
    try {
      if (linkId) {
        if (await addById(linkId)) { setDraft(''); setResults(null); }
      } else if (/^https?:\/\//i.test(q)) {
        toast('유튜브 뮤직 곡 링크가 아니에요');
      } else {
        setResults((await api({ q })).results || []);
      }
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };

  const addResult = async (r) => {
    setAddingId(r.id);
    try { await addById(r.id, { title: r.title, artist: r.artist }); } catch (e) { toast(e.message); } finally { setAddingId(null); }
  };

  // 이 곡을 지도 위 '오늘의 선곡'으로 (둘 다에게 보임)
  const posted = postedSong(songs);
  const post = async (s) => {
    setPostingId(s.id);
    const { error } = await supabase.from('songs').update({ posted_at: new Date().toISOString() }).eq('id', s.id);
    setPostingId(null);
    if (error) { toast(/posted_at/.test(error.message || '') ? "schema.sql 맨 아래 '선곡 게시' 블록을 실행해 주세요" : error.message); return; }
    onChanged();
    toast(`'${s.title}' 오늘의 선곡으로 올렸어요 🎵`);
  };

  const remove = async (s) => {
    setSwiped(null);
    const { error } = await supabase.from('songs').delete().eq('id', s.id);
    if (error) { toast(error.message); return; }
    onChanged();
    toast('뺐어요');
  };

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="wish-compose">
        <input className="input" value={draft} enterKeyHint={linkId ? 'done' : 'search'}
          onChange={(e) => { setDraft(e.target.value); if (!e.target.value.trim()) setResults(null); }}
          placeholder="곡 이름·가수로 찾기, 링크 붙여넣기"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); go(); } }} />
        <button className="btn primary wish-compose-btn" disabled={busy || !draft.trim()} onClick={go}>
          {busy ? <span className="spinner" /> : linkId ? '추가' : '검색'}
        </button>
      </div>
      {results ? (
        // 검색 결과: 누르면 우리 목록에 넣기 (이미 넣은 곡은 ✓)
        <div className="song-list">
          <div className="song-results-head">
            <span>검색 결과</span>
            <button className="song-results-x" onClick={() => { setResults(null); setDraft(''); }}>✕ 닫기</button>
          </div>
          {results.length === 0 && <p className="song-none">찾는 곡이 없어요. 유튜브 뮤직에서 링크를 복사해 붙여 넣어 주세요</p>}
          {results.map((r) => (
            <button key={r.id} className="song-row song-result" disabled={have.has(r.id) || !!addingId} onClick={() => addResult(r)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="song-thumb" src={songThumb(r.id)} alt="" loading="lazy" />
              <span className="song-text">
                <span className="song-title">{r.title}</span>
                <span className="song-sub">{[r.artist, r.length].filter(Boolean).join(' · ')}</span>
              </span>
              <span className={`song-play ${have.has(r.id) ? 'done' : ''}`} aria-label={have.has(r.id) ? '넣은 곡' : '넣기'}>
                {addingId === r.id ? <span className="spinner dark" /> : have.has(r.id) ? '✓' : '＋'}
              </span>
            </button>
          ))}
        </div>
      ) : (<>
      <p className="song-hint">못 찾으면 유튜브 뮤직에서 곡 ⋮ → 공유 → 링크 복사 후 붙여넣기</p>
      {songs.length === 0 ? (
        <p className="song-none">아직 넣은 곡이 없어요</p>
      ) : (
        <div className="song-list">
          {/* 게시 중인 곡 맨 위, 오늘 넣은 곡은 '오늘' 표시 */}
          {playlistOrder(songs).map((s) => (
            <SwipeRow key={s.id} open={swiped === s.id} onOpen={() => setSwiped(s.id)} onClose={() => setSwiped(null)}
              onDelete={() => remove(s)}>
              <div className={`song-row ${posted?.id === s.id ? 'is-posted' : ''}`}>
                <a className="song-row-main" href={musicUrl(s.video_id)} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="song-thumb" src={songThumb(s.video_id)} alt="" loading="lazy" />
                  <span className="song-text">
                    <span className="song-title">{s.title}</span>
                    <span className="song-sub">{addedOn(s, today) && <span className="song-today">오늘</span>}{[s.artist && koreanArtist(s.artist), nick(s.created_by) && `${nick(s.created_by)}의 선곡`].filter(Boolean).join(' · ')}</span>
                  </span>
                </a>
                {/* 지도 위 '오늘의 선곡'에 띄울 곡 고르기 */}
                <button className={`song-post ${posted?.id === s.id ? 'on' : ''}`} disabled={posted?.id === s.id || !!postingId}
                  onClick={() => post(s)}>
                  {postingId === s.id ? <span className="spinner dark" /> : posted?.id === s.id ? '게시 중' : '게시'}
                </button>
                <a className="song-play" href={musicUrl(s.video_id)} target="_blank" rel="noopener noreferrer" aria-label="유튜브 뮤직에서 듣기">▶</a>
              </div>
            </SwipeRow>
          ))}
        </div>
      )}
      </>)}
    </Sheet>
  );
}
