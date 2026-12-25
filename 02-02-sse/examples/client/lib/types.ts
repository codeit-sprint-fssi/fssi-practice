// examples/server의 notice-server가 보내는 공지 모양이에요.
export type Notice = { id: number; message: string; createdAt: string };

export type ConnectionStatus = "connecting" | "open" | "reconnecting" | "closed";

export const SERVER_URL = "http://localhost:4000"; // examples/server의 notice-server

export const STATUS_LABEL: Record<ConnectionStatus, string> = {
  connecting: "🟠 연결 중",
  open: "🟢 연결됨",
  reconnecting: "🟠 재연결 중",
  closed: "🔴 연결 끊김",
};
