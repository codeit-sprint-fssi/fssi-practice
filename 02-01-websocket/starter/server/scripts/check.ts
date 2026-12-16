// ─────────────────────────────────────────────────────────────
// 실습 자동 확인 스크립트
//   서버를 켜 둔 상태(npm run dev)에서, 다른 터미널에서 실행하세요.
//   $ npm run check
//
// 서버 쪽 TODO(1, 2)가 제대로 동작하는지, socket.io-client로 직접 접속해서 확인해요.
// 클라이언트 쪽 TODO(3, 4)는 브라우저에서 직접 확인해요. (실습 문제의 '완료 조건' 참고)
// ─────────────────────────────────────────────────────────────
import { io, type Socket } from "socket.io-client";
import type {
  ChatMessage,
  ClientToServerEvents,
  JoinResponse,
  ServerToClientEvents,
  SystemMessage,
} from "../src/types.js";

const BASE_URL = process.env.API_URL ?? "http://localhost:4000";
const TIMEOUT_MS = 2000;

type TestClient = {
  socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  chats: ChatMessage[];
  systems: SystemMessage[];
};

const opened: TestClient[] = [];

/** 서버에 접속하고, 받은 메시지를 배열에 쌓아요. */
async function connect(): Promise<TestClient> {
  const socket: TestClient["socket"] = io(BASE_URL, {
    transports: ["websocket"],
    reconnection: false,
    forceNew: true,
  });
  const client: TestClient = { socket, chats: [], systems: [] };
  socket.on("chat:message", (message) => client.chats.push(message));
  socket.on("system", (message) => client.systems.push(message));
  opened.push(client);

  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", reject);
    setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
  });
  return client;
}

/** join을 보내고 응답(ack)을 기다려요. 응답이 없으면 시간 초과 에러가 나요. */
async function join(client: TestClient, studentId: string): Promise<JoinResponse> {
  return client.socket.timeout(TIMEOUT_MS).emitWithAck("join", { studentId });
}

async function waitFor(condition: () => boolean) {
  const start = Date.now();
  while (Date.now() - start < TIMEOUT_MS) {
    if (condition()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ─────────────────────────────────────────────────────────────

type Check = { todo: string; title: string; hint: string; run: () => Promise<boolean> };

const checks: Check[] = [
  {
    todo: "TODO 1",
    title: "join을 보내면 응답(ack)으로 그 수강생의 반 정보를 돌려줘요",
    hint: "join 처리 함수에서 ack({ ok: true, classroom, memberCount })를 호출했는지 확인하세요.",
    run: async () => {
      const a = await connect();
      const response = await join(a, "s1");
      return response.ok && response.classroom.id === "frontend-1";
    },
  },
  {
    todo: "TODO 1",
    title: "입장 알림은 같은 반의 다른 사람에게만 가요",
    hint: "socket.join(반 id)으로 룸에 넣었는지, socket.to(반 id).emit('system', …)으로 보냈는지 확인하세요.",
    run: async () => {
      const a = await connect(); // 김하늘 (프론트엔드 1반)
      const c = await connect(); // 박서연 (백엔드 1반)
      await join(a, "s1");
      await join(c, "s3");
      await sleep(100);
      a.systems.length = 0;
      c.systems.length = 0;

      const b = await connect(); // 이도윤 (프론트엔드 1반)
      await join(b, "s2");
      const arrived = await waitFor(() => a.systems.some((m) => m.text.includes("이도윤")));
      await sleep(200);
      const leaked = c.systems.some((m) => m.text.includes("이도윤"));
      return arrived && !leaked;
    },
  },
  {
    todo: "TODO 2",
    title: "메시지는 보낸 사람을 포함해 같은 반에만 가요",
    hint: "chat:send 처리 함수에서 io.to(student.classId).emit('chat:message', …)으로 보냈는지 확인하세요. socket.to()는 보낸 사람을 빼고 보내요.",
    run: async () => {
      const a = await connect();
      const b = await connect();
      const c = await connect();
      await join(a, "s1");
      await join(b, "s2");
      await join(c, "s3");

      const text = `[자동 확인] ${Date.now()}`;
      a.socket.emit("chat:send", { text });
      const delivered = await waitFor(
        () =>
          a.chats.some((m) => m.text === text && m.author === "김하늘") &&
          b.chats.some((m) => m.text === text && m.author === "김하늘")
      );
      await sleep(200);
      const leaked = c.chats.some((m) => m.text === text);
      return delivered && !leaked;
    },
  },
  {
    todo: "TODO 2",
    title: "연결이 끊기면 같은 반에 퇴장 알림이 가요",
    hint: "disconnect 처리 함수에서 socket.data.student를 꺼내 socket.to(반 id).emit('system', …)으로 보냈는지 확인하세요.",
    run: async () => {
      const a = await connect();
      const b = await connect();
      const c = await connect();
      await join(a, "s1");
      await join(b, "s2");
      await join(c, "s3");
      await sleep(100);
      a.systems.length = 0;
      c.systems.length = 0;

      b.socket.disconnect();
      const arrived = await waitFor(() => a.systems.some((m) => m.text.includes("이도윤")));
      await sleep(200);
      const leaked = c.systems.some((m) => m.text.includes("이도윤"));
      return arrived && !leaked;
    },
  },
];

async function main() {
  console.log(`\n반별 채팅 실습 자동 확인 (${BASE_URL})\n`);

  try {
    await fetch(`${BASE_URL}/dev/stats`);
  } catch {
    console.log("❌ 서버에 연결할 수 없어요. 먼저 다른 터미널에서 npm run dev로 서버를 켜 주세요.\n");
    process.exit(1);
  }

  let passed = 0;
  for (const check of checks) {
    let ok = false;
    try {
      ok = await check.run();
    } catch {
      ok = false; // 응답(ack)이 오지 않아 시간 초과된 경우 등
    }
    // 확인 하나가 끝날 때마다 연결을 모두 닫아요.
    opened.splice(0).forEach((client) => client.socket.disconnect());
    await sleep(100);

    if (ok) {
      passed++;
      console.log(`✅ [${check.todo}] ${check.title}`);
    } else {
      console.log(`❌ [${check.todo}] ${check.title}`);
      console.log(`   💡 ${check.hint}`);
    }
  }

  console.log(`\n결과: ${checks.length}개 중 ${passed}개 통과${passed === checks.length ? " 🎉" : ""}\n`);
  process.exit(passed === checks.length ? 0 : 1);
}

main();
