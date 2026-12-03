'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { todayYmd } from '@/lib/dday';
import { FillSheet } from './CalendarView';

export default function Settings({ couple, members, me, toast, onEditCouple, onLeft }) {
  const partner = members.find((m) => m.user_id !== me.id);
  const [pwOpen, setPwOpen] = useState(false);
  const [filling, setFilling] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);

  async function leave() {
    const alone = !partner;
    const msg = alone
      ? `혼자 남은 공간이라 나가면 '${couple.name}'의 장소와 위시가 모두 지워져요. 되돌릴 수 없어요. 그래도 나갈까요?`
      : `'${couple.name}'에서 나갈까요? 장소와 위시는 상대방에게 그대로 남아요.`;
    if (!confirm(msg)) return;
    if (alone && !confirm('정말 모두 지울까요? 마지막 확인이에요.')) return;
    setBusy(true);
    const { error } = await supabase.rpc('leave_couple', { p_delete_space: alone });
    setBusy(false);
    if (error) {
      toast(/could not find|does not exist/i.test(error.message)
        ? 'DB에 leave_couple 함수가 아직 없어요. schema.sql 맨 아래 블록을 실행해 주세요'
        : error.message === 'LAST_MEMBER' ? '혼자 남은 공간이에요. 다시 시도해 주세요' : error.message);
      return;
    }
    toast('공간에서 나왔어요');
    onLeft();
  }

  async function savePassword() {
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) { toast(/at least/i.test(error.message) ? '비밀번호는 6자 이상이어야 해요' : error.message); return; }
    setPw(''); setPw2(''); setPwOpen(false);
    toast('비밀번호를 저장했어요. 이제 이 비밀번호로 로그인하면 돼요');
  }

  async function copy() {
    try { await navigator.clipboard.writeText(couple.invite_code); toast('초대코드를 복사했어요'); }
    catch { toast(couple.invite_code); }
  }
  async function share() {
    const text = `'우리 갈 곳' 초대코드: ${couple.invite_code}\n${window.location.origin}`;
    if (navigator.share) { try { await navigator.share({ text }); } catch {} } else copy();
  }

  return (
    <div className="screen">
      <div className="topbar"><h1>설정</h1></div>
      <div style={{ padding: '0 16px' }}>
        <div className="box">
          <div style={{ fontWeight: 700, fontSize: 17 }}>{couple.name}</div>
          <div className="hint" style={{ margin: '4px 0 0' }}>
            {members.map((m) => m.nickname || '이름 없음').join(' 💕 ')}
          </div>
          <button className="btn sm" style={{ marginTop: 10 }} onClick={onEditCouple}>✏️ 타이틀 · 시작한 날 수정</button>
        </div>

        <div className="box">
          <div style={{ fontWeight: 600 }}>🗓️ 근무 채우기</div>
          <div className="hint">캘린더에 근무를 몇 달치 한 번에 넣어요 (3일 교대 · 평일 근무). 지난 달부터도 채울 수 있어요. 바뀐 날은 캘린더에서 날짜를 눌러 고쳐요</div>
          <button className="btn sm" style={{ marginTop: 10 }} onClick={() => setFilling(true)}>근무 채우기</button>
        </div>
        {filling && (
          <FillSheet coupleId={couple.id} userId={me.id} members={members} toast={toast}
            from={`${todayYmd().slice(0, 7)}-01`}
            onClose={() => setFilling(false)} onDone={(m) => { setFilling(false); toast(m); }} />
        )}

        {!partner && (
          <div className="box">
            <div style={{ fontWeight: 600 }}>상대방 초대하기</div>
            <div className="hint">상대방이 로그인한 뒤 '초대코드 입력'에 넣으면 돼요</div>
            <div className="code">{couple.invite_code}</div>
            <div className="row">
              <button className="btn sm" style={{ flex: 1 }} onClick={copy}>복사</button>
              <button className="btn sm dark" style={{ flex: 1 }} onClick={share}>공유하기</button>
            </div>
          </div>
        )}

        <div className="box">
          <button style={{ fontWeight: 600, width: '100%', textAlign: 'left' }} onClick={() => setPwOpen(!pwOpen)}>
            🔑 비밀번호 설정 · 변경 <span className="hint" style={{ float: 'right', margin: 0 }}>{pwOpen ? '접기' : '열기'}</span>
          </button>
          {pwOpen && (
            <form style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); savePassword(); }}>
              <input className="input" type="password" autoComplete="new-password" placeholder="새 비밀번호 (6자 이상)"
                value={pw} onChange={(e) => setPw(e.target.value)} />
              <input className="input" style={{ marginTop: 8 }} type="password" autoComplete="new-password" placeholder="한 번 더"
                value={pw2} onChange={(e) => setPw2(e.target.value)} />
              {pw2 && pw !== pw2 && <p className="hint" style={{ color: '#e5484d' }}>비밀번호가 서로 달라요</p>}
              <button type="submit" className="btn sm dark block" style={{ marginTop: 8 }}
                disabled={busy || pw.length < 6 || pw !== pw2}>저장</button>
            </form>
          )}
        </div>

        <button className="menu-item" disabled={busy} onClick={leave}>
          <span style={{ color: '#e5484d' }}>이 공간에서 나가기</span>
          <span className="hint" style={{ margin: 0 }}>{partner ? '데이터는 상대방에게 남아요' : '혼자라 공간이 지워져요'}</span>
        </button>

        <button className="menu-item" onClick={() => supabase.auth.signOut()}>
          <span>로그아웃</span><span className="hint" style={{ margin: 0 }}>{me.email}</span>
        </button>
      </div>
    </div>
  );
}
