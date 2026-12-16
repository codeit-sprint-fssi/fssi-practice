import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "React에서 Socket.io 쓰기" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>
        <main>{children}</main>
      </body>
    </html>
  );
}
