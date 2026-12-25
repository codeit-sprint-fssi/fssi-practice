// [5] 끊김과 재접속: retry, Last-Event-ID, 204로 재접속 멈추기
//   실행: npm run reconnect → http://localhost:4000/reconnect.html
//   이어받기를 끈 채로 실행: npm run reconnect:no-resume
import cors from "cors";
import express, { type Request, type Response } from "express";

type Notice = { id: number; message: string; createdAt: string };

const PORT = 4000;
const RETRY_MS = 3000; // 끊기면 3초 뒤에 다시 접속해 달라고 브라우저에 알려 줘요.
const DROP_RETRY_MS = 10_000; // "모든 연결 끊기" 때만 10초로 늘려서, 그 사이에 공지를 올릴 시간을 벌어요.
const RESUME = !process.argv.includes("--no-resume"); // false면 놓친 공지를 다시 보내지 않아요.

const app = express();
app.use(cors({ origin: "http://localhost:3000" }));
app.use(express.json());
app.use(express.static("public"));

const notices: Notice[] = [];
const clients = new Map<number, Response>();
let nextClientId = 1;
let refuse = false; // true면 GET /events에 204로 응답해요.

function sendNotice(res: Response, notice: Notice) {
  res.write(`id: ${notice.id}\nevent: notice\ndata: ${JSON.stringify(notice)}\n\n`);
}

/** 마지막으로 받은 공지 번호. 자동 재접속이면 헤더로, 직접 새로 연결하면 쿼리스트링으로 와요. */
function readLastEventId(req: Request): number | null {
  const raw = req.get("Last-Event-ID") ?? req.query.lastEventId;
  const id = Number(raw);
  return raw !== undefined && Number.isInteger(id) ? id : null;
}

app.get("/events", (req, res) => {
  if (refuse) {
    // 200이 아닌 응답을 받으면 브라우저는 재접속을 멈춰요.
    console.log("[SSE] 재접속 거부 모드 → 204 No Content");
    res.status(204).end();
    return;
  }

  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders();
  res.write(`retry: ${RETRY_MS}\n\n`);

  const clientId = nextClientId++;
  const lastEventId = readLastEventId(req);

  if (lastEventId === null) {
    console.log(`[SSE] #${clientId} 연결됨 (Last-Event-ID 없음)`);
  } else if (!RESUME) {
    console.log(`[SSE] #${clientId} 연결됨 (Last-Event-ID: ${lastEventId}) → 이어받기 꺼짐, 놓친 공지를 보내지 않아요`);
  } else {
    const missed = notices.filter((notice) => notice.id > lastEventId);
    missed.forEach((notice) => sendNotice(res, notice));
    console.log(`[SSE] #${clientId} 연결됨 (Last-Event-ID: ${lastEventId}) → 놓친 공지 ${missed.length}개 먼저 전송`);
  }

  clients.set(clientId, res);
  res.on("close", () => {
    clients.delete(clientId);
    console.log(`[SSE] #${clientId} 연결 종료 (현재 ${clients.size}개)`);
  });
});

app.post("/notices", (req, res) => {
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!message) {
    res.status(400).json({ error: "공지 내용을 입력해 주세요." });
    return;
  }
  const notice: Notice = { id: notices.length + 1, message, createdAt: new Date().toISOString() };
  notices.push(notice);
  clients.forEach((client) => sendNotice(client, notice));
  console.log(`[SSE] 공지 #${notice.id} → ${clients.size}개 연결에 전송`);
  res.status(201).json(notice);
});

// ── 시연용 개발 도구 ──────────────────────────────────────────
// 모든 연결을 서버 쪽에서 끊어요. 이번 한 번만 retry를 10초로 늘려 보내요.
app.post("/dev/drop-connections", (_req, res) => {
  const dropped = clients.size;
  for (const client of clients.values()) {
    client.write(`retry: ${DROP_RETRY_MS}\n\n`);
    client.end();
  }
  console.log(`[DEV] 연결 ${dropped}개를 끊었어요. ${DROP_RETRY_MS / 1000}초 뒤 재접속해요.`);
  res.json({ dropped, retryAfterMs: DROP_RETRY_MS });
});

// 재접속 거부 모드를 켜고 꺼요.
app.post("/dev/refuse", (req, res) => {
  refuse = Boolean(req.body?.on);
  console.log(`[DEV] 재접속 거부 모드 ${refuse ? "켬" : "끔"}`);
  res.json({ refuse });
});

app.listen(PORT, () => {
  console.log(`재접속 예제 서버 실행 중: http://localhost:${PORT}/reconnect.html (이어받기 ${RESUME ? "켜짐" : "꺼짐"})`);
});
