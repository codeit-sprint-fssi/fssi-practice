// 실습 1 서버: 검색 도구 화면(public/search.html)과 API
// 실행: npm run dev → http://localhost:4000
import express from "express";
import { loadEvalSet } from "./corpus.js";
import { prisma } from "./db.js";
import { embedOne } from "./embedding.js";
import { evaluate } from "./evaluate.js";
import { vectorSearch } from "./search.js";

const app = express();
app.use(express.json());
app.get("/", (_req, res) => res.redirect("/search.html"));
app.use(express.static("public"));

app.get("/api/search/config", (_req, res) => res.json({ methods: ["vector"], chat: false, track: false }));

// 질문 하나를 검색해요.
app.get("/api/search", async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  if (!q) return void res.status(400).json({ error: "검색어를 입력하세요." });
  const k = Math.min(Number(req.query.k ?? 5) || 5, 20);
  const started = performance.now();
  const hits = await vectorSearch(q, k);
  res.json({ method: "vector", hits, ms: Math.round(performance.now() - started) });
});

// 평가용 질문 세트로 적중률을 재요.
app.get("/api/eval", async (_req, res) => {
  const { questions } = loadEvalSet();
  res.json(await evaluate(questions, (q) => vectorSearch(q, 5), 5));
});

// 저장된 청크 수, 임베딩이 들어 있는 청크 수, 벡터 차원
app.get("/api/chunks/stats", async (_req, res) => {
  const [row] = await prisma.$queryRaw<{ chunks: bigint; embedded: bigint; dims: number | null }[]>`
    SELECT count(*) AS chunks, count(embedding) AS embedded, max(vector_dims(embedding)) AS dims FROM document_chunks`;
  res.json({ chunks: Number(row.chunks), embedded: Number(row.embedded), dims: row.dims });
});

app.use((err: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(err.status && err.status < 500 ? err.status : 500).json({ error: err.message });
});

app.listen(4000, async (error) => {
  // Express 5는 포트를 열지 못한 오류(예: 다른 서버가 4000번을 쓰는 중)를 여기로 넘겨요. 던져서 서버를 멈춰요.
  if (error) throw error;
  console.log("검색 도구: http://localhost:4000/search.html");
  // 첫 검색이 느리지 않도록 임베딩 모델을 미리 불러 둬요.
  const started = performance.now();
  await embedOne("준비");
  console.log(`임베딩 모델을 불러왔어요. (${((performance.now() - started) / 1000).toFixed(1)}초)`);
});
