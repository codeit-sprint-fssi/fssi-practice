// 부트캠프 앱 API 서버 (실습 1)
//   npm run dev     서버 켜기 (http://localhost:4000)
import express from "express";
import { fileURLToPath } from "node:url";
import { findStudentByEmail, getGradingQueue, getRecentSubmissions } from "./queries.js";
import { queryLog } from "./query-log.js";

const PORT = 4000;
const app = express();
app.set("etag", false);
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));
app.use(queryLog);

// 1. 과제별 최근 제출 20개
app.get("/api/assignments/:id/submissions/recent", async (req, res) => {
  res.json(await getRecentSubmissions(Number(req.params.id)));
});

// 2. 채점 대기열
app.get("/api/grading-queue", async (_req, res) => {
  res.json(await getGradingQueue());
});

// 3. 이메일로 수강생 찾기
app.get("/api/students/by-email", async (req, res) => {
  const student = await findStudentByEmail(String(req.query.email ?? ""));
  if (!student) return res.status(404).json({ error: "수강생을 찾을 수 없어요." });
  res.json(student);
});

app.listen(PORT, () => {
  console.log(`부트캠프 앱 서버(실습 1): http://localhost:${PORT}`);
});
