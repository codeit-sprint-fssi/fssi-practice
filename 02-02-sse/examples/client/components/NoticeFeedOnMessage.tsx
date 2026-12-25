"use client";

import { useEffect, useState } from "react";
import { SERVER_URL, type Notice } from "@/lib/types";

export default function NoticeFeedOnMessage() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const eventSource = new EventSource(`${SERVER_URL}/events`);
    eventSource.onopen = () => setConnected(true);

    // ❌ 서버는 event: notice 로 보내요. 이름이 붙은 이벤트는 onmessage로 오지 않아요.
    eventSource.onmessage = (event) => {
      const notice: Notice = JSON.parse(event.data);
      setNotices((prev) => [notice, ...prev]);
    };

    return () => eventSource.close();
  }, []);

  return (
    <section className="card">
      <h1>onmessage로 받는 버전</h1>
      <p className="muted">{connected ? "🟢 연결됨" : "🟠 연결 중"}</p>
      <ul>
        {notices.map((notice) => (
          <li key={notice.id}>
            #{notice.id} {notice.message}
          </li>
        ))}
      </ul>
    </section>
  );
}
