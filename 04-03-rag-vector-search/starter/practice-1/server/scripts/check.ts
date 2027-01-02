// ─────────────────────────────────────────────────────────────
// 실습 1 자동 확인 스크립트
//   PostgreSQL(docker compose up -d)을 켜 두고, npm run db:setup과 npm run ingest를 먼저 실행하세요.
//   $ npm run check
//   서버(npm run dev)는 켜 두지 않아도 돼요. API 키가 필요 없고 요금이 들지 않아요.
//   데이터베이스는 읽기만 해요.
// ─────────────────────────────────────────────────────────────
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { chunkParagraph } from "../src/chunking.js";
import { loadCorpus, loadEvalSet } from "../src/corpus.js";
import { prisma } from "../src/db.js";
import { cosineSimilarity, embed, EMBEDDING_DIM, embedOne } from "../src/embedding.js";
import { evaluate } from "../src/evaluate.js";
import { vectorSearch, type SearchHit } from "../src/search.js";

let failed = 0;
function check(name: string, ok: boolean, hint?: string) {
  console.log(`${ok ? "✅" : "❌"} ${name}`);
  if (!ok) {
    failed++;
    if (hint) console.log(`   → ${hint}`);
  }
}
async function safely<T>(fn: () => Promise<T>): Promise<T | Error> {
  try {
    const result = await fn();
    return result ?? new Error("결과가 undefined예요. 함수가 끝나는 곳에서 값을 돌려주는지(return) 확인하세요.");
  } catch (e) {
    return e as Error;
  }
}
const parseVector = (text: string) => text.slice(1, -1).split(",").map(Number);

console.log("임베딩 모델을 불러오는 중이에요...\n");
await embedOne("준비");

// ── 준비 ──
const documentCount = await prisma.document.count();
check(`운영 문서 ${documentCount}개가 documents 표에 있어요`, documentCount === 42, "npm run db:setup을 실행하세요.");

// ── TODO 1: 청크를 임베딩해 저장하기 ──
console.log("\n[TODO 1] 청크 임베딩과 저장");
const expectedChunks = loadCorpus().reduce((n, d) => n + chunkParagraph(d).length, 0);
const [stats] = await prisma.$queryRaw<{ chunks: bigint; embedded: bigint; dims: number | null }[]>`
  SELECT count(*) AS chunks, count(embedding) AS embedded, max(vector_dims(embedding)) AS dims FROM document_chunks`;
const chunks = Number(stats.chunks);
const embedded = Number(stats.embedded);
check(`청크 ${chunks}개가 저장되어 있어요 (기대: ${expectedChunks}개)`, chunks === expectedChunks, chunks === 0 ? "TODO 1을 풀고 npm run ingest를 실행하세요." : "npm run ingest를 다시 실행해 보세요. 문서마다 예전 청크를 지우고 새로 넣는지 확인하세요.");
check(`모든 청크에 임베딩이 있어요 (${embedded}/${chunks})`, chunks > 0 && embedded === chunks, "INSERT에 embedding 열과 ${toSql(vectors[i])}::vector 값을 넣었는지 확인하세요.");
check(`벡터가 ${EMBEDDING_DIM}차원이에요 (저장된 값: ${stats.dims ?? "없음"})`, stats.dims === EMBEDDING_DIM);

// 저장된 벡터가 그 청크의 content를 임베딩한 것인지, 청크와 벡터의 짝이 맞는지 몇 개만 골라 확인해요.
const samples = await prisma.$queryRaw<{ content: string; embedding: string }[]>`
  SELECT content, embedding::text AS embedding FROM document_chunks WHERE embedding IS NOT NULL ORDER BY id LIMIT 3 OFFSET 40`;
