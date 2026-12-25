import type { Request, Response } from "express";
import { getNoticesAfter, type Notice } from "./notice-store.js";

// ─────────────────────────────────────────────────────────────
// 연결된 클라이언트 목록
//   key   : 연결마다 붙이는 번호 (clientId)
//   value : 그 연결의 응답 객체 (res)
// 공지를 보낼 때 이 목록을 돌면서 각 res에 write() 해요.
// ─────────────────────────────────────────────────────────────
const clients = new Map<number, Response>();
let nextClientId = 1;

/** 연결이 끊겼을 때 브라우저가 다시 접속하기까지 기다릴 시간(ms) */
const RETRY_MS = 3000;

/** 하트비트 간격(ms). 실제 서비스는 보통 15~30초로 잡아요. 실습에서는 확인하기 쉽게 10초로 둬요. */
export const HEARTBEAT_MS = 10_000;

/**
 * 공지 하나를 SSE 이벤트 형식으로 써 보내요.
 *
 *   id: 3
 *   event: notice
 *   data: {"id":3,"message":"...","createdAt":"..."}
 *   (빈 줄)
 */
function sendNotice(res: Response, notice: Notice) {
  res.write(`id: ${notice.id}\n`);
  res.write("event: notice\n");
  res.write(`data: ${JSON.stringify(notice)}\n\n`); // 빈 줄(\n\n)이 '이벤트 하나 끝'을 뜻해요.
}

/** GET /events : SSE 연결을 열고, 클라이언트가 떠날 때까지 유지해요. */
export async function handleEvents(req: Request, res: Response) {
  // 이 응답이 '이벤트 스트림'이라고 알리고, 헤더를 바로 보내요.
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders();

  // (제공) 연결이 끊기면 RETRY_MS 뒤에 다시 접속하라고 브라우저에게 알려줘요.
  res.write(`retry: ${RETRY_MS}\n\n`);

  // 재접속이라면, 끊긴 사이에 놓친 공지를 먼저 보내줘요.
  //   브라우저는 자동 재접속할 때 마지막으로 받은 이벤트 id를 Last-Event-ID 헤더에 담아 보내요.
  const lastEventId = Number(req.get("Last-Event-ID"));
  if (Number.isInteger(lastEventId)) {
    const missed = await getNoticesAfter(lastEventId); // Redis에서 꺼내요.
    missed.forEach((notice) => sendNotice(res, notice));
    console.log(`[SSE] 재접속 (Last-Event-ID: ${lastEventId}) → 놓친 공지 ${missed.length}개 전송`);
    // Redis를 기다리는 사이에 클라이언트가 떠났다면 등록하지 않아요.
    if (res.destroyed) return;
  }

  // 연결 목록에 등록해요.
  const clientId = nextClientId++;
  clients.set(clientId, res);
  console.log(`[SSE] #${clientId} 연결됨 (현재 ${clients.size}개)`);

  // HEARTBEAT_MS마다 주석 한 줄(": ping")을 보내요.
  const heartbeat = setInterval(() => {
    res.write(": ping\n\n");
  }, HEARTBEAT_MS);

  // 연결이 닫히면(탭 닫기, 새로고침, 네트워크 끊김 등) 목록에서 지워요.
  res.on("close", () => {
    clearInterval(heartbeat); // 하트비트 타이머도 함께 정리해요.
    clients.delete(clientId);
    console.log(`[SSE] #${clientId} 연결 종료 (현재 ${clients.size}개)`);
  });
}

/** 연결된 모든 클라이언트에게 공지를 보내요. */
export function broadcast(notice: Notice) {
  for (const res of clients.values()) {
    sendNotice(res, notice);
  }
  console.log(`[SSE] 공지 #${notice.id} → ${clients.size}개 연결에 전송`);
}

// ─────────────────────────────────────────────────────────────
// 아래는 실습 결과를 확인하기 위한 개발용 기능이에요. 수정하지 않아도 돼요.
// ─────────────────────────────────────────────────────────────

/** 현재 열려 있는 SSE 연결 수 */
export function getConnectionCount() {
  return clients.size;
}

/** 지금 서버에서 돌고 있는 타이머(setInterval, setTimeout) 수. 하트비트 타이머를 정리했는지 확인할 때 써요. */
export function getTimerCount() {
  return process.getActiveResourcesInfo().filter((resource) => resource === "Timeout").length;
}

/**
 * 열려 있는 모든 SSE 연결을 서버 쪽에서 끊어요. (네트워크 끊김 흉내)
 * 이번 한 번만 재접속 간격을 retryMs로 늘려서, 끊긴 사이에 공지를 올릴 시간을 벌어요.
 */
export function dropAllConnections(retryMs: number) {
  const count = clients.size;
  for (const res of clients.values()) {
    res.write(`retry: ${retryMs}\n\n`);
    res.end();
  }
  return count;
}
