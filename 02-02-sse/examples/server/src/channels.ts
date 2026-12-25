// [7] 채널과 사용자별 알림 + 쿠키로 누구인지 알아내기
//   실행: npm run channels → 화면은 http://localhost:4100/channels.html (API 서버는 4000번)
//   화면과 API의 출처(포트)가 달라서, 쿠키를 보내려면 withCredentials와 CORS 설정이 함께 필요해요.
import cors from "cors";
import express, { type Request, type Response } from "express";

type Student = { id: string; name: string; classId: string };
type Target = { scope: "all" } | { scope: "class"; classId: string } | { scope: "student"; studentId: string };
type StoredEvent = { id: number; name: "notice" | "personal"; target: Target; message: string; createdAt: string };

const API_PORT = 4000;
const PAGE_PORT = 4100;
const PAGE_ORIGIN = `http://localhost:${PAGE_PORT}`;

const STUDENTS: Student[] = [
  { id: "s1", name: "김하늘", classId: "frontend-1" },
  { id: "s2", name: "이도윤", classId: "frontend-1" },
  { id: "s3", name: "박서연", classId: "backend-1" },
  { id: "s4", name: "최민준", classId: "backend-1" },
];
const findStudent = (id: unknown) => STUDENTS.find((student) => student.id === id);

// ── 연결 색인 ────────────────────────────────────────────────
// 전체, 반(채널), 수강생(사용자)마다 열린 연결을 모아 둬요. 한 수강생이 탭을 여러 개 열 수 있어서 Set이에요.
const allClients = new Set<Response>();
const byClass = new Map<string, Set<Response>>();
const byStudent = new Map<string, Set<Response>>();

function addTo(index: Map<string, Set<Response>>, key: string, res: Response) {
  if (!index.has(key)) index.set(key, new Set());
  index.get(key)!.add(res);
}
function removeFrom(index: Map<string, Set<Response>>, key: string, res: Response) {
  const set = index.get(key);
  if (!set) return;
  set.delete(res);
  if (set.size === 0) index.delete(key); // 빈 Set이 남지 않게 지워요.
}

// ── 이벤트 이력 (이어받기용) ───────────────────────────────────
// id는 채널과 상관없이 하나의 일련번호예요. 그래야 Last-Event-ID 하나로 "어디까지 받았는지" 알 수 있어요.
const history: StoredEvent[] = [];

function canReceive(event: StoredEvent, student: Student) {
  if (event.target.scope === "all") return true;
  if (event.target.scope === "class") return event.target.classId === student.classId;
  return event.target.studentId === student.id;
}

function write(res: Response, event: StoredEvent) {
  const data = { id: event.id, target: event.target, message: event.message, createdAt: event.createdAt };
  res.write(`id: ${event.id}\nevent: ${event.name}\ndata: ${JSON.stringify(data)}\n\n`);
}

// ── 서버 ─────────────────────────────────────────────────────
let allowCredentials = true; // 시연 도구로 끄고 켜요.

const app = express();
// 요청마다 지금 설정으로 CORS 헤더를 붙여요. credentials: true면 Access-Control-Allow-Credentials: true가 붙어요.
app.use(cors((_req, callback) => callback(null, { origin: PAGE_ORIGIN, credentials: allowCredentials })));
app.use(express.json());

/** 요청의 Cookie 헤더에서 이름이 name인 값을 꺼내요. */
function readCookie(req: Request, name: string) {
  const pairs = (req.get("Cookie") ?? "").split(";").map((part) => part.trim().split("="));
  return pairs.find(([key]) => key === name)?.[1];
}

// 로그인 흉내: 고른 수강생 id를 쿠키에 담아요. 실제 서비스라면 서버가 만든 세션 id를 담아요.
app.post("/login", (req, res) => {
  const student = findStudent(req.body?.studentId);
  if (!student) {
    res.status(400).json({ error: "없는 수강생이에요." });
    return;
  }
  res.cookie("studentId", student.id, { httpOnly: true, sameSite: "lax" });
  console.log(`[로그인] ${student.name} → 쿠키 studentId=${student.id}`);
  res.json({ ok: true, student });
});

