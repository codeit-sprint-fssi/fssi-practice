// 부트캠프 앱 API 서버 (실습 2)
//   npm run dev     서버 켜기 (http://localhost:4000)
//
// npm run dev는 --db-latency=2 옵션으로 서버를 켜요.
// 실제 서비스처럼 데이터베이스가 다른 컴퓨터에 있다고 보고, 쿼리마다 2ms를 기다렸다 보내요.
// 이 지연 없이 재 보고 싶으면 npm run start로 켜요.
import express from "express";
import { fileURLToPath } from "node:url";
import { getDashboardFromDb } from "./dashboard-query.js";
import { DB_LATENCY_MS } from "./db.js";
import { queryLog } from "./query-log.js";

const PORT = 4000;
const app = express();
app.set("etag", false);
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));
app.use(queryLog);

// 반 대시보드 (캐시 없음: 요청마다 데이터베이스에서 계산해요)
app.get("/api/classes/:slug/dashboard", async (req, res) => {
  const dashboard = await getDashboardFromDb(req.params.slug);
  if (!dashboard) return res.status(404).json({ error: "반을 찾을 수 없어요." });
  res.json(dashboard);
});

app.get("/dev/config", (_req, res) => {
  res.json({ dbLatencyMs: DB_LATENCY_MS });
});

app.listen(PORT, () => {
  console.log(`부트캠프 앱 서버(실습 2): http://localhost:${PORT}`);
  if (DB_LATENCY_MS > 0) console.log(`쿼리마다 ${DB_LATENCY_MS}ms를 기다렸다 보내요. (원격 데이터베이스 흉내)`);
});
