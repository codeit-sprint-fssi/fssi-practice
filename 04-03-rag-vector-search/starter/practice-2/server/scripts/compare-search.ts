// 검색 방법별 적중률 비교 (개발 도구)
// 실행: npm run compare           (1위를 놓친 질문까지 보려면 npm run compare -- --detail)
//
// 지금 document_chunks 표에 들어 있는 청크로, 평가용 질문 30개를 네 가지 방법으로 검색해 비교해요.
// 먼저 npm run ingest로 청크를 넣어 두세요.
import { loadEvalSet } from "../src/corpus.js";
import { prisma } from "../src/db.js";
import { evaluate, percent } from "../src/evaluate.js";
import { hybridSearch, keywordSearch, rerankSearch, vectorSearch, type SearchHit } from "../src/search.js";

const { questions } = loadEvalSet();
const detail = process.argv.includes("--detail");

const methods: [string, (q: string) => Promise<SearchHit[]>][] = [
  ["벡터", (q) => vectorSearch(q, 5)],
  ["키워드", (q) => keywordSearch(q, 5)],
  ["하이브리드(RRF)", (q) => hybridSearch(q, 5)],
  ["하이브리드 + 리랭크", (q) => rerankSearch(q, 5)],
];

console.log("방법\t1위 적중\t상위 3개\t상위 5개\t질문당 시간");
for (const [name, search] of methods) {
  try {
    await search("워밍업"); // 모델을 미리 불러 둬요. (시간 재기에서 빼려고)
  } catch (e) {
    console.log(`${name}\t(아직 잴 수 없어요: ${(e as Error).message})`); // 아직 풀지 않은 TODO는 건너뛰어요.
    continue;
  }
  const started = performance.now();
  const report = await evaluate(questions, search, 5);
  const ms = Math.round((performance.now() - started) / questions.length);
  const at = (k: number) => {
    const hits = report.rows.filter((r) => r.rank !== null && r.rank <= k).length;
    return `${percent(hits / report.total)} (${hits})`;
  };
  console.log(`${name}\t${at(1)}\t${at(3)}\t${at(5)}\t${ms}ms`);
  if (detail) for (const r of report.rows) if (r.rank !== 1) console.log(`   ${r.rank ? `${r.rank}위` : "  ✗"}  [${r.type}] ${r.question}  → ${r.top.join(" | ")}`);
}
await prisma.$disconnect();
