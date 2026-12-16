// 서버와 클라이언트가 주고받는 데이터와 이벤트의 모양이에요.
// (클라이언트의 lib/types.ts와 같은 내용이에요.)

export type Classroom = { id: string; name: string };
export type Student = { id: string; name: string; classId: string };

/** 수강생이 보낸 채팅 메시지 */
export type ChatMessage = {
  id: string;
  authorId: string;
  author: string;
  text: string;
  sentAt: string;
};

/** 입장·퇴장처럼 서버가 알려 주는 안내 메시지 */
export type SystemMessage = { id: string; text: string; sentAt: string };

export type JoinResponse =
  | { ok: true; classroom: Classroom; memberCount: number }
  | { ok: false; error: string };

/** 서버 → 클라이언트 이벤트 */
export interface ServerToClientEvents {
  "chat:message": (message: ChatMessage) => void;
  system: (message: SystemMessage) => void;
}

/** 클라이언트 → 서버 이벤트 */
export interface ClientToServerEvents {
  join: (payload: { studentId: string }, ack: (response: JoinResponse) => void) => void;
  "chat:send": (payload: { text: string }) => void;
}

/** 연결(socket)마다 서버에 저장해 두는 정보 (socket.data) */
export interface SocketData {
  student?: Student;
}
