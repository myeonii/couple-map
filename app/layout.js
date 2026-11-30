import './globals.css';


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
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
