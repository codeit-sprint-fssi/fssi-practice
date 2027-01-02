// 벡터 검색의 실행 계획 보기 ([3])
// 실행: npm run explain -- "질문"                 (PostgreSQL이 고른 계획)
//       npm run explain -- "질문" --no-seqscan    (전체 훑기를 끄고, 인덱스를 쓸 수 있는지 확인)
//
// 실행 계획에는 질문 벡터(숫자 1024개)가 그대로 찍혀서 '[…]'로 줄여서 보여 줘요.
import { prisma } from "../src/db.js";
import { embedOne, toSql } from "../src/embedding.js";

const question = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "수업에 세 번 못 나가면 어떻게 돼요?";
const noSeqscan = process.argv.includes("--no-seqscan");
const v = toSql(await embedOne(question));

const lines = await prisma.$transaction(async (tx) => {
  // SET LOCAL은 이 트랜잭션 안에서만 적용돼요. 다른 연결에는 영향이 없어요.
  if (noSeqscan) await tx.$executeRawUnsafe("SET LOCAL enable_seqscan = off");
  return tx.$queryRawUnsafe<{ "QUERY PLAN": string }[]>(
    `EXPLAIN (ANALYZE, BUFFERS OFF)
     SELECT id, refs FROM document_chunks
     ORDER BY embedding <=> '${v}'::vector
     LIMIT 5`,
  );
});

console.log(`질문: ${question}${noSeqscan ? "  (enable_seqscan = off)" : ""}\n`);
for (const { "QUERY PLAN": line } of lines) console.log(line.replace(/'\[[^\]]*\]'/g, "'[…]'"));
await prisma.$disconnect();
