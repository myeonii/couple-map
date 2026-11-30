'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';

export function Login() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function send() {
    setBusy(true); setErr('');
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined },
    });
    setBusy(false);
    if (error) setErr(error.message); else setSent(true);
  }

  async function verify() {
    setBusy(true); setErr('');
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setErr('코드가 맞지 않거나 만료됐어요');
  }

  return (
    <div className="page">
      <div className="hero">
        <img className="logo" src="/icon-192.png" alt="" />
        <h1>우리 갈 곳</h1>
        <p>둘이 가고 싶은 곳을 한 지도에</p>
      </div>
      {!sent ? (
        <>
          <div className="field">
            <label>이메일</label>
            <input className="input" type="email" inputMode="email" autoComplete="email"
              placeholder="me@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {err && <div className="error">{err}</div>}
          <button className="btn primary block" disabled={!email || busy} onClick={send}>
            {busy ? <span className="spinner" /> : '로그인 코드 받기'}
          </button>
        </>
      ) : (
        <>
          <div className="field">
            <label>메일로 받은 6자리 코드</label>
            <input className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={8}
              placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            <p className="hint">메일 속 링크를 눌러도 로그인돼요. 홈 화면에 설치한 앱에서는 코드 입력이 편해요.</p>
          </div>
          {err && <div className="error">{err}</div>}
          <button className="btn primary block" disabled={code.length < 6 || busy} onClick={verify}>
            {busy ? <span className="spinner" /> : '로그인'}
          </button>
          <button className="btn block" style={{ marginTop: 8 }} onClick={() => { setSent(false); setCode(''); }}>
            이메일 다시 입력
          </button>
        </>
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
