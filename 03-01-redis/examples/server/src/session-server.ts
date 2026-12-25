// [8] 강의 예제: 로그인 세션을 어디에 저장할까?
//
// 실행 방법 (터미널을 두 개 열어 서버 두 대를 켜요)
//   npm run session:memory:a   # 4001번 포트, 세션을 서버 메모리에 저장
//   npm run session:memory:b   # 4002번 포트, 세션을 서버 메모리에 저장
//   npm run session:redis:a    # 4001번 포트, 세션을 Redis에 저장
//   npm run session:redis:b    # 4002번 포트, 세션을 Redis에 저장
//   npm run session:lb         # 4000번 포트, 요청을 4001과 4002에 번갈아 보내는 로드 밸런서
//
// 로그인은 실습용이라 비밀번호 없이 예시 수강생 중 한 명을 고르는 방식이에요.
import express from "express";
import session from "express-session";
import { RedisStore } from "connect-redis";
import { connectRedis, redis } from "./redis.js";

const arg = (name: string) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const PORT = Number(arg("port") ?? 4001);
const STORE = arg("store") === "redis" ? "redis" : "memory";

// [02-02: Server-Sent Events와 실시간 패턴] 실습과 같은 예시 수강생이에요.
const STUDENTS = [
  { id: "s1", name: "김하늘", classId: "frontend-1" },
  { id: "s2", name: "이도윤", classId: "frontend-1" },
  { id: "s3", name: "박서연", classId: "backend-1" },
  { id: "s4", name: "최민준", classId: "backend-1" },
];

// 세션에 저장할 데이터의 타입
declare module "express-session" {
  interface SessionData {
    user?: { id: string; name: string; classId: string };
    loginAt?: string;
    views?: number;
  }
}

const app = express();
app.use(express.urlencoded({ extended: false }));

let store: session.Store | undefined; // undefined면 express-session의 기본 저장소(MemoryStore)를 써요.
if (STORE === "redis") {
  connectRedis();
  store = new RedisStore({ client: redis, prefix: "sess:" });
}

app.use(
  session({
    store,
    name: "bootcamp.sid", // 세션 ID를 담는 쿠키 이름
    secret: "fssi-redis-lecture-secret", // 쿠키 서명용 비밀값 (실제 서비스에서는 환경 변수로 관리해요)
    resave: false,
    saveUninitialized: false, // 로그인하기 전에는 세션을 만들지 않아요.
    rolling: true, // 요청이 올 때마다 만료 시간을 다시 30분으로 늘려요.
    cookie: {
      maxAge: 30 * 60 * 1000, // 30분
      httpOnly: true, // JavaScript(document.cookie)로 읽을 수 없게
      sameSite: "lax", // 다른 사이트에서 보내는 POST 요청에는 쿠키를 붙이지 않게
      secure: false, // HTTPS에서만 보내기. 로컬 실습은 HTTP라서 false로 둬요.
    },
  }),
);

const page = (body: string) => `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>세션 예제 :${PORT}</title>
<style>
  body { font-family: -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; max-width: 560px; margin: 40px auto; color: #1f2328; }
  .server { padding: 10px 14px; border-radius: 8px; color: #fff; background: ${PORT === 4001 ? "#2b2f8f" : "#9a3412"}; }
  .box { border: 1px solid #e3e5e8; border-radius: 8px; padding: 14px 16px; margin-top: 16px; }
  button { font-size: 14px; padding: 6px 12px; margin: 4px 4px 0 0; cursor: pointer; }
  code { background: #f6f7f9; padding: 1px 5px; border-radius: 4px; }
</style></head><body>
<div class="server"><b>서버 ${PORT}</b> · 세션 저장소: <b>${STORE === "redis" ? "Redis" : "서버 메모리"}</b></div>
${body}
</body></html>`;

app.get("/", (req, res) => {
  const s = req.session;
  if (s.user) {
    s.views = (s.views ?? 0) + 1;
    res.send(
      page(`<div class="box">
        <p>✅ <b>${s.user.name}</b>(${s.user.classId}) 수강생으로 로그인되어 있어요.</p>
        <p>로그인 시각: ${new Date(s.loginAt!).toLocaleTimeString("ko-KR")} · 이 세션으로 본 횟수: ${s.views}번</p>
        <p>세션 ID: <code>${req.sessionID}</code></p>
        <form method="post" action="/logout"><button>로그아웃</button></form>
      </div>`),
    );
    return;
  }
  res.send(
    page(`<div class="box">
      <p>🔒 로그인되어 있지 않아요. 예시 수강생을 골라 로그인하세요.</p>
      <form method="post" action="/login">
        ${STUDENTS.map((st) => `<button name="studentId" value="${st.id}">${st.name}</button>`).join("")}
      </form>
    </div>`),
  );
});

app.post("/login", (req, res, next) => {
  const student = STUDENTS.find((st) => st.id === req.body.studentId);
  if (!student) {
    res.status(400).send(page(`<p>알 수 없는 수강생이에요.</p><a href="/">돌아가기</a>`));
    return;
  }
  // 로그인할 때는 세션 ID를 새로 발급해요. (로그인 전 세션 ID를 그대로 쓰면 세션 고정 공격에 약해요)
  req.session.regenerate(async (err) => {
    if (err) return next(err);
    req.session.user = student;
    req.session.loginAt = new Date().toISOString();
    req.session.views = 0;
    if (STORE === "redis") {
      // 이 수강생의 세션 ID를 모아 두면, 나중에 한 번에 강제 로그아웃할 수 있어요.
      await redis.sAdd(`user-sessions:${student.id}`, req.sessionID).catch(() => {});
    }
    console.log(`[${PORT}] 로그인: ${student.name} (세션 ID ${req.sessionID.slice(0, 8)}…)`);
    res.redirect("/");
  });
});

app.post("/logout", (req, res, next) => {
  const name = req.session.user?.name;
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie("bootcamp.sid");
    console.log(`[${PORT}] 로그아웃: ${name ?? "(로그인 안 됨)"}`);
    res.redirect("/");
  });
});

// 강제 로그아웃: 한 수강생의 모든 세션을 지워요. (Redis 저장소일 때만)
// 예: curl -X POST http://localhost:4001/admin/logout-all/s1
app.post("/admin/logout-all/:studentId", async (req, res) => {
  if (STORE !== "redis") {
    res.status(400).json({ error: "Redis 저장소에서만 쓸 수 있어요" });
    return;
  }
  const setKey = `user-sessions:${req.params.studentId}`;
  const sessionIds = await redis.sMembers(setKey);
  const keys = sessionIds.map((id) => `sess:${id}`);
  const deleted = keys.length > 0 ? await redis.del(keys) : 0;
  await redis.del(setKey);
  console.log(`[${PORT}] 강제 로그아웃: ${req.params.studentId}, 세션 ${deleted}개 삭제`);
  res.json({ studentId: req.params.studentId, deletedSessions: deleted });
});

app.listen(PORT, () => {
  console.log(`세션 예제 서버: http://localhost:${PORT}  [세션 저장소: ${STORE === "redis" ? "Redis" : "서버 메모리"}]`);
});
