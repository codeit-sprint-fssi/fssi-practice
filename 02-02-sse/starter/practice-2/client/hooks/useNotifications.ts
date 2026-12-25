"use client";

import { useEffect, useState } from "react";
import { API_URL } from "@/lib/config";
import type { ConnectionStatus, Notification } from "@/lib/types";

/** studentId 수강생으로 SSE 스트림에 연결해서, 공지와 개인 알림을 따로 모아요. */
export function useNotifications(studentId: string) {
  const [notices, setNotices] = useState<Notification[]>([]);
  const [personal, setPersonal] = useState<Notification[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [lastEventId, setLastEventId] = useState<string>("");

  useEffect(() => {
    // [TODO 5-1] 누구의 연결인지 서버가 알 수 있게, 수강생 id를 쿼리스트링(?student=)으로 붙여 연결해요.
    //   지금은 주소에 수강생 정보가 없어서 서버가 404로 거절해요. 그래서 화면이 "연결 끊김"이 돼요.
    const eventSource = new EventSource(`${API_URL}/events`);

    // (제공) 실습 1과 같아요: 연결 상태
    eventSource.onopen = () => setStatus("open");
    eventSource.onerror = () => {
      setStatus(eventSource.readyState === EventSource.CLOSED ? "closed" : "reconnecting");
    };

    // [TODO 5-2] 전체·반 공지(notice)를 받아서
    //   - event.data(JSON 문자열)를 Notification 객체로 바꿔 notices 맨 앞에 추가하고 (setNotices)
    //   - event.lastEventId를 setLastEventId()로 저장해요.

    // [TODO 5-3] 나에게만 온 알림(personal)을 받아서 personal 맨 앞에 추가하고 (setPersonal),
    //   lastEventId도 저장해요.
    //   힌트: 두 종류는 SSE 이벤트 이름이 달라요. 이름마다 리스너를 하나씩 붙여요.

    // (제공) 실습 1과 같아요: cleanup
    return () => {
      eventSource.close();
    };
  }, [studentId]);

  return { notices, personal, status, lastEventId };
}
