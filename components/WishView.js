'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { THEMES } from '@/lib/places';
import Sheet from './Sheet';
import InstaLinks from './InstaLinks';
import AddSheet from './AddSheet';

function fmtDate(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
}

export function PlacePicker({ places, value, onChange, disabled, onAddNew }) {
  const [q, setQ] = useState('');
  const selected = value.map((id) => places.find((p) => p.id === id)).filter(Boolean);
  const query = q.trim().toLowerCase();
  const matches = query
    ? places.filter((p) => !value.includes(p.id) &&
        `${p.name} ${p.address || ''} ${p.region_sigungu || ''}`.toLowerCase().includes(query)).slice(0, 6)
    : [];
  const emoji = (p) => (THEMES[p.theme] || THEMES.etc).emoji;

  return (
    <div className="field">
      <label>연결된 장소 {selected.length > 0 && <span style={{ fontWeight: 400 }}>· {selected.length}곳</span>}</label>
      {selected.length > 0 && (
        <div className="wish-tags" style={{ margin: '0 0 8px' }}>
          {selected.map((p) => (
            <span key={p.id} className="place-chip">
              {emoji(p)} {p.name}
              <button className="chip-x" disabled={disabled} aria-label={`${p.name} 연결 해제`}
                onClick={() => onChange(value.filter((id) => id !== p.id))}>✕</button>
            </span>
          ))}
        </div>
      )}
      {onAddNew && <button className="btn sm block add-new-place" disabled={disabled} onClick={onAddNew}>＋ 새 장소 검색해서 바로 추가</button>}
      {places.length > 0 && (
        <>
          <input className="input" placeholder={selected.length ? '장소 더 추가하기' : '저장한 장소 이름으로 찾기'}
            value={q} onChange={(e) => setQ(e.target.value)} />
          {matches.map((p) => (
            <button key={p.id} className="cand" style={{ marginTop: 8 }} disabled={disabled}
              onClick={() => { onChange([...value, p.id]); setQ(''); }}>
              <div>
                <div className="name">{emoji(p)} {p.name}</div>
                <div className="meta">{p.address}</div>
              </div>
            </button>
          ))}
          {query && matches.length === 0 && <p className="hint">저장한 곳 중엔 없어요. 위 버튼으로 새로 추가해 보세요</p>}
        </>
      )}
    </div>
  );
}

