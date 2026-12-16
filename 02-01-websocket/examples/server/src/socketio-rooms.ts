// Socket.io 룸으로 반별 채팅방 나누기
//   실행: npm run socketio-rooms → http://localhost:4000/socketio-rooms.html
import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";

type ChatMessage = { id: number; author: string; text: string; sentAt: string };

const PORT = 4000;

// 부트캠프의 반 목록 (반 id를 룸 이름으로 써요)
const CLASSES: Record<string, string> = {
  "frontend-1": "프론트엔드 1반",
  "backend-1": "백엔드 1반",
};

const app = express();
app.use(express.static("public"));
const httpServer = createServer(app);
const io = new Server(httpServer, {
  // 하트비트 설정 (아래 값은 기본값이에요. 25초마다 ping, 20초 안에 pong이 없으면 끊어요)
  pingInterval: 25_000,
  pingTimeout: 20_000,
});

let nextId = 1;

// 룸에 지금 몇 명이 있는지 세요.
function countMembers(room: string) {
  return io.sockets.adapter.rooms.get(room)?.size ?? 0;
}

io.on("connection", (socket) => {
  console.log(`연결됨: ${socket.id}`);

  // 반에 입장해요. 다른 반에 있었다면 먼저 그 반에서 나가요.
  socket.on("join", ({ classId, author }: { classId: string; author: string }) => {
    if (!CLASSES[classId]) return;

    const previous: string | undefined = socket.data.classId;
    if (previous) {
      socket.leave(previous);
      io.to(previous).emit("system", `${author}님이 다른 반으로 이동했어요. (현재 ${countMembers(previous)}명)`);
    }

    socket.join(classId);
    socket.data.classId = classId;
    socket.data.author = author;
    console.log(`${author}(${socket.id}) → ${classId} 입장, 들어가 있는 룸:`, [...socket.rooms]);

    // io.to(룸).emit: 그 룸에 있는 모두에게 (나 포함)
    io.to(classId).emit("system", `${author}님이 ${CLASSES[classId]}에 들어왔어요. (현재 ${countMembers(classId)}명)`);
  });

  socket.on("chat:send", ({ text }: { text: string }) => {
    const classId: string | undefined = socket.data.classId;
    if (!classId) return; // 아직 반에 들어가지 않았으면 보내지 않아요.

    const message: ChatMessage = {
      id: nextId++,
      author: socket.data.author,
      text,
      sentAt: new Date().toISOString(),
    };
    io.to(classId).emit("chat:message", message); // 같은 반에만 보내요.
  });

  socket.on("disconnect", (reason) => {
    // 연결이 끊기면 그 소켓은 모든 룸에서 자동으로 빠져요.
    const classId: string | undefined = socket.data.classId;
    console.log(`연결 종료: ${socket.id} (${reason})`);
    if (classId) {
      io.to(classId).emit("system", `${socket.data.author}님이 나갔어요. (현재 ${countMembers(classId)}명)`);
    }
  });
});

httpServer.listen(PORT, () => {
  console.log(`반별 채팅 서버 실행 중: http://localhost:${PORT}/socketio-rooms.html`);
});
