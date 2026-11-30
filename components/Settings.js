'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';

export default function Settings({ couple, members, me, toast, onEditCouple }) {
  const partner = members.find((m) => m.user_id !== me.id);
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);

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
          <button className="btn sm" style={{ marginTop: 10 }} onClick={onEditCouple}>✎ 타이틀 · 시작한 날 수정</button>
        </div>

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
          <div style={{ fontWeight: 600, marginBottom: 6 }}>📱 홈 화면에 추가하기</div>
          <div className="hint" style={{ margin: 0 }}>
            아이폰: Safari 공유 버튼 → &apos;홈 화면에 추가&apos;<br />
            안드로이드: 크롬 메뉴 → &apos;앱 설치&apos;. 설치하면 네이버/카카오 지도 앱의 공유 메뉴에 바로 떠요.
          </div>
        </div>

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

        <button className="menu-item" onClick={() => supabase.auth.signOut()}>
          <span>로그아웃</span><span className="hint" style={{ margin: 0 }}>{me.email}</span>
        </button>
      </div>
    </div>
  );
}
