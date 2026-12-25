"use client";

import { useEffect, useState } from "react";
import { SERVER_URL, type Notice } from "@/lib/types";

export default function NoticeFeedNoCleanup() {
  const [notices, setNotices] = useState<Notice[]>([]);

  useEffect(() => {
    const eventSource = new EventSource(`${SERVER_URL}/events`);
    eventSource.addEventListener("notice", (event) => {
      const notice: Notice = JSON.parse(event.data);
      setNotices((prev) => [notice, ...prev]);
    });

    // ❌ cleanup 함수가 없어요. 개발 모드(Strict Mode)에서는 effect가 두 번 실행되니 어떻게 될까요?
  }, []);

  return (
    <section className="card">
      <h1>cleanup이 없는 버전</h1>
      <ul>
        {notices.map((notice, index) => (
          // 같은 공지가 두 번 들어올 수 있어서 index를 key에 섞었어요.
          <li key={`${notice.id}-${index}`}>
            #{notice.id} {notice.message}
          </li>
        ))}
      </ul>
    </section>
  );
}
