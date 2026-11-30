import './globals.css';
import { Nanum_Pen_Script } from 'next/font/google';

// 홈 타이틀 손글씨 (한글은 구글이 잘게 나눠 둔 조각 중 쓰는 글자 조각만 받음)
const pen = Nanum_Pen_Script({ weight: '400', subsets: ['latin'], display: 'swap', variable: '--font-pen' });

export const metadata = {
  title: '우리 갈 곳',
  description: '둘이 가고 싶은 곳 모음',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: '우리 갈 곳', statusBarStyle: 'default' },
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
    <html lang="ko" className={pen.variable}>
      <body>{children}</body>
    </html>
  );
}
