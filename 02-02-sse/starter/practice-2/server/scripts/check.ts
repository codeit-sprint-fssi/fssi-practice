// ─────────────────────────────────────────────────────────────
// 실습 2 자동 확인 스크립트
//   서버를 켜 둔 상태(npm run dev)에서, 다른 터미널에서 실행하세요.
//   $ npm run check
//
// 서버 쪽 TODO(1~4)가 제대로 동작하는지 확인해요.
// 클라이언트 쪽 TODO 5는 브라우저에서 직접 확인해요. (실습 문제의 '완료 조건' 참고)
// 확인 과정에서 '[자동 확인]' 알림이 몇 개 등록돼요. 브라우저에 보여도 놀라지 마세요!
// ─────────────────────────────────────────────────────────────

const BASE_URL = process.env.API_URL ?? "http://localhost:4000";
const TIMEOUT_MS = 2000;

type SseEvent = { id?: string; event: string; data: string };
type Target = { scope: "all" } | { scope: "class"; classId: string } | { scope: "student"; studentId: string };
type Notification = { id: number; kind: string; target: Target; message: string; createdAt: string };
type Stats = { connections: number; classes: Record<string, number>; students: Record<string, number> };
type Connection = { res: Response; events: SseEvent[]; close: () => void };

/** 수강생 studentId로 SSE 스트림에 연결하고, 도착하는 이벤트를 events 배열에 쌓아요. */
async function connect(studentId: string, headers: Record<string, string> = {}): Promise<Connection> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const res = await fetch(`${BASE_URL}/events?student=${studentId}`, { headers, signal: controller.signal });
  clearTimeout(timer);

  const events: SseEvent[] = [];
  readStream(res, events);
  const conn = { res, events, close: () => controller.abort() };
  opened.push(conn);
  return conn;
}

/** text/event-stream을 읽어서 이벤트 단위로 나눠요. (빈 줄 = 이벤트 하나 끝) */
async function readStream(res: Response, events: SseEvent[]) {
  if (!res.body || !(res.headers.get("content-type") ?? "").startsWith("text/event-stream")) return;
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let end: number;
      while ((end = buffer.indexOf("\n\n")) !== -1) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const event: SseEvent = { event: "message", data: "" };
        const dataLines: string[] = [];
        for (const line of block.split("\n")) {
          if (line === "" || line.startsWith(":")) continue;
          const colon = line.indexOf(":");
          const field = colon === -1 ? line : line.slice(0, colon);
          let value = colon === -1 ? "" : line.slice(colon + 1);
          if (value.startsWith(" ")) value = value.slice(1);
          if (field === "id") event.id = value;
          else if (field === "event") event.event = value;
          else if (field === "data") dataLines.push(value);
        }
        if (dataLines.length > 0) {
          event.data = dataLines.join("\n");
          events.push(event);
        }
      }
    }
  } catch {
    // close()로 연결을 끊으면 여기로 와요.
  }
}

async function waitFor(condition: () => boolean | Promise<boolean>) {
  const start = Date.now();
  while (Date.now() - start < TIMEOUT_MS) {
    if (await condition()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getStats(): Promise<Stats> {
  const res = await fetch(`${BASE_URL}/dev/stats`);
  return res.json();
}

async function send(target: Target, message: string): Promise<Notification> {
  const res = await fetch(`${BASE_URL}/notifications`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target, message }),
  });
  if (!res.ok) throw new Error(`POST /notifications → ${res.status}`); // 서버에서 에러가 나면 실패로 봐요.
  return res.json();
}

/** 이 연결이 notification을 이름(kind)과 id까지 맞게 받았나요? */
function received(conn: Connection, notification: Notification) {
  return conn.events.some((event) => {
    if (event.event !== notification.kind || event.id !== String(notification.id)) return false;
    try {
      return JSON.parse(event.data).message === notification.message;
    } catch {
      return false;
    }
  });
}

/** 받은 이벤트 id 목록 */
const ids = (conn: Connection) => conn.events.map((event) => Number(event.id));

// ─────────────────────────────────────────────────────────────

type Check = { todo: string; title: string; hint: string; run: () => Promise<boolean> };

const opened: Connection[] = [];
const closeAll = () => opened.splice(0).forEach((conn) => conn.close());

