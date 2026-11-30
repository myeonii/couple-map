'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';

const AUTH_ERRORS = [
  [/invalid login credentials/i, '이메일이나 비밀번호가 맞지 않아요'],
  [/already registered|already been registered/i, '이미 가입된 이메일이에요. 로그인 탭에서 들어와 주세요'],
  [/password should be at least/i, '비밀번호는 6자 이상이어야 해요'],
  [/email not confirmed/i, 'Supabase에서 Confirm email 설정을 꺼 주세요 (README 참고)'],
  [/unable to validate email|invalid email/i, '이메일 형식이 올바르지 않아요'],
  [/rate limit|too many/i, '시도가 너무 많아요. 잠시 후 다시 해 주세요'],
];
const korean = (msg) => (AUTH_ERRORS.find(([re]) => re.test(msg)) || [, msg])[1];

export function Login() {
  const [mode, setMode] = useState('login'); // login | signup
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');

  const signup = mode === 'signup';
  const ready = email.trim() && pw.length >= 6 && (!signup || pw === pw2);

  async function submit() {
    if (!ready) return;
    setBusy(true); setErr(''); setInfo('');
    const creds = { email: email.trim(), password: pw };
    const { data, error } = signup
      ? await supabase.auth.signUp(creds)
      : await supabase.auth.signInWithPassword(creds);
    setBusy(false);
    if (error) { setErr(korean(error.message)); return; }
    // 이메일 인증이 켜져 있으면 세션 없이 돌아옴
    if (signup && !data.session) setInfo('가입은 됐지만 이메일 인증이 켜져 있어요. Supabase에서 Confirm email을 끄고 로그인해 주세요');
  }

  async function sendLink() {
    if (!email.trim()) { setErr('이메일을 먼저 입력해 주세요'); return; }
    setBusy(true); setErr(''); setInfo('');
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) setErr(korean(error.message));
    else setInfo('메일로 로그인 링크를 보냈어요. 로그인한 뒤 설정에서 비밀번호를 정해 주세요');
  }

  return (
    <div className="page">
      <div className="hero">
        <img className="logo" src="/icon-192.png" alt="" />
        <h1>우리 갈 곳</h1>
        <p>둘이 가고 싶은 곳을 한 지도에</p>
      </div>
      <div className="seg">
        <button className={!signup ? 'on' : ''} onClick={() => { setMode('login'); setErr(''); setInfo(''); }}>로그인</button>
        <button className={signup ? 'on' : ''} onClick={() => { setMode('signup'); setErr(''); setInfo(''); }}>회원가입</button>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="field">
          <label>이메일</label>
          <input className="input" type="email" inputMode="email" autoComplete="email"
            placeholder="me@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label>비밀번호 {signup && <span style={{ fontWeight: 400 }}>· 6자 이상</span>}</label>
          <input className="input" type="password" autoComplete={signup ? 'new-password' : 'current-password'}
            value={pw} onChange={(e) => setPw(e.target.value)} />
        </div>
        {signup && (
          <div className="field">
            <label>비밀번호 확인</label>
            <input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            {pw2 && pw !== pw2 && <p className="hint" style={{ color: '#e5484d' }}>비밀번호가 서로 달라요</p>}
          </div>
        )}
        {err && <div className="error">{err}</div>}
        {info && <div className="box" style={{ fontSize: 14 }}>{info}</div>}
        <button type="submit" className="btn primary block" disabled={!ready || busy}>
          {busy ? <span className="spinner" /> : signup ? '가입하고 시작하기' : '로그인'}
        </button>
      </form>
      {!signup && (
        <p className="hint" style={{ textAlign: 'center', marginTop: 16 }}>
          예전에 메일 링크로 가입해서 비밀번호가 없다면{' '}
          <button style={{ textDecoration: 'underline', color: 'var(--text)', fontSize: 13 }} disabled={busy} onClick={sendLink}>
            메일 링크로 로그인
          </button>
        </p>
      )}
    </div>
  );
}

export function CoupleSetup({ onDone }) {
  const [mode, setMode] = useState('create');
  const [nickname, setNickname] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function submit() {
    setBusy(true); setErr('');
    const { error } = mode === 'create'
      ? await supabase.rpc('create_couple', { p_name: name || '우리', p_nickname: nickname || null })
      : await supabase.rpc('join_couple', { p_code: code, p_nickname: nickname || null });
    setBusy(false);
    if (error) setErr(error.message); else onDone();
  }

  return (
    <div className="page">
      <div className="hero">
        <div style={{ fontSize: 48 }}>💑</div>
        <h1>커플 공간 연결</h1>
        <p>한 명이 만들고, 다른 한 명은 코드로 들어와요</p>
      </div>
      <div className="seg">
        <button className={mode === 'create' ? 'on' : ''} onClick={() => setMode('create')}>새로 만들기</button>
        <button className={mode === 'join' ? 'on' : ''} onClick={() => setMode('join')}>초대코드 입력</button>
      </div>
      <div className="field">
        <label>내 닉네임</label>
        <input className="input" placeholder="예: 며니" value={nickname} onChange={(e) => setNickname(e.target.value)} />
      </div>
      {mode === 'create' ? (
        <div className="field">
          <label>공간 이름</label>
          <input className="input" placeholder="예: 우리 데이트 지도" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      ) : (
        <div className="field">
          <label>초대코드</label>
          <input className="input" placeholder="ABC123" autoCapitalize="characters" value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())} />
        </div>
      )}
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" disabled={busy || (mode === 'join' && code.length < 6)} onClick={submit}>
        {busy ? <span className="spinner" /> : mode === 'create' ? '만들기' : '들어가기'}
      </button>
      <button className="btn block" style={{ marginTop: 8 }} onClick={() => supabase.auth.signOut()}>로그아웃</button>
    </div>
  );
}
