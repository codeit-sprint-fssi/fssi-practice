import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "부트캠프 실시간 공지",
  description: "Redis 실습 1: 공지 이력을 Redis에 저장하기",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>
        <header className="app-header">
          <a href="/" className="app-title">
            🏕️ 부트캠프 앱
          </a>
          <nav>
            <a href="/">실시간 공지</a>
            <a href="/admin">관리자 화면</a>
          </nav>
        </header>
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
