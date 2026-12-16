// Socket.io 채팅 서버
//   실행: npm run socketio-chat → http://localhost:4000/socketio-chat.html
import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";

type ChatMessage = { id: number; author: string; text: string; sentAt: string };
type SendAck = (response: { ok: boolean; id: number }) => void;

const PORT = 4000;

const app = express();
app.use(express.static("public"));

// Express 앱으로 HTTP 서버를 만들고, 그 서버에 Socket.io를 붙여요.
const httpServer = createServer(app);
const io = new Server(httpServer, {
  // React 예제(Next.js 개발 서버, localhost:3000)에서도 접속할 수 있게 허용해요.
  cors: { origin: "http://localhost:3000" },
});

let nextId = 1;

io.on("connection", (socket) => {
  console.log(`연결됨: ${socket.id} (현재 ${io.engine.clientsCount}명)`);

  // socket.emit: 방금 연결한 그 클라이언트 하나에게만 보내요.
  socket.emit("system", "채팅방에 연결됐어요.");
  // socket.broadcast.emit: 방금 연결한 클라이언트를 뺀 모두에게 보내요.
  socket.broadcast.emit("system", "새 수강생이 들어왔어요.");

  socket.on("chat:send", (payload: { author: string; text: string }, ack?: SendAck) => {
    const message: ChatMessage = {
      id: nextId++,
      author: payload.author,
      text: payload.text,
      sentAt: new Date().toISOString(),
    };
    // io.emit: 보낸 사람을 포함해 연결된 모두에게 보내요.
    io.emit("chat:message", message);

    // 응답 확인(acknowledgement): 클라이언트가 넘긴 콜백을 부르면 클라이언트 쪽에서 실행돼요.
    if (typeof ack === "function") ack({ ok: true, id: message.id });
  });

  socket.on("disconnect", (reason) => {
    console.log(`연결 종료: ${socket.id} (${reason})`);
    io.emit("system", "수강생 한 명이 나갔어요.");
  });
});

httpServer.listen(PORT, () => {
  console.log(`Socket.io 채팅 서버 실행 중: http://localhost:${PORT}/socketio-chat.html`);
});
