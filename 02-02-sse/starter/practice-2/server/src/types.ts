// 서버와 클라이언트가 주고받는 데이터의 모양이에요.
// (클라이언트의 lib/types.ts와 같은 내용이에요.)

export type Classroom = { id: string; name: string };
export type Student = { id: string; name: string; classId: string };

/** 누구에게 보낼까요? 전체 / 반 하나 / 수강생 한 명 */
export type Target =
  | { scope: "all" }
  | { scope: "class"; classId: string }
  | { scope: "student"; studentId: string };

/**
 * 서버가 보내는 알림 하나
 * - id   : 1부터 1씩 증가하는 번호. 대상과 상관없이 하나의 일련번호라서, SSE 이벤트의 id로 그대로 써요.
 * - kind : SSE 이벤트 이름. 전체·반 공지는 "notice", 한 사람에게 가는 알림은 "personal"이에요.
 */
export type Notification = {
  id: number;
  kind: "notice" | "personal";
  target: Target;
  message: string;
  createdAt: string; // ISO 8601 문자열
};
