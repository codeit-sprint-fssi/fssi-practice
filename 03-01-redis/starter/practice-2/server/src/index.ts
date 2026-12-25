// 부트캠프 앱 API 서버 (실습 2)
import express from "express";
import { fileURLToPath } from "node:url";
import { getDbComputations } from "./dashboard-query.js";
import { connectRedis, redis, REDIS_URL } from "./redis.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { studentsRouter } from "./routes/students.js";
import { submissionsRouter } from "./routes/submissions.js";

const PORT = Number(process.argv.find((a) => a.startsWith("--port="))?.split("=")[1] ?? 4000);

const app = express();
// 같은 응답이 다시 나가면 Express가 304 Not Modified로 바꿔 보내는 기능(ETag)을 꺼요.
// 켜 두면 브라우저 캐시가 함께 동작해서, Redis 캐시의 동작을 보기 어려워요.
app.set("etag", false);
app.use(express.json());
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));

// 요청마다 캐시 결과와 걸린 시간을 로그로 남겨요.
app.use((req, res, next) => {
  const started = performance.now();
  res.on("finish", () => {
    if (!req.path.startsWith("/api/")) return;
    const cache = res.get("X-Cache") ?? "-";
    console.log(`${req.method} ${req.path} ${res.statusCode} [${cache}] ${Math.round(performance.now() - started)}ms`);
  });
  next();
});

app.use(dashboardRouter);
app.use(submissionsRouter);
app.use(studentsRouter);

// ── 개발용: 화면의 개발 도구와 자동 확인 스크립트에서 써요 ──────────────
app.get("/dev/stats", (_req, res) => {
  res.json({ redis: redis.isReady ? "connected" : "disconnected", redisUrl: REDIS_URL, dbComputations: getDbComputations() });
});

connectRedis();
app.listen(PORT, () => {
  console.log(`부트캠프 앱 서버: http://localhost:${PORT}`);
});
