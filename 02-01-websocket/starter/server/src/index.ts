import cors from "cors";
import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { registerChatHandlers } from "./chat.js";
import { CLASSROOMS } from "./data.js";
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from "./types.js";

const PORT = 4000;
const CLIENT_ORIGIN = "http://localhost:3000"; // Next.js 개발 서버 주소

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

// Express 앱으로 HTTP 서버를 만들고, 같은 서버에 Socket.io를 붙여요.
const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents, {}, SocketData>(httpServer, {
  cors: { origin: CLIENT_ORIGIN },
});

registerChatHandlers(io);

// ── 개발용: 실습 결과 확인에 사용해요 ──────────────────────────

// 현재 연결 수와 반(룸)별 인원
app.get("/dev/stats", (_req, res) => {
  const rooms = Object.fromEntries(
    CLASSROOMS.map((classroom) => [
      classroom.id,
      io.sockets.adapter.rooms.get(classroom.id)?.size ?? 0,
    ])
  );
  res.json({ connections: io.engine.clientsCount, rooms });
});

// 모든 연결 끊기: 네트워크가 잠깐 끊긴 상황을 흉내 내요. 클라이언트는 곧 자동으로 다시 연결해요.
app.post("/dev/drop-connections", (_req, res) => {
  let dropped = 0;
  for (const socket of io.sockets.sockets.values()) {
    socket.conn.close(); // 아래의 전송 연결만 닫아요. 클라이언트는 "transport close"로 알아요.
    dropped++;
  }
  console.log(`[DEV] 연결 ${dropped}개를 끊었어요. 클라이언트가 곧 다시 연결해요.`);
  res.json({ dropped });
});

httpServer.listen(PORT, () => {
  console.log(`채팅 서버 실행 중: http://localhost:${PORT}`);
});