app.post("/logout", (_req, res) => {
  res.clearCookie("studentId");
  res.json({ ok: true });
});

app.get("/events", (req, res) => {
  console.log(`[요청] GET ${req.originalUrl}  (Cookie 헤더: ${req.get("Cookie") ? "있음" : "없음"})`);

  // 누구인지는 쿠키로 알아내요. 비교용으로 ?token= 쿼리스트링도 받아요(이 방식의 문제는 교재 [7] 참고).
  const student = findStudent(readCookie(req, "studentId") ?? req.query.token);
  if (!student) {
    console.log("[SSE] 누구인지 알 수 없음 → 401");
    res.status(401).json({ error: "로그인이 필요해요." });
    return;
  }

  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders();

  // 이 연결을 전체·반·수강생 색인에 모두 등록해요.
  allClients.add(res);
  addTo(byClass, student.classId, res);
  addTo(byStudent, student.id, res);
  console.log(`[SSE] ${student.name}(${student.classId}) 연결됨 · 전체 ${allClients.size}개`);

  // 이어받기: 이 수강생이 받아야 하는 이벤트만 골라서 다시 보내요.
  const lastEventId = Number(req.get("Last-Event-ID"));
  if (Number.isInteger(lastEventId)) {
    const missed = history.filter((event) => event.id > lastEventId && canReceive(event, student));
    missed.forEach((event) => write(res, event));
    console.log(`[SSE] ${student.name} Last-Event-ID ${lastEventId} → 놓친 이벤트 ${missed.length}개`);
  }

  // 연결이 닫히면 등록했던 모든 색인에서 지워요.
  res.on("close", () => {
    allClients.delete(res);
    removeFrom(byClass, student.classId, res);
    removeFrom(byStudent, student.id, res);
    console.log(`[SSE] ${student.name} 연결 종료 · 전체 ${allClients.size}개`);
  });
});

// 대상에 맞는 연결을 골라 보내요.
app.post("/send", (req, res) => {
  const target: Target = req.body?.target;
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!target || !message) {
    res.status(400).json({ error: "대상과 내용을 입력해 주세요." });
    return;
  }

  const event: StoredEvent = {
    id: history.length + 1,
    name: target.scope === "student" ? "personal" : "notice",
    target,
    message,
    createdAt: new Date().toISOString(),
  };
  history.push(event);

  const receivers =
    target.scope === "all"
      ? allClients
      : target.scope === "class"
        ? (byClass.get(target.classId) ?? new Set<Response>())
        : (byStudent.get(target.studentId) ?? new Set<Response>());
  receivers.forEach((client) => write(client, event));
  console.log(`[SSE] #${event.id} ${event.name} (${JSON.stringify(target)}) → ${receivers.size}개 연결에 전송`);
  res.status(201).json(event);
});

// ── 시연용 개발 도구 ──────────────────────────────────────────
app.get("/dev/stats", (_req, res) => {
  const count = (index: Map<string, Set<Response>>) =>
    Object.fromEntries([...index].map(([key, set]) => [key, set.size]));
  res.json({ connections: allClients.size, classes: count(byClass), students: count(byStudent) });
});

app.post("/dev/cors-credentials", (req, res) => {
  allowCredentials = Boolean(req.body?.on);
  console.log(`[DEV] CORS credentials 허용 ${allowCredentials ? "켬" : "끔"}`);
  res.json({ allowCredentials });
});

app.listen(API_PORT, () => {
  console.log(`채널 예제 API 서버 실행 중: http://localhost:${API_PORT}`);
});

// 화면은 다른 포트(출처)에서 보내요.
const page = express();
page.use(express.static("public"));
page.listen(PAGE_PORT, () => {
  console.log(`채널 예제 화면: ${PAGE_ORIGIN}/channels.html`);
});
