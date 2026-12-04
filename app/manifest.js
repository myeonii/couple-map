export default function manifest() {
  return {
    name: '우리의 서랍장',
    short_name: '우리의 서랍장',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
    ],
    // 안드로이드: 네이버/카카오 지도 앱 '공유' 메뉴에 이 앱이 뜸
    share_target: {
      action: '/',
      method: 'GET',
      params: { title: 'title', text: 'text', url: 'url' },
    },
  };
}
