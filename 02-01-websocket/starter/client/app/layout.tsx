import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "부트캠프 반별 채팅",
  description: "WebSocket 실습: Socket.io로 반별 실시간 채팅 만들기",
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
            <a href="/">반별 채팅</a>
          </nav>
        </header>
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
