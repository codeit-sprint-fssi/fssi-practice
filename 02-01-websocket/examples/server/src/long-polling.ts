// 롱 폴링(long polling) 채팅 서버
//   실행: npm run long-polling → http://localhost:4000/long-polling.html
import express from "express";
import type { Response } from "express";

type Message = { id: number; author: string; text: string; sentAt: string };

const PORT = 4000;
const WAIT_MS = 25_000; // 새 메시지가 없으면 최대 25초까지 응답을 미뤄요.

const app = express();
app.use(express.json());
app.use(express.static("public"));

const messages: Message[] = [];
let nextId = 1;

// 응답을 미루고 있는 요청 목록
type Waiting = { after: number; res: Response; timer: NodeJS.Timeout };
const waitingList = new Set<Waiting>();

app.get("/messages", (req, res) => {
  const after = Number(req.query.after ?? 0);
  const newMessages = messages.filter((message) => message.id > after);

  // 1) 이미 새 메시지가 있으면 바로 응답해요.
  if (newMessages.length > 0) {
    res.json(newMessages);
    return;
  }

  // 2) 없으면 응답하지 않고 기다려요. WAIT_MS가 지나면 빈 배열로 응답해요.
  const waiting: Waiting = {
    after,
    res,
    timer: setTimeout(() => {
      waitingList.delete(waiting);
      res.json([]);
    }, WAIT_MS),
  };
  waitingList.add(waiting);
  console.log(`응답을 미루는 중인 요청: ${waitingList.size}개`);

  // 브라우저 탭을 닫으면 기다리던 요청도 정리해요.
  req.on("close", () => {
    clearTimeout(waiting.timer);
    waitingList.delete(waiting);
  });
});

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

  // 3) 기다리던 요청 모두에게 이제 응답해요. 응답을 받은 클라이언트는 바로 다시 요청해요.
  console.log(`새 메시지 → 기다리던 요청 ${waitingList.size}개에 응답`);
  for (const waiting of waitingList) {
    clearTimeout(waiting.timer);
    waiting.res.json(messages.filter((m) => m.id > waiting.after));
  }
  waitingList.clear();
});

app.listen(PORT, () => {
  console.log(`롱 폴링 서버 실행 중: http://localhost:${PORT}/long-polling.html`);
});
