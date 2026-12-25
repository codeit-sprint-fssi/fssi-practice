"use client";

import { useEffect, useState } from "react";
import { SERVER_URL, type ConnectionStatus, type Notice } from "@/lib/types";

/** 서버의 SSE 스트림(GET /events)에 연결해서 공지를 받아요. */
export function useNoticeStream() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");

  useEffect(() => {
    // 1) 컴포넌트가 화면에 나타나면 연결해요. (useEffect는 브라우저에서만 실행돼요)
    const eventSource = new EventSource(`${SERVER_URL}/events`);

    // 2) 연결 상태를 화면 상태로 옮겨요.
    eventSource.onopen = () => setStatus("open");
    eventSource.onerror = () => {
      // onerror가 호출됐다고 끝난 게 아니에요. readyState가 CONNECTING이면 브라우저가 다시 접속하는 중이에요.
      setStatus(eventSource.readyState === EventSource.CLOSED ? "closed" : "reconnecting");
    };

    // 3) event: notice 로 오는 이벤트는 이름으로 받아요.
    eventSource.addEventListener("notice", (event) => {
      const notice: Notice = JSON.parse(event.data);
      setNotices((prev) => [notice, ...prev]); // 함수형 업데이트: 항상 최신 목록에 더해요.
    });

    // 4) 컴포넌트가 사라질 때 연결을 닫아요.
    return () => {
      eventSource.close();
    };
  }, []);

  return { notices, status };
}
