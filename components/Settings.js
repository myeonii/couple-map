'use client';
import { supabase } from '@/lib/supabase';

export default function Settings({ couple, members, me, toast, onEditCouple }) {
  const partner = members.find((m) => m.user_id !== me.id);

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

        <button className="menu-item" onClick={() => supabase.auth.signOut()}>
          <span>로그아웃</span><span className="hint" style={{ margin: 0 }}>{me.email}</span>
        </button>
      </div>
    </div>
  );
}
