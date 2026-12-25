// 서버와 클라이언트가 주고받는 데이터의 모양이에요.
// (서버의 src/types.ts와 같은 내용이에요.)

export type Classroom = { id: string; name: string };
export type Student = { id: string; name: string; classId: string };

/** 누구에게 보낼까요? 전체 / 반 하나 / 수강생 한 명 */
export type Target =
  | { scope: "all" }
  | { scope: "class"; classId: string }
  | { scope: "student"; studentId: string };

/** 서버가 보내는 알림 하나. kind가 SSE 이벤트 이름이에요. ("notice" 또는 "personal") */
export type Notification = {
  id: number;
  kind: "notice" | "personal";
  target: Target;
  message: string;
  createdAt: string;
};

/**
 * 화면에 표시할 연결 상태 (실습 1과 같아요)
 * - connecting   : 처음 연결하는 중
 * - open         : 연결됨
 * - reconnecting : 연결이 끊겨서 브라우저가 다시 접속하려는 중
 * - closed       : 연결이 완전히 닫힘 (브라우저가 더 이상 재접속하지 않음)
 */
export type ConnectionStatus = "connecting" | "open" | "reconnecting" | "closed";
