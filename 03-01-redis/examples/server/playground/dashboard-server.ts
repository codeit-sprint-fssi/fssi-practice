// [4] 함께 실습: 반 대시보드 API에 Cache-Aside 적용하기
// 실행: npx tsx watch playground/dashboard-server.ts → http://localhost:4000/dashboard.html
// 완성 코드: src/dashboard-server.ts
//
// 지금은 요청마다 데이터베이스에서 대시보드를 계산해요. 교재를 따라 캐시를 붙여 보세요.
import express from "express";
import { fileURLToPath } from "node:url";
import { prisma } from "../src/db.js";
import { getDashboardFromDb } from "../src/dashboard-query.js";
import { connectRedis, redis } from "../src/redis.js";

const app = express();
// 같은 응답이 다시 나가면 Express가 304 Not Modified로 바꿔 보내는 기능(ETag)을 꺼요.
// 켜 두면 브라우저 캐시가 함께 동작해서, Redis 캐시의 동작을 보기 어려워요.
app.set("etag", false);
app.use(express.json());
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));

app.get("/api/classes/:slug/dashboard", async (req, res) => {
  const started = performance.now();
  const { slug } = req.params;

  const dashboard = await getDashboardFromDb(slug);
  if (!dashboard) {
    res.status(404).json({ error: `반을 찾을 수 없어요: ${slug}` });
    return;
  }

  const ms = Math.round(performance.now() - started);
  console.log(`[DB] ${slug} ${ms}ms`);
  res.set("X-Response-Time", `${ms}ms`);
  res.json(dashboard);
});

// 과제 제출 (화면의 "제출 예시 보내기" 버튼)
app.post("/api/submissions", async (req, res) => {
  const studentId = Number(req.body?.studentId);
  const assignmentId = Number(req.body?.assignmentId);
  const submission = await prisma.submission.create({ data: { studentId, assignmentId } });
  res.status(201).json(submission);
});

connectRedis();
app.listen(4000, () => {
  console.log("반 대시보드 서버: http://localhost:4000/dashboard.html");
});

// redis를 아직 쓰지 않아서 생기는 경고를 막아 둬요. 캐시 코드를 쓰면 이 줄은 지워도 돼요.
void redis;
