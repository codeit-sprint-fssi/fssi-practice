// 부트캠프 앱 API 서버 (강의 예제)
//   npm run dev                       서버 켜기 (http://localhost:4000)
//   npm run dev -- --db-latency=2     쿼리마다 2ms를 더해 원격 데이터베이스를 흉내 내요.
//   npm run dev -- --quiet            SQL 로그 없이 요청마다 한 줄만 남겨요.
//
// 03-01과 달리 캐시(Redis)를 쓰지 않아요. 요청마다 데이터베이스에서 계산해요.
import express from "express";
import { getStudentSubmissions } from "../playground/student-submissions.js";
import { getTrackClasses } from "../playground/track-classes.js";
import { getDashboardFromDb } from "./dashboard-query.js";
import { DB_LATENCY_MS } from "./db.js";
import { queryLog } from "./query-log.js";

const PORT = 4000;
const app = express();
app.set("etag", false);
app.use(queryLog);

app.get("/api/classes/:slug/dashboard", async (req, res) => {
  const dashboard = await getDashboardFromDb(req.params.slug);
  if (!dashboard) return res.status(404).json({ error: "반을 찾을 수 없어요." });
  res.json(dashboard);
});

app.get("/api/students/:id/submissions", async (req, res) => {
  res.json(await getStudentSubmissions(Number(req.params.id)));
});

app.get("/api/tracks/:track/classes", async (req, res) => {
  res.json(await getTrackClasses(req.params.track));
});

app.listen(PORT, () => {
  console.log(`부트캠프 앱 서버(강의 예제): http://localhost:${PORT}`);
  if (DB_LATENCY_MS > 0) console.log(`쿼리마다 ${DB_LATENCY_MS}ms를 기다렸다 보내요. (원격 데이터베이스 흉내)`);
});