if (samples.length) {
  const fresh = await embed(samples.map((s) => s.content));
  // 여러 글을 한 번에 임베딩하면 길이를 맞추느라 숫자가 아주 조금 달라져요. 그래서 "자기 content와 가장 가깝고 0.95 이상"인지 봐요.
  const same = samples.every((s, i) => {
    const sims = fresh.map((f) => cosineSimilarity(parseVector(s.embedding), f));
    return sims[i] > 0.95 && sims.every((x, j) => j === i || x < sims[i]);
  });
  check("저장된 벡터가 같은 행의 content를 임베딩한 값이에요", same, "vectors[i]가 chunks[i]와 같은 순서인지, content를 그대로 임베딩했는지 확인하세요.");
}

// ── TODO 2: 벡터 검색 ──
console.log("\n[TODO 2] 벡터 검색");
const QUESTION = "수업에 못 나가면 어떻게 되나요?";
const hits = await safely(() => vectorSearch(QUESTION, 5));
if (hits instanceof Error) {
  check("vectorSearch가 실행돼요", false, hits.message);
} else {
  check(`결과가 5개예요 (${hits.length}개)`, hits.length === 5, "LIMIT ${k}를 넣었는지 확인하세요.");
  const sorted = hits.every((h, i) => i === 0 || hits[i - 1].score >= h.score);
  const inRange = hits.every((h) => h.score > 0 && h.score <= 1.0001);
  // 점수가 작은 순서라면 두 가지 중 하나예요. 거리를 점수로 돌려줬거나(순서는 맞음), DESC로 정렬했거나(순서가 거꾸로).
  const ascending = hits.length > 1 && hits[0].score < hits[hits.length - 1].score;
  check(
    "점수(유사도)가 0~1 사이이고 큰 순서예요",
    sorted && inRange,
    !inRange
      ? "점수는 유사도 = 1 - 거리예요. 0~1 사이인지 확인하세요."
      : ascending
        ? "점수가 작은 순서예요. score에 거리(<=>)를 그대로 넣었다면 1 - 거리로 바꾸고, ORDER BY에 DESC를 붙였다면 지우세요. (거리는 작을수록 가까워요)"
        : "ORDER BY c.embedding <=> ... (거리가 작은 순서)로 정렬하세요.",
  );

  // 모든 청크와 직접 비교한 정답과 같은지 확인해요.
  const all = await prisma.$queryRaw<{ id: number; embedding: string }[]>`SELECT id, embedding::text AS embedding FROM document_chunks WHERE embedding IS NOT NULL`;
  const q = await embedOne(QUESTION);
  const exact = all
    .map((r) => ({ id: r.id, s: cosineSimilarity(q, parseVector(r.embedding)) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 5)
    .map((r) => r.id);
  check("모든 청크와 직접 비교한 상위 5개와 같아요", JSON.stringify(exact) === JSON.stringify(hits.map((h: SearchHit) => h.chunkId)), "질문을 embedOne으로 임베딩했는지, 거리 연산자가 <=>(코사인)인지 확인하세요.");
  const related = hits.some((h: SearchHit) => h.refs.some((r) => ["규정 제7조", "규정 제8조", "규정 제9조"].includes(r)));
  check(`"${QUESTION}"에 결석 관련 규정이 상위 5개 안에 있어요`, related);

  const report = await evaluate(loadEvalSet().questions, (qq) => vectorSearch(qq, 5), 5);
  const top1 = report.rows.filter((r) => r.rank === 1).length;
  console.log(`   평가용 질문 세트: 1위 적중 ${top1}/${report.total} · 상위 5개 적중 ${report.hits}/${report.total}`);
  check("평가용 질문 세트의 상위 5개 적중이 27개 이상이에요", report.hits >= 27);
}

// ── TODO 3: HNSW 인덱스 ──
console.log("\n[TODO 3] HNSW 인덱스");
const indexes = await prisma.$queryRaw<{ indexname: string; indexdef: string }[]>`
  SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'document_chunks' AND indexdef ILIKE '%using hnsw%'`;
const cosine = indexes.find((i) => /vector_cosine_ops/i.test(i.indexdef));
check(
  "document_chunks.embedding에 vector_cosine_ops HNSW 인덱스가 있어요",
  Boolean(cosine),
  indexes.length ? `HNSW 인덱스는 있지만 거리 종류가 달라요: ${indexes[0].indexdef}\n     검색은 <=>(코사인 거리)로 하니 vector_cosine_ops로 만들어야 해요.` : "prisma/migrations에 인덱스 마이그레이션을 만들고 npx prisma migrate deploy를 실행하세요.",
);
const migrationsDir = new URL("../prisma/migrations/", import.meta.url);
const inMigration = existsSync(migrationsDir) && readdirSync(migrationsDir, { withFileTypes: true }).some((d) => d.isDirectory() && /using\s+hnsw/i.test(readFileSync(new URL(`${d.name}/migration.sql`, migrationsDir), "utf8")));
check("인덱스가 마이그레이션 파일에 들어 있어요", inMigration, "psql에서 직접 만든 인덱스는 다른 사람의 데이터베이스에는 생기지 않아요. 마이그레이션 SQL에 적으세요.");

// vectorSearch의 SQL이 인덱스를 쓸 수 있는 모양인지 봐요. HNSW 인덱스는 ORDER BY <거리 연산식> (작은 순서) LIMIT k 모양일 때만 쓰여요.
// ORDER BY score DESC처럼 유사도로 정렬하면 결과는 같아도 인덱스를 쓰지 못해요.
const searchSource = readFileSync(new URL("../src/search.ts", import.meta.url), "utf8")
  .split("\n")
  .filter((line) => !line.trim().startsWith("//")) // 주석 속 예시는 빼요.
  .join("\n");
const orderBy = searchSource.match(/ORDER BY\s+([^\n`]*)/i)?.[1]?.trim() ?? "";
check(
  "vectorSearch의 ORDER BY가 인덱스를 쓸 수 있는 모양이에요 (ORDER BY 임베딩 <=> 질문 벡터)",
  /^(\w+\.)?embedding\s*<=>\s*\$\{[^}]+\}(::vector)?\s*(ASC)?\s*$/i.test(orderBy),
  !orderBy ? "TODO 2의 vectorSearch를 작성하면 확인해요." : `지금: ORDER BY ${orderBy}\n     DESC를 붙이거나, 유사도(1 - 거리)나 별칭(score)으로 정렬하면 인덱스를 쓰지 못해요. ORDER BY c.embedding <=> \${v}::vector로 쓰세요.`,
);

const v = `[${(await embedOne(QUESTION)).join(",")}]`;
const plan = await prisma.$transaction(async (tx) => {
  await tx.$executeRawUnsafe("SET LOCAL enable_seqscan = off");
  return tx.$queryRawUnsafe<{ "QUERY PLAN": string }[]>(`EXPLAIN SELECT id FROM document_chunks ORDER BY embedding <=> '${v}'::vector LIMIT 5`);
});
const usesIndex = plan.some((r) => cosine && /Index Scan/.test(r["QUERY PLAN"]) && r["QUERY PLAN"].includes(cosine.indexname));
check("전체 훑기를 끄면 실행 계획이 HNSW 인덱스를 써요 (npm run explain -- --no-seqscan)", usesIndex);

// ── TODO 4: 비교 기록 ──
console.log("\n[TODO 4] 비교 기록");
const notes = readFileSync(new URL("../notes.md", import.meta.url), "utf8");
const blanks = (notes.match(/\(여기에 적기\)/g) ?? []).length;
check(`notes.md의 빈칸을 모두 채웠어요 (남은 빈칸 ${blanks}개)`, blanks === 0, "notes.md에서 (여기에 적기)를 찾아 채우세요.");

console.log(failed ? `\n${failed}개 항목을 다시 확인하세요.` : "\n🎉 모든 항목을 통과했어요!");
await prisma.$disconnect();
process.exit(failed ? 1 : 0);
