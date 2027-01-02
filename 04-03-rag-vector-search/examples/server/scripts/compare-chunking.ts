// 👀 [5] 강사 시연: 청킹 방법에 따라 검색 적중률이 어떻게 달라질까요?
// 실행: npx tsx scripts/compare-chunking.ts        (질문별 결과까지 보려면 --detail)
//
// 같은 운영 문서를 다섯 가지 방법으로 나누고, 같은 평가용 질문 30개로 벡터 검색(상위 5개) 적중률을 비교해요.
// 데이터베이스 없이 메모리에서 모든 청크와 거리를 재요. (정확한 검색)
import { chunkByStructure, chunkFixed, chunkParagraph, type Chunk } from "../src/chunking.js";
import { loadCorpus, loadEvalSet } from "../src/corpus.js";
import { cosineSimilarity } from "../src/embedding.js";
import { evaluate, percent } from "../src/evaluate.js";
import { cachedEmbed } from "./lib/cached-embed.js";

const docs = loadCorpus();
const { questions } = loadEvalSet();
const detail = process.argv.includes("--detail");

const methods: [string, (d: (typeof docs)[number]) => Chunk[]][] = [
  ["고정 길이 300자", (d) => chunkFixed(d, 300)],
  ["고정 길이 300자 + 겹침 100자", (d) => chunkFixed(d, 300, 100)],
  ["단락", chunkParagraph],
  ["문서 구조", (d) => chunkByStructure(d, false)],
  ["문서 구조 + 상위 제목 경로", (d) => chunkByStructure(d, true)],
];

const questionVectors = await cachedEmbed(questions.map((q) => q.question));
const byQuestion = new Map(questions.map((q, i) => [q.question, questionVectors[i]]));

console.log("방법\t청크 수\t평균 길이\t1위 적중\t상위 3개\t상위 5개");
for (const [name, chunker] of methods) {
  const chunks = docs.flatMap(chunker);
  const vectors = await cachedEmbed(chunks.map((c) => c.content));
  const search = async (q: string) =>
    chunks
      .map((c, i) => ({ refs: c.refs, score: cosineSimilarity(byQuestion.get(q)!, vectors[i]) }))
      .sort((a, b) => b.score - a.score);
  const report = await evaluate(questions, search, 5);
  const at = (k: number) => {
    const hits = report.rows.filter((r) => r.rank !== null && r.rank <= k).length;
    return `${percent(hits / report.total)} (${hits})`;
  };
  const avg = Math.round(chunks.reduce((s, c) => s + c.content.length, 0) / chunks.length);
  console.log(`${name}\t${chunks.length}\t${avg}자\t${at(1)}\t${at(3)}\t${at(5)}`);
  if (detail) for (const r of report.rows) console.log(`   ${r.rank ? `${r.rank}위` : "  ✗"}  [${r.type}] ${r.question}  → ${r.top.join(" | ")}`);
}
