// [8] 함께 실습: 세션 저장소를 Redis로 바꾸기
// 실행 (터미널 두 개)
//   npx tsx watch playground/session-server.ts --port=4001
//   npx tsx watch playground/session-server.ts --port=4002
// 완성 코드: src/session-server.ts (--store=redis)
//
// 지금은 express-session의 기본 저장소(서버 메모리)를 써요. 교재를 따라 Redis 저장소로 바꿔 보세요.
import express from "express";
import session from "express-session";

const PORT = Number(process.argv.find((a) => a.startsWith("--port="))?.split("=")[1] ?? 4001);

const STUDENTS = [
  { id: "s1", name: "김하늘", classId: "frontend-1" },
  { id: "s2", name: "이도윤", classId: "frontend-1" },
  { id: "s3", name: "박서연", classId: "backend-1" },
  { id: "s4", name: "최민준", classId: "backend-1" },
];

declare module "express-session" {
  interface SessionData {
    user?: { id: string; name: string; classId: string };
  }
}

const app = express();
app.use(express.urlencoded({ extended: false }));

app.use(
  session({
    name: "bootcamp.sid",
    secret: "fssi-redis-lecture-secret",
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { maxAge: 30 * 60 * 1000, httpOnly: true, sameSite: "lax", secure: false },
  }),
);

app.get("/", (req, res) => {
  const user = req.session.user;
  const body = user
    ? `<p>✅ <b>${user.name}</b> 수강생으로 로그인되어 있어요.</p>
       <p>세션 ID: <code>${req.sessionID}</code></p>
       <form method="post" action="/logout"><button>로그아웃</button></form>`
    : `<p>🔒 로그인되어 있지 않아요.</p>
       <form method="post" action="/login">
         ${STUDENTS.map((s) => `<button name="studentId" value="${s.id}">${s.name}</button>`).join("")}
       </form>`;
  res.send(`<!doctype html><meta charset="utf-8"><title>세션 :${PORT}</title>
    <h2>서버 ${PORT}</h2>${body}`);
});

app.post("/login", (req, res, next) => {
  const student = STUDENTS.find((s) => s.id === req.body.studentId);
  if (!student) {
    res.status(400).send("알 수 없는 수강생이에요.");
    return;
  }
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.user = student;
    res.redirect("/");
  });
});

app.post("/logout", (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie("bootcamp.sid");
    res.redirect("/");
  });
});

app.listen(PORT, () => console.log(`세션 실습 서버: http://localhost:${PORT}`));
