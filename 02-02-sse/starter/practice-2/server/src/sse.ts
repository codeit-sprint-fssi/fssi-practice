import type { Request, Response } from "express";
import { findStudent } from "./data.js";
import { getNotificationsAfter } from "./notification-store.js";
import type { Notification, Student } from "./types.js";

// ─────────────────────────────────────────────────────────────
// 연결 하나의 정보: 연결 번호, 응답 객체, 누구의 연결인지
// ─────────────────────────────────────────────────────────────
type Client = { id: number; res: Response; student: Student };

// 연결 색인 세 개
//   clients   : 열려 있는 모든 연결          (전체 공지를 보낼 때)
//   byClass   : 반 id → 그 반 수강생들의 연결   (반 공지를 보낼 때)
//   byStudent : 수강생 id → 그 사람의 연결들  (개인 알림을 보낼 때, 탭을 여러 개 열 수 있어서 Set)
const clients = new Map<number, Client>();
const byClass = new Map<string, Set<Client>>();
const byStudent = new Map<string, Set<Client>>();
let nextClientId = 1;

const RETRY_MS = 3000;
const HEARTBEAT_MS = 10_000;

/** (제공) 알림 하나를 SSE 이벤트 형식으로 써요. 이벤트 이름은 notification.kind예요. */
function sendNotification(res: Response, notification: Notification) {
  res.write(`id: ${notification.id}\n`);
  res.write(`event: ${notification.kind}\n`);
  res.write(`data: ${JSON.stringify(notification)}\n\n`);
}

/**
 * [TODO 1-1] 색인(index)의 key 칸에 연결을 넣어요.
 *   예: addToIndex(byClass, "frontend-1", client) → byClass의 "frontend-1" 칸(Set)에 client를 넣어요.
 *   key 칸이 아직 없으면(index.get(key)가 undefined) 빈 Set을 먼저 만들어 index.set()으로 넣어요.
 */
function addToIndex(index: Map<string, Set<Client>>, key: string, client: Client) {
  // 여기에 작성하세요.
}

/**
 * [TODO 3-1] 색인의 key 칸에서 연결을 빼요.
 *   칸(Set)이 비면 index.delete(key)로 칸도 지워요. 빈 칸이 쌓이면 메모리가 새고 통계가 어긋나요.
 */
function removeFromIndex(index: Map<string, Set<Client>>, key: string, client: Client) {
  // 여기에 작성하세요.
}

/**
 * [TODO 4-1] 이 알림을 이 수강생이 받아야 하나요?
 *   target.scope가 all이면 모두, class면 같은 반(classId)만, student면 그 수강생(studentId)만 true예요.
 */
function canReceive(notification: Notification, student: Student): boolean {
  // 여기에 작성하세요.
  return false;
}

/** GET /events?student=s1 : 그 수강생의 SSE 연결을 열어요. */
export function handleEvents(req: Request, res: Response) {
  // (제공) 주소의 ?student=s1 값으로 수강생을 찾아요. 반은 클라이언트가 보내지 않고, 서버가 이 정보로 정해요.
  const student = findStudent(String(req.query.student));

  // [TODO 1-2] 없는 수강생이면(student가 undefined) 연결을 열지 않고 거절해요.
  //   res.status(404).json({ error: "없는 수강생이에요." })로 응답하고 return 해요.
  //   (200이 아닌 응답을 받으면 브라우저는 재접속을 멈춰요. [5] 참고)

  // (제공) 실습 1과 같아요: 헤더, retry
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders();
  res.write(`retry: ${RETRY_MS}\n\n`);

  // [TODO 4-2] ⚠️ TODO 1~3을 모두 마친 뒤에 하세요.
  //   재접속이면, 놓친 알림 중 이 수강생이 받아야 하는 것만 먼저 보내요.
  //   - 실습 1의 TODO 4와 같아요. Last-Event-ID 헤더를 숫자로 바꾸고 getNotificationsAfter(id)로 꺼내요.
  //   - 꺼낸 알림을 canReceive(notification, student)로 걸러서 sendNotification()으로 보내요.

  // [TODO 1-3] 이 연결을 세 색인에 모두 등록해요.
  //   const client: Client = { id: nextClientId++, res, student };
  //   - clients에는 client.id로 등록해요. (clients.set)
  //   - byClass에는 student.classId 칸에, byStudent에는 student.id 칸에 넣어요. (addToIndex)
  //   연결 수를 console.log로 남겨 두면 나중에 확인하기 좋아요.

  // (제공) 실습 1과 같아요: 하트비트
  const heartbeat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS);

  res.on("close", () => {
    clearInterval(heartbeat); // (제공)

    // [TODO 3-2] TODO 1-3에서 등록했던 세 색인에서 모두 빼요. (clients.delete, removeFromIndex)
  });
}

/**
 * [TODO 2] 알림의 대상(target)에 맞는 연결에만 보내요.
 *   - target.scope가 "all"     → clients의 모든 연결
 *   - target.scope가 "class"   → byClass.get(target.classId)의 연결
 *   - target.scope가 "student" → byStudent.get(target.studentId)의 연결
 *   보낼 때는 sendNotification(client.res, notification)을 써요.
 *   주의: 아무도 연결하지 않은 반이나 수강생이면 get()이 undefined를 돌려줘요.
 */
export function deliver(notification: Notification) {
  // 여기에 작성하세요.
}

// ─────────────────────────────────────────────────────────────
// 아래는 실습 결과를 확인하기 위한 개발용 기능이에요. 수정하지 않아도 돼요.
// ─────────────────────────────────────────────────────────────

/** 색인마다 지금 들어 있는 연결 수 */
export function getStats() {
  const count = (index: Map<string, Set<Client>>) =>
    Object.fromEntries([...index].map(([key, set]) => [key, set.size]));
  return { connections: clients.size, classes: count(byClass), students: count(byStudent) };
}

/** 열려 있는 모든 SSE 연결을 서버 쪽에서 끊어요. 이번 한 번만 재접속 간격을 retryMs로 늘려요. */
export function dropAllConnections(retryMs: number) {
  const count = clients.size;
  for (const client of clients.values()) {
    client.res.write(`retry: ${retryMs}\n\n`);
    client.res.end();
  }
  return count;
}
