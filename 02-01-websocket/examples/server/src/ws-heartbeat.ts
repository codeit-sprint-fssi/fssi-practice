// 하트비트로 조용히 끊긴 연결을 찾아 정리하는 WebSocket 서버
//   실행: npm run ws-heartbeat
//   확인: 다른 터미널에서 npm run silent-client (pong을 보내지 않는 클라이언트)
import express from "express";
import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";

const PORT = 4000;
const HEARTBEAT_INTERVAL_MS = 5_000; // 실무에서는 보통 30초 안팎이에요. 시연하려고 짧게 잡았어요.

const app = express();
app.use(express.static("public"));
const server = createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

// 연결마다 이름과 "지난 ping 이후 pong이 왔는지"를 기록해요.
const connections = new Map<WebSocket, { name: string; isAlive: boolean }>();
let count = 0;

function time() {
  return new Date().toLocaleTimeString("ko-KR");
}

wss.on("connection", (ws) => {
  const info = { name: `클라이언트${++count}`, isAlive: true };
  connections.set(ws, info);
  console.log(`${time()} ${info.name} 연결됨`);

  // 브라우저와 ws 클라이언트는 ping을 받으면 자동으로 pong을 보내요.
  ws.on("pong", () => {
    info.isAlive = true;
    console.log(`${time()} ${info.name}: pong 받음`);
  });

  ws.on("close", (code) => {
    connections.delete(ws);
    console.log(`${time()} ${info.name} 연결 종료: 코드 ${code}`);
  });
});

// HEARTBEAT_INTERVAL_MS마다 모든 연결을 검사해요.
const interval = setInterval(() => {
  for (const [ws, info] of connections) {
    // 지난번 ping에 pong이 오지 않았으면 끊긴 연결로 보고 정리해요.
    if (!info.isAlive) {
      console.log(`${time()} ${info.name}: pong이 오지 않아 연결을 정리해요.`);
      ws.terminate(); // close 프레임을 주고받지 않고 바로 끊어요.
      continue;
    }
    info.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_INTERVAL_MS);

wss.on("close", () => clearInterval(interval));

server.listen(PORT, () => {
  console.log(`하트비트 서버 실행 중: ws://localhost:${PORT}/ws (${HEARTBEAT_INTERVAL_MS / 1000}초마다 ping)`);
});
