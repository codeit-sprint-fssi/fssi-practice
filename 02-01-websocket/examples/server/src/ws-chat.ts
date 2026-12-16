// 순수 WebSocket 채팅 서버 (ws 라이브러리)
//   실행: npm run ws-chat → http://localhost:4000/ws-chat.html
import express from "express";
import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";

const PORT = 4000;

const app = express();
app.use(express.static("public"));

// Express 앱으로 HTTP 서버를 만들고, 같은 서버(같은 포트)에 WebSocket 서버를 붙여요.
const server = createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

// 연결된 모든 클라이언트에게 JSON으로 보내요.
function broadcast(data: object) {
  const json = JSON.stringify(data);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(json);
    }
  }
}

wss.on("connection", (ws) => {
  console.log(`연결됨 (현재 ${wss.clients.size}명)`);
  broadcast({ type: "system", text: `새 수강생이 들어왔어요. (현재 ${wss.clients.size}명)` });

  ws.on("message", (data) => {
    // 받은 데이터는 Buffer예요. 문자열로 바꾼 뒤 JSON으로 읽어요.
    const raw = data.toString();
    console.log("받은 메시지:", raw);

    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      ws.send(JSON.stringify({ type: "error", text: "JSON 형식으로 보내 주세요." }));
      return;
    }

    // 메시지 종류(type)는 우리가 직접 정한 규칙이에요.
    if (message.type === "chat") {
      broadcast({
        type: "chat",
        author: message.author,
        text: message.text,
        sentAt: new Date().toISOString(),
      });
    }
  });

  ws.on("close", (code, reason) => {
    const why = reason.length > 0 ? `, 이유 "${reason.toString()}"` : "";
    console.log(`연결 종료: 코드 ${code}${why} (현재 ${wss.clients.size}명)`);
    broadcast({ type: "system", text: `수강생 한 명이 나갔어요. (현재 ${wss.clients.size}명)` });
  });
});

server.listen(PORT, () => {
  console.log(`WebSocket 채팅 서버 실행 중: http://localhost:${PORT}/ws-chat.html`);
});
