'use client';
import { useEffect, useRef } from 'react';

// 하단 ＋ 버튼 신호: 숫자가 올라갈 때만 fn 실행 (화면이 새로 열릴 때 예전 신호로 잘못 열리지 않게)
export default function useAddSignal(signal, fn) {
  const last = useRef(signal);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    if (signal === last.current) return;
    last.current = signal;
    fnRef.current();
  }, [signal]);
}
