// 짧은 폴링(short polling) 채팅 서버
//   실행: npm run short-polling → http://localhost:4000/short-polling.html
import express from "express";

type Message = { id: number; author: string; text: string; sentAt: string };

const PORT = 4000;

const app = express();
app.use(express.json());
app.use(express.static("public")); // public 폴더의 HTML 파일을 그대로 보내 줘요.

const messages: Message[] = [];
let nextId = 1;

// 10초마다 요청 수를 로그로 보여 주려고 세어 둬요.
let requestCount = 0;
let emptyCount = 0;

// 새 메시지 조회: after보다 id가 큰 메시지만 돌려줘요.
app.get("/messages", (req, res) => {
  const after = Number(req.query.after ?? 0);
  const newMessages = messages.filter((message) => message.id > after);

  requestCount++;
  if (newMessages.length === 0) emptyCount++;

  res.json(newMessages);
});

// 메시지 보내기
app.post("/messages", (req, res) => {
  const author = String(req.body?.author ?? "").trim();
  const text = String(req.body?.text ?? "").trim();
  if (!author || !text) {
    res.status(400).json({ error: "이름과 메시지를 입력해 주세요." });
    return;
  }

  const message: Message = { id: nextId++, author, text, sentAt: new Date().toISOString() };
  messages.push(message);
  res.status(201).json(message);
});

setInterval(() => {
  if (requestCount === 0) return;
  console.log(`[최근 10초] 조회 요청 ${requestCount}번 중 빈 응답 ${emptyCount}번`);
  requestCount = 0;
  emptyCount = 0;
}, 10_000);

app.listen(PORT, () => {
  console.log(`짧은 폴링 서버 실행 중: http://localhost:${PORT}/short-polling.html`);
});
