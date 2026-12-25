// [3] 공지 서버: POST /notices로 받은 공지를, GET /events로 연결해 둔 모두에게 보내요.
//   실행: npm run notice → http://localhost:4000/notices.html
//   다른 포트로 하나 더 켜기([9]): PORT=4001 npx tsx src/notice-server.ts
import cors from "cors";
import express, { type Response } from "express";

type Notice = { id: number; message: string; createdAt: string };

const PORT = Number(process.env.PORT ?? 4000);

const app = express();
app.use(cors({ origin: "http://localhost:3000" })); // [4]의 React 예제(localhost:3000)에서도 연결할 수 있게 해요.
app.use(express.json());
app.use(express.static("public"));

// 공지 저장소 (메모리 배열)
const notices: Notice[] = [];

// 연결된 클라이언트 목록 — key: 연결 번호, value: 그 연결의 응답 객체(res)
const clients = new Map<number, Response>();
let nextClientId = 1;

// SSE 연결
app.get("/events", (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders();

  // 연결마다 번호를 붙여 목록에 등록해요. 번호는 이 함수 안의 상수에 담아 둬요.
  const clientId = nextClientId++;
  clients.set(clientId, res);
  console.log(`[SSE] #${clientId} 연결됨 (현재 ${clients.size}개)`);

  // 연결이 닫히면(탭 닫기, 새로고침, 네트워크 끊김) 목록에서 지워요.
  res.on("close", () => {
    clients.delete(clientId);
    console.log(`[SSE] #${clientId} 연결 종료 (현재 ${clients.size}개)`);
  });
});

// 연결된 모두에게 공지를 보내요. (브로드캐스트)
function broadcast(notice: Notice) {
  const event = `id: ${notice.id}\nevent: notice\ndata: ${JSON.stringify(notice)}\n\n`;
  for (const res of clients.values()) {
    res.write(event);
  }
  console.log(`[SSE] 공지 #${notice.id} → ${clients.size}개 연결에 전송`);
}

// 공지 등록 → 저장하고, 연결된 모두에게 보내요.
app.post("/notices", (req, res) => {
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!message) {
    res.status(400).json({ error: "공지 내용을 입력해 주세요." });
    return;
  }

  const notice: Notice = { id: notices.length + 1, message, createdAt: new Date().toISOString() };
  notices.push(notice);
  broadcast(notice);
  res.status(201).json(notice);
});

// 공지 목록 조회 (평범한 REST API)
app.get("/notices", (_req, res) => {
  res.json(notices);
});

app.listen(PORT, () => {
  console.log(`공지 서버 실행 중: http://localhost:${PORT}/notices.html`);
});