function EditSheet({ wish, places, coupleId, userId, onPlaceAdded, onChanged, toast }) {
  const [text, setText] = useState(wish.content);
  const [placeIds, setPlaceIds] = useState(wish.place_ids || []);
  const [insta, setInsta] = useState(wish.insta_urls || []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(false);

  async function patch(fields) {
    setBusy(true); setErr('');
    const { error } = await supabase.from('wishes')
      .update({ ...fields, updated_at: new Date().toISOString() }).eq('id', wish.id);
    setBusy(false);
    if (error) setErr(error.message);
    return !error;
  }

  async function save() {
    if (await patch({ content: text.trim() })) onChanged('수정했어요');
  }
  async function changePlaces(ids) {
    const added = ids.length > placeIds.length;
    if (await patch({ place_ids: ids })) { setPlaceIds(ids); toast(added ? '장소를 연결했어요' : '연결을 해제했어요'); }
  }
  // 새 장소 저장(또는 이미 있던 곳) → 목록 새로고침 → 이 위시에 연결
  async function linkNew(name, id, existed) {
    setAdding(false);
    await onPlaceAdded();
    if (placeIds.includes(id)) { toast(`'${name}'은(는) 이미 연결돼 있어요`); return; }
    const ids = [...placeIds, id];
    if (await patch({ place_ids: ids })) {
      setPlaceIds(ids);
      toast(existed ? `이미 저장된 '${name}'을(를) 연결했어요` : `'${name}' 저장하고 연결했어요 💕`);
    }
  }
  async function changeInsta(urls) {
    if (await patch({ insta_urls: urls })) { setInsta(urls); toast('인스타 링크를 저장했어요'); }
  }
  async function remove() {
    if (!confirm('이 위시를 지울까요?')) return;
    setBusy(true);
    const { error } = await supabase.from('wishes').delete().eq('id', wish.id);
    setBusy(false);
    if (error) setErr(error.message); else onChanged('지웠어요');
  }

  return (
    <Sheet title="위시 수정" onClose={() => onChanged(null)}>
      <textarea className="textarea wish-input" value={text} onChange={(e) => setText(e.target.value)} />
      {text.trim() !== wish.content && (
        <button className="btn primary block" style={{ marginTop: 8 }} disabled={busy || !text.trim()} onClick={save}>
          {busy ? <span className="spinner" /> : '글 저장'}
        </button>
      )}
      <div style={{ height: 14 }} />
      <PlacePicker places={places} value={placeIds} onChange={changePlaces} disabled={busy} onAddNew={() => setAdding(true)} />
      <InstaLinks urls={insta} onSave={changeInsta} busy={busy} />
      {err && <div className="error">{err}</div>}
      <button className="btn block danger" disabled={busy} onClick={remove}>삭제</button>
      {adding && (
        <AddSheet coupleId={coupleId} userId={userId} onClose={() => setAdding(false)}
          onSaved={(name, id) => linkNew(name, id, false)}
          onExisting={(name, id) => linkNew(name, id, true)} />
      )}
    </Sheet>
  );
}

export default function WishView({ coupleId, userId, members, places, onOpenPlace, onPlaceAdded, toast, switcher }) {
  const [wishes, setWishes] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState('todo');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('wishes').select('*').order('created_at', { ascending: false });
    if (error) toast('위시를 불러오지 못했어요. wishes 테이블을 만들었는지 확인해 주세요');
    setWishes(data || []);
    setLoaded(true);
  }, [toast]);

  useEffect(() => {
    load();
    const ch = supabase
      .channel(`wishes-${coupleId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wishes', filter: `couple_id=eq.${coupleId}` }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [coupleId, load]);

  async function add() {
    const content = draft.trim();
    if (!content) return;
    setBusy(true);
    const { error } = await supabase.from('wishes').insert({ couple_id: coupleId, content });
    setBusy(false);
    if (error) { toast(error.message); return; }
    setDraft('');
    setView('todo');
    load();
  }

  async function toggle(w) {
    setWishes((ws) => ws.map((x) => (x.id === w.id ? { ...x, done: !x.done } : x)));
    const { error } = await supabase.from('wishes').update({ done: !w.done }).eq('id', w.id);
    if (error) { toast(error.message); load(); }
    else toast(w.done ? '다시 하고 싶은 것으로 옮겼어요' : '해봤어요 🎉');
  }

  const nick = (uid) => members.find((m) => m.user_id === uid)?.nickname || '';
  const placeOf = (id) => places.find((p) => p.id === id);
  const todo = wishes.filter((w) => !w.done);
  const done = wishes.filter((w) => w.done);
  const shown = view === 'todo' ? todo : done;
  const editing = wishes.find((w) => w.id === editingId);

  return (
    <div className="screen">
      <div className="topbar">
        {switcher || <h1>위시리스트</h1>}
        <div className="seg">
          <button className={view === 'todo' ? 'on' : ''} onClick={() => setView('todo')}>하고 싶은 것 {todo.length}</button>
          <button className={view === 'done' ? 'on' : ''} onClick={() => setView('done')}>해본 것 {done.length}</button>
        </div>
      </div>

      <div className="list">
        <div className="wish-compose">
          <textarea className="textarea wish-input" value={draft} onChange={(e) => setDraft(e.target.value)}
            placeholder={'하고 싶은 걸 자유롭게 적어요\n예: 가을에 단풍 보면서 기차 타고 강릉 가기, 바다 앞 카페에서 책 읽기'} />
          <button className="btn primary block" style={{ marginTop: 8 }} disabled={busy || !draft.trim()} onClick={add}>
            {busy ? <span className="spinner" /> : '위시 추가'}
          </button>
          <p className="hint">추가한 뒤 위시를 누르면 장소와 인스타 링크를 붙일 수 있어요</p>
        </div>

        {loaded && shown.length === 0 && (
          <div className="empty">
            <div className="big">{view === 'todo' ? '🌱' : '🏁'}</div>
            {view === 'todo' ? '아직 적은 위시가 없어요' : '아직 해본 위시가 없어요'}
          </div>
        )}

        {shown.map((w) => {
          const linked = (w.place_ids || []).map(placeOf).filter(Boolean);
          const instaN = (w.insta_urls || []).length;
          return (
            <div key={w.id} className={`wish ${w.done ? 'done' : ''}`}>
              <button className="check" onClick={() => toggle(w)} aria-label={w.done ? '하고 싶은 것으로 되돌리기' : '해봤어요'}>
                {w.done ? '✓' : ''}
              </button>
              <div className="body">
                <button className="text" onClick={() => setEditingId(w.id)}>{w.content}</button>
                {(linked.length > 0 || instaN > 0) && (
                  <div className="wish-tags">
                    {linked.map((place) => (
                      <button key={place.id} className="place-chip" onClick={() => onOpenPlace(place)}>
                        {(THEMES[place.theme] || THEMES.etc).emoji} {place.name}
                      </button>
                    ))}
                    {instaN > 0 && <button className="place-chip" onClick={() => setEditingId(w.id)}>📷 {instaN}</button>}
                  </div>
                )}
                <div className="meta">{[nick(w.created_by), fmtDate(w.created_at)].filter(Boolean).join(' · ')}</div>
              </div>
            </div>
          );
        })}
      </div>

      {editing && (
        <EditSheet key={editing.id} wish={editing} places={places} toast={toast}
          coupleId={coupleId} userId={userId} onPlaceAdded={onPlaceAdded}
          onChanged={(m) => { setEditingId(null); load(); if (m) toast(m); }} />
      )}
    </div>
  );
}
