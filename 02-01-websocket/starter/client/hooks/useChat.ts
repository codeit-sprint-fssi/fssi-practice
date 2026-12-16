"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { API_URL } from "@/lib/config";
import type {
  ChatMessage,
  Classroom,
  ClientToServerEvents,
  ServerToClientEvents,
  SystemMessage,
} from "@/lib/types";

type ChatSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "disconnected";

/** 화면에 보여 줄 메시지 한 줄 (채팅 또는 안내) */
export type ChatItem =
  | { kind: "chat"; message: ChatMessage }
  | { kind: "system"; message: SystemMessage };

/** 채팅 서버에 연결해서 반별 채팅을 주고받아요. */
export function useChat(studentId: string) {
  const [items, setItems] = useState<ChatItem[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const socketRef = useRef<ChatSocket | null>(null);

  useEffect(() => {
    // [TODO 3-1] 채팅 서버(API_URL)에 연결하고, 만든 소켓을 socketRef.current에도 넣어 둬요.
    //   힌트: const socket: ChatSocket = io(API_URL);
    //   (socketRef는 아래 send 함수가 메시지를 보낼 때 써요.)

    // [TODO 3-2] 반에 입장해요.
    //   - join 이벤트로 { studentId }를 보내고, 마지막 인자로 응답을 받을 콜백을 넘겨요.
    //   - 응답이 { ok: true }면 setClassroom(response.classroom)으로 반 정보를 저장해요.
    //   연결이 열리기 전에 보내도 괜찮아요. Socket.io가 모아 뒀다가 연결되면 보내요.

    // [TODO 3-3] 서버가 보내는 두 이벤트를 받아 목록(items) 끝에 추가해요.
    //   - "chat:message" → { kind: "chat", message }
    //   - "system"       → { kind: "system", message }
    //   힌트: socket.on(이벤트 이름, (message) => setItems((prev) => [...prev, …]))

    // [TODO 4-1] ⚠️ TODO 1~3을 모두 마친 뒤에 하세요.
    //   연결 상태를 setStatus()로 화면에 반영해요.
    //   - "connect"    → "connected" (재연결 횟수는 setReconnectAttempt(0)으로 되돌려요)
    //   - "disconnect" → socket.active가 true면 "reconnecting", 아니면 "disconnected"
    //   - 재접속 시도는 socket.io(Manager)의 "reconnect_attempt" 이벤트로 알 수 있어요.
    //     (attempt) => { setStatus("reconnecting"); setReconnectAttempt(attempt); }

    // [TODO 4-2] 실습 문제의 안내대로 "모든 연결 끊기"를 먼저 눌러 본 뒤에 하세요.
    //   다시 연결된 뒤에도 메시지가 오가도록 TODO 3-2의 입장 코드를 고쳐요.

    // [TODO 3-4] 컴포넌트가 사라질 때 연결을 닫는 cleanup 함수를 반환해요.
    //   socketRef.current도 null로 되돌려요.
  }, [studentId]);

  // 메시지 보내기 (화면의 입력창에서 불러요)
  const send = useCallback((text: string) => {
    socketRef.current?.emit("chat:send", { text });
  }, []);

  return { items, status, classroom, reconnectAttempt, send };
}