const checks: Check[] = [
  {
    todo: "TODO 1",
    title: "있는 수강생은 text/event-stream으로 연결되고, 없는 수강생은 404로 거절돼요",
    hint: "req.query.student로 findStudent()를 부르고, 없으면 res.status(404)로 응답한 뒤 return 했는지 확인하세요.",
    run: async () => {
      const ok = await connect("s1");
      const unknown = await connect("nobody");
      return (
        ok.res.status === 200 &&
        (ok.res.headers.get("content-type") ?? "").startsWith("text/event-stream") &&
        unknown.res.status === 404
      );
    },
  },
  {
    todo: "TODO 1",
    title: "연결하면 전체·반·수강생 색인에 모두 등록돼요",
    hint: "addToIndex()를 완성하고, clients.set()과 함께 byClass(반 id), byStudent(수강생 id)에 등록했는지 확인하세요.",
    run: async () => {
      const before = await getStats();
      await connect("s3");
      await connect("s3");
      return waitFor(async () => {
        const after = await getStats();
        return (
          after.connections === before.connections + 2 &&
          (after.classes["backend-1"] ?? 0) === (before.classes["backend-1"] ?? 0) + 2 &&
          (after.students["s3"] ?? 0) === (before.students["s3"] ?? 0) + 2
        );
      });
    },
  },
  {
    todo: "TODO 2",
    title: "전체 공지는 모두에게, 반 공지는 그 반에만, 개인 알림은 그 사람의 모든 탭에만 가요",
    hint: "deliver()에서 target.scope가 all이면 clients, class면 byClass.get(classId), student면 byStudent.get(studentId)의 연결에만 보냈는지 확인하세요. 아무도 연결하지 않은 반이나 수강생이면 get()이 undefined예요. 서버 터미널에 TypeError가 찍혔는지도 보세요.",
    run: async () => {
      closeAll();
      const s1a = await connect("s1");
      const s1b = await connect("s1"); // 김하늘이 탭 두 개
      const s2 = await connect("s2"); // 같은 반 이도윤
      const s3 = await connect("s3"); // 다른 반 박서연
      await sleep(200);
      const all = await send({ scope: "all" }, "[자동 확인] 전체 공지");
      const cls = await send({ scope: "class", classId: "frontend-1" }, "[자동 확인] 프론트엔드 1반 공지");
      const mine = await send({ scope: "student", studentId: "s1" }, "[자동 확인] 김하늘 개인 알림");
      const everyoneGotAll = await waitFor(() => [s1a, s1b, s2, s3].every((c) => received(c, all)));
      const classOk = await waitFor(() => [s1a, s1b, s2].every((c) => received(c, cls)));
      const personalOk = await waitFor(() => [s1a, s1b].every((c) => received(c, mine)));
      await sleep(300);
      const noLeak = !received(s3, cls) && !received(s2, mine) && !received(s3, mine);
      // 아무도 연결하지 않은 수강생(최민준)에게 보내도 서버에서 에러가 나지 않아야 해요.
      await send({ scope: "student", studentId: "s4" }, "[자동 확인] 연결이 없는 수강생에게");
      return everyoneGotAll && classOk && personalOk && noLeak;
    },
  },
  {
    todo: "TODO 3",
    title: "연결이 닫히면 모든 색인에서 지워지고, 빈 칸도 남지 않아요",
    hint: "res.on('close')에서 clients.delete()와 함께 removeFromIndex()로 byClass, byStudent에서도 뺐는지, Set이 비면 index.delete(key)로 칸을 지웠는지 확인하세요.",
    run: async () => {
      closeAll();
      await sleep(300); // 앞에서 연 연결이 정리될 시간을 줘요.
      // 브라우저 탭이 열려 있어도 되도록, 지금 상태(before)와 비교해요.
      const before = await getStats();
      const same = (stats: Stats, key: "classes" | "students", id: string) =>
        before[key][id] === undefined ? !(id in stats[key]) : stats[key][id] === before[key][id];
      await connect("s4");
      await connect("s4");
      const added = await waitFor(async () => (await getStats()).students["s4"] === (before.students["s4"] ?? 0) + 2);
      closeAll();
      const cleaned = await waitFor(async () => {
        const stats = await getStats();
        return (
          stats.connections === before.connections && same(stats, "students", "s4") && same(stats, "classes", "backend-1")
        );
      });
      return added && cleaned;
    },
  },
  {
    todo: "TODO 4",
    title: "재접속(Last-Event-ID)하면 놓친 알림 중 내가 받아야 하는 것만 순서대로 다시 와요",
    hint: "canReceive()를 완성하고, getNotificationsAfter(id)의 결과를 canReceive()로 걸러서 보냈는지 확인하세요. 헤더 값은 문자열이에요.",
    run: async () => {
      const other = await send({ scope: "class", classId: "backend-1" }, "[자동 확인] 백엔드 1반 공지");
      const cls = await send({ scope: "class", classId: "frontend-1" }, "[자동 확인] 프론트엔드 1반 공지");
      const notMine = await send({ scope: "student", studentId: "s2" }, "[자동 확인] 이도윤 개인 알림");
      const mine = await send({ scope: "student", studentId: "s1" }, "[자동 확인] 김하늘 개인 알림");
      const all = await send({ scope: "all" }, "[자동 확인] 전체 공지");
      const conn = await connect("s1", { "Last-Event-ID": String(other.id - 1) });
      const gotAll = await waitFor(() => received(conn, cls) && received(conn, mine) && received(conn, all));
      await sleep(300);
      const expected = [cls.id, mine.id, all.id].join(",");
      return gotAll && ids(conn).join(",") === expected && !received(conn, notMine);
    },
  },
];

async function main() {
  console.log(`\nSSE 실습 2 자동 확인 (${BASE_URL})\n`);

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
      ok = false; // 응답이 오지 않아 시간 초과된 경우 등
    }
    if (ok) {
      passed++;
      console.log(`✅ [${check.todo}] ${check.title}`);
    } else {
      console.log(`❌ [${check.todo}] ${check.title}`);
      console.log(`   💡 ${check.hint}`);
    }
  }

  closeAll();
  console.log(`\n결과: ${checks.length}개 중 ${passed}개 통과${passed === checks.length ? " 🎉" : ""}\n`);
  process.exit(passed === checks.length ? 0 : 1);
}

main();
