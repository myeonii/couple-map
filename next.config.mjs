/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false, // 개발 모드 왼쪽 아래 'N' 배지 숨김 (배포본엔 원래 없음)
  async headers() {
    return [{
      source: '/(.*)',
      headers: [
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
      ],
    }];
  },
};
export default nextConfig;
