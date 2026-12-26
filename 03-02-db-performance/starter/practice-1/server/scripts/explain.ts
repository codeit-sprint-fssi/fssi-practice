// ─────────────────────────────────────────────────────────────
// 실행 계획 보기
//   $ npm run explain -- recent    1. 과제별 최근 제출 20개
//   $ npm run explain -- queue     2. 채점 대기열
//   $ npm run explain -- email     3. 이메일로 수강생 찾기
//
// 함수를 실제로 실행해서 Prisma가 보낸 SQL을 받아 적고,
// 같은 SQL을 같은 값으로 EXPLAIN ANALYZE 해서 실행 계획을 보여 줘요.
// (psql에 SQL을 복사해 붙이고 $1, $2를 값으로 바꾸는 일을 대신 해 줘요)
// ─────────────────────────────────────────────────────────────
import pg from "pg";
import { DATABASE_URL } from "../prisma.config.js";

process.argv.push("--quiet"); // SQL 로그는 찍지 않아요. (아래에서 따로 보여 줘요)
const { findStudentByEmail, getGradingQueue, getRecentSubmissions, SAMPLE } = await import("../src/queries.js");
const { measure } = await import("../src/query-log.js");
const { prisma } = await import("../src/db.js");

const TARGETS: Record<string, { title: string; run: () => Promise<unknown> }> = {
  recent: { title: `1. 과제별 최근 제출 20개 (과제 id ${SAMPLE.assignmentId})`, run: () => getRecentSubmissions(SAMPLE.assignmentId) },
  queue: { title: "2. 채점 대기열 (채점 전 제출, 오래 기다린 순 50개)", run: () => getGradingQueue() },
  email: { title: `3. 이메일로 수강생 찾기 ("${SAMPLE.email}")`, run: () => findStudentByEmail(SAMPLE.email) },
};

const name = process.argv[2];
const target = TARGETS[name];
if (!target) {
  console.log("어떤 쿼리의 실행 계획을 볼지 정해 주세요: npm run explain -- recent | queue | email");
  process.exit(1);
}

await target.run(); // 처음 한 번은 연결을 맺고 데이터를 메모리로 읽느라 느려서, 한 번 실행해 둬요.
const { queries } = await measure(target.run);

const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();
console.log(`\n${target.title}`);
for (const q of queries) {
  console.log(`\nSQL: ${q.sql}\n값:  ${q.params}\n`);
  const result = await client.query(`EXPLAIN ANALYZE ${q.sql}`, JSON.parse(q.params));
  for (const row of result.rows) console.log(row["QUERY PLAN"]);
}
console.log();
await client.end();
await prisma.$disconnect();
