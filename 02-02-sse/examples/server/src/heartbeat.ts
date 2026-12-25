// [5] SSE 하트비트: 주기적으로 ping을 보내 연결이 살아 있는지 확인해요.
//   실행: npm run heartbeat → http://localhost:4000/heartbeat.html
//   스트림만 보기: curl -N http://localhost:4000/events
import cors from "cors";
import express, { type Request, type Response } from "express";

type Notice = { id: number; message: string; createdAt: string };
type Client = { res: Response; silent: boolean };

const PORT = 4000;
const RETRY_MS = 3000;
const HEARTBEAT_MS = 5000; // 시연이라 5초로 짧게 잡았어요. 실제 서비스는 보통 15~30초예요.

const app = express();
app.use(cors({ origin: "http://localhost:3000" }));
app.use(express.json());
app.use(express.static("public"));

const notices: Notice[] = [];
const clients = new Map<number, Client>();
let nextClientId = 1;

function readLastEventId(req: Request): number | null {
  const raw = req.get("Last-Event-ID") ?? req.query.lastEventId;
  const id = Number(raw);
  return raw !== undefined && Number.isInteger(id) ? id : null;
}

function sendNotice(res: Response, notice: Notice) {
  res.write(`id: ${notice.id}\nevent: notice\ndata: ${JSON.stringify(notice)}\n\n`);
}

app.get("/events", (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders();
  res.write(`retry: ${RETRY_MS}\n\n`);

  const clientId = nextClientId++;
  const client: Client = { res, silent: false };
  clients.set(clientId, client);

  // 놓친 공지가 있으면 먼저 보내요. (reconnect.ts와 같아요)
  const lastEventId = readLastEventId(req);
  const missed = lastEventId === null ? [] : notices.filter((notice) => notice.id > lastEventId);
  missed.forEach((notice) => sendNotice(res, notice));

  // ?heartbeat=event 로 연결하면 브라우저가 받을 수 있는 이름 붙은 이벤트로, 아니면 주석 한 줄로 ping을 보내요.
  const namedPing = req.query.heartbeat === "event";
  console.log(
    `[SSE] #${clientId} 연결됨 (현재 ${clients.size}개, ping: ${namedPing ? "event: ping" : ": ping"}` +
      (lastEventId === null ? ")" : `, Last-Event-ID: ${lastEventId} → 놓친 공지 ${missed.length}개)`)
  );

  // 연결마다 하트비트 타이머를 하나씩 만들어요.
  const heartbeat = setInterval(() => {
    if (client.silent) return; // "응답 멈추기" 시연 중이면 아무것도 보내지 않아요.
    if (namedPing) {
      res.write(`event: ping\ndata: ${Date.now()}\n\n`);
    } else {
      res.write(": ping\n\n");
    }
  }, HEARTBEAT_MS);

  // 연결이 닫히면 목록에서 지우고, 타이머도 꼭 정리해요.
  res.on("close", () => {
    clearInterval(heartbeat);
    clients.delete(clientId);
    console.log(`[SSE] #${clientId} 연결 종료 → 하트비트 타이머 정리 (현재 ${clients.size}개)`);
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
  let sent = 0;
  for (const client of clients.values()) {
    if (client.silent) continue;
    sendNotice(client.res, notice);
    sent++;
  }
  console.log(`[SSE] 공지 #${notice.id} → ${sent}개 연결에 전송`);
  res.status(201).json(notice);
});

// ── 시연용 개발 도구 ──────────────────────────────────────────
// 지금 열린 연결을 끊지 않고, 아무것도 보내지 않는 상태로 만들어요.
// 중간 장비가 연결을 조용히 정리해서 브라우저에 아무것도 오지 않는 상황을 흉내 내요.
app.post("/dev/go-silent", (_req, res) => {
  for (const client of clients.values()) client.silent = true;
  console.log(`[DEV] 연결 ${clients.size}개를 응답 없는 상태로 만들었어요. (연결은 열려 있어요)`);
  res.json({ silenced: clients.size });
});

app.listen(PORT, () => {
  console.log(`하트비트 예제 서버 실행 중: http://localhost:${PORT}/heartbeat.html (ping 간격 ${HEARTBEAT_MS / 1000}초)`);
});
