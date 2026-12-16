import { randomUUID } from "node:crypto";
import type { Server } from "socket.io";
import { findClassroom, findStudent } from "./data.js";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  SocketData,
  SystemMessage,
} from "./types.js";

type ChatServer = Server<ClientToServerEvents, ServerToClientEvents, {}, SocketData>;

function systemMessage(text: string): SystemMessage {
  return { id: randomUUID(), text, sentAt: new Date().toISOString() };
}

export function registerChatHandlers(io: ChatServer) {
  // 룸(반)에 지금 몇 명이 연결되어 있는지 세요.
  const countMembers = (classId: string) => io.sockets.adapter.rooms.get(classId)?.size ?? 0;

  io.on("connection", (socket) => {
    console.log(`연결됨: ${socket.id}`);

    // [TODO 1] 반(룸)에 입장시키기
    //   클라이언트가 join 이벤트로 { studentId }를 보내고, 마지막 인자로 응답 함수(ack)를 넘겨요.
    socket.on("join", ({ studentId }, ack) => {
      const student = findStudent(studentId);
      const classroom = student && findClassroom(student.classId);
      if (!student || !classroom) {
        ack({ ok: false, error: "없는 수강생이에요." });
        return;
      }

      // [TODO 1-1] 이 연결이 누구인지 socket.data.student에 기억하고, 그 수강생의 반(룸)에 넣어요.
      //   힌트: 룸 이름은 classroom.id를 써요. socket.join(룸 이름)

      // [TODO 1-2] 같은 반의 "다른" 사람들에게 입장 알림을 보내요.
      //   힌트: 보낸 사람을 빼고 룸에 보내는 메서드는? 알림은 systemMessage("…")로 만들어요.
      //   예) "이도윤님이 들어왔어요."

      // [TODO 1-3] 입장 결과를 응답으로 알려 줘요.
      //   힌트: ack({ ok: true, classroom, memberCount: countMembers(classroom.id) })

      console.log(`${student.name} → ${classroom.name} 입장 요청 (${socket.id})`);
    });

    // [TODO 2-1] 받은 메시지를 같은 반에만 보내기
    socket.on("chat:send", ({ text }) => {
      const student = socket.data.student;
      const trimmed = typeof text === "string" ? text.trim() : "";
      if (!student || !trimmed) return; // 반에 들어가기 전이거나 빈 메시지면 무시해요.

      // 여기에 작성하세요.
      //   - 보낸 사람도 자기 메시지를 받아야 화면에 보여요. 보낸 사람을 포함해 룸 전체에 보내는 메서드는?
      //   - 이벤트 이름은 "chat:message", 내용은 ChatMessage 모양이에요.
      //     { id: randomUUID(), authorId: student.id, author: student.name, text: trimmed, sentAt: new Date().toISOString() }
    });

    // [TODO 2-2] 연결이 끊기면 같은 반에 퇴장 알림 보내기
    socket.on("disconnect", (reason) => {
      console.log(`연결 종료: ${socket.id} (${reason})`);

      // 여기에 작성하세요.
      //   - TODO 1-1에서 기억해 둔 socket.data.student를 꺼내요. (반에 들어가기 전에 끊겼다면 없어요)
      //   - 같은 반 사람들에게 "김하늘님이 나갔어요." 알림을 보내요.
    });
  });
}
