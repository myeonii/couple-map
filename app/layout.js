import './globals.css';
import { Black_Han_Sans } from 'next/font/google';

// 홈 타이틀 굵은 고딕 (한글은 구글이 잘게 나눠 둔 조각 중 쓰는 글자 조각만 받음)
const titleFont = Black_Han_Sans({ weight: '400', subsets: ['latin'], display: 'swap', variable: '--font-title' });


export const metadata = {
  title: '우리의 서랍장',
  description: '둘이 가고 싶은 곳 모음',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: '우리의 서랍장', statusBarStyle: 'default' },
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffffff',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko" className={titleFont.variable}>
      <body>{children}</body>
    </html>
  );
}
