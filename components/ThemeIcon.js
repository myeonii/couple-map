// 테마 선 아이콘 (24×24, 이모지 대신). 지도 핀은 HTML 문자열이 필요해서 themeIconSvg도 따로 둠
import { THEMES } from '@/lib/places';

const PATHS = {
  food: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  cafe: '<path d="M10 2v2"/><path d="M14 2v2"/><path d="M6 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/>',
  stay: '<path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/>',
  fun: '<circle cx="12" cy="10" r="7"/><path d="M12 3v14M5 10h14M7 5l10 10M17 5 7 15"/><path d="M8 22l4-12 4 12"/>',
  etc: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7Z"/>',
};

// 곰 인형 얼굴 (지도 '뽑기방' 버튼·핀): 테마는 아니지만 같은 선 아이콘 모양으로 (뽑기 기계 모양은 안 예쁘다고 해서 바꿈)
export const CLAW_PATH = '<path d="M7.6 8.2A3 3 0 1 1 9.9 5.4"/><path d="M16.4 8.2a3 3 0 1 0-2.3-2.8"/><circle cx="12" cy="13" r="8"/><path d="M9.5 11.5h.01M14.5 11.5h.01"/><ellipse cx="12" cy="16" rx="2.6" ry="2"/><path d="M12 15.2v.6"/>';
export function clawIconSvg({ size = 16, color = '#ff5c8a', width = 2 } = {}) {
  return `<svg class="ti" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CLAW_PATH}</svg>`;
}
export function ClawIcon({ size = 16, color = '#ff5c8a', width = 2 }) {
  return <span style={{ display: 'inline-grid', lineHeight: 0 }} dangerouslySetInnerHTML={{ __html: clawIconSvg({ size, color, width }) }} />;
}

// color를 안 주면 그 테마 색
export function themeIconSvg(theme, { size = 20, color, width = 2 } = {}) {
  const k = PATHS[theme] ? theme : 'etc';
  const c = color || (THEMES[k] || THEMES.etc).color;
  return `<svg class="ti" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[k]}</svg>`;
}

export default function ThemeIcon({ theme, size = 16, color, width = 2, className = '' }) {
  const k = PATHS[theme] ? theme : 'etc';
  const c = color || (THEMES[k] || THEMES.etc).color;
  return (
    <svg className={`ti ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={c}
      strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: PATHS[k] }} />
  );
}
