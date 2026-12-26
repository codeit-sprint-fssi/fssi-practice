// ─────────────────────────────────────────────────────────────
// 실습 2 자동 확인 스크립트
//   PostgreSQL(docker compose up -d)을 켜 둔 상태에서 실행하세요. 서버(npm run dev)는 켜 두지 않아도 돼요.
//   $ npm run check
//
// src/dashboard-query.ts의 getDashboardFromDb()를 직접 실행해서
//   - 결과가 고치기 전(scripts/reference-dashboard.ts)과 같은지
//   - 과제·수강생 수가 늘어도 쿼리 수가 그대로인지
// 를 확인해요. 이를 위해 check-tmp-로 시작하는 작은 반 3개를 잠깐 만들었다가 지워요.
// 서버와 같은 조건이 되도록 쿼리마다 2ms를 더해서 재요.
// ─────────────────────────────────────────────────────────────
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import pg from "pg";
import { DATABASE_URL } from "../prisma.config.js";

process.argv.push("--quiet", "--db-latency=2");
const { getDashboardFromDb } = await import("../src/dashboard-query.js");
const { referenceDashboard } = await import("./reference-dashboard.js");
const { measure } = await import("../src/query-log.js");
const { prisma } = await import("../src/db.js");

const SLUG = "frontend-1";
const MAX_QUERIES = 5;
const MAX_MS = 150; // 쿼리마다 2ms 지연을 더한 상태의 전체 시간 기준 (넉넉하게 잡았어요. 고치기 전에는 300ms 안팎이에요)
const MAX_ROWS = 20_000; // submissions 표에서 읽는 행 수 기준 (frontend-1 반의 제출은 약 1,800건이에요)

// 확인용 작은 반: [반 이름, 수강생 수, 과제 수]
const TMP: [string, number, number][] = [
  ["check-tmp-a", 3, 2],
  ["check-tmp-b", 6, 2], // a보다 수강생만 많아요.
  ["check-tmp-c", 3, 5], // a보다 과제만 많아요.
];

const db = new pg.Client({ connectionString: DATABASE_URL });

async function removeTmp() {
  const ids = "SELECT id FROM classes WHERE slug LIKE 'check-tmp-%'";
  await db.query(`DELETE FROM submissions WHERE student_id IN (SELECT id FROM students WHERE class_id IN (${ids}))`);
  await db.query(`DELETE FROM students WHERE class_id IN (${ids})`);
  await db.query(`DELETE FROM assignments WHERE class_id IN (${ids})`);
  await db.query("DELETE FROM classes WHERE slug LIKE 'check-tmp-%'");
}

/** 작은 반을 만들어요. 첫 과제에만 제출이 있고, 제출이 없는 수강생과 과제도 있어요. */
async function createTmp() {
  for (const [slug, studentCount, assignmentCount] of TMP) {
    const c = await db.query("INSERT INTO classes (slug, name) VALUES ($1, $2) RETURNING id", [slug, `확인용 ${slug}`]);
    const classId = c.rows[0].id;
    const students = [];
    for (let i = 1; i <= studentCount; i++) {
      const r = await db.query("INSERT INTO students (name, email, class_id) VALUES ($1, $2, $3) RETURNING id", [`확인${i}`, `${slug}-${i}@check.local`, classId]);
      students.push(r.rows[0].id);
    }
    const assignments = [];
    for (let i = 1; i <= assignmentCount; i++) {
      const r = await db.query("INSERT INTO assignments (title, due_at, class_id) VALUES ($1, now() + $2 * interval '1 day', $3) RETURNING id", [`확인 과제 ${i}`, i, classId]);
      assignments.push(r.rows[0].id);
    }
    const ins = "INSERT INTO submissions (assignment_id, student_id, score, submitted_at) VALUES ($1, $2, $3, now() - $4 * interval '1 hour')";
    await db.query(ins, [assignments[0], students[0], 80, 3]);
    await db.query(ins, [assignments[0], students[0], null, 1]); // 채점 전 제출 (평균에서 빠져요)
    await db.query(ins, [assignments[0], students[1], 95, 2]);
  }
}

/** 계산한 시각(generatedAt)은 매번 달라서 빼고 비교해요. */
const strip = (d: object | null) => {
  if (!d) return d;
  const { generatedAt: _ignored, ...rest } = d as Record<string, unknown>;
  return rest;
};

type PlanNode = { "Relation Name"?: string; "Actual Rows": number; "Actual Loops": number; "Rows Removed by Filter"?: number; Plans?: PlanNode[] };

/** 쿼리들을 EXPLAIN ANALYZE 해서 submissions 표에서 읽은 행 수(돌려준 행과 읽고 버린 행)를 더해요. */
async function submissionRowsRead(queries: { sql: string; params: string }[]): Promise<number> {
  let total = 0;
  const walk = (n: PlanNode) => {
    if (n["Relation Name"] === "submissions") {
      total += (n["Actual Rows"] + (n["Rows Removed by Filter"] ?? 0)) * n["Actual Loops"];
    }
    n.Plans?.forEach(walk);
  };
  for (const q of queries) {
    const res = await db.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${q.sql}`, JSON.parse(q.params));
    walk(res.rows[0]["QUERY PLAN"][0].Plan);
  }
  return Math.round(total);
}

const results: Record<string, { mine: any; ref: any; queries: number; ms: number }> = {};

async function run(slug: string) {
  const ref = strip(await referenceDashboard(slug));
  const m = await measure(() => getDashboardFromDb(slug));
  results[slug] = { mine: strip(m.result), ref, queries: m.queries.length, ms: m.totalMs };
}

function recordSection(title: string): string {
  const text = readFileSync(new URL("../RECORD.md", import.meta.url), "utf8");
  const start = text.indexOf(`## ${title}`);
  if (start < 0) return "";
  const next = text.indexOf("\n## ", start + 3);
  return text.slice(start, next < 0 ? undefined : next);
}
const tableFilled = (section: string) => {
  const rows = section.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| 항목") && !l.startsWith("|---"));
  return rows.length > 0 && rows.every((l) => {
    const value = l.split("|").slice(1, -1)[1]?.trim();
    return !!value && value !== "?";
  });
};

type Check = { todo: string; title: string; hint: string; run: () => Promise<string | boolean> };

const checks: Check[] = [
  {
    todo: "TODO 1",
    title: "RECORD.md에 '고치기 전' 쿼리 수, 시간, 반복되는 쿼리 두 가지를 기록했어요",
    hint: "서버 터미널의 쿼리 로그에서 같은 모양의 SQL이 값만 바뀌어 반복되는 곳을 찾아, RECORD.md '고치기 전' 표의 ?를 모두 채우세요.",
    run: async () => tableFilled(recordSection("고치기 전")),
  },
  {
    todo: "TODO 2",
    title: "과제별 통계가 고치기 전과 같고, 과제가 늘어도 쿼리 수가 그대로예요",
    hint: "과제마다 aggregate를 부르는 반복문을 groupBy 한 번으로 바꿨는지 보세요. 결과가 다르다면 제출이 없는 과제(0, null)와 과제 순서(마감일 순)를 확인하세요.",
    run: async () => {
      const same = Object.values(results).every((r) => isDeepStrictEqual(r.mine?.assignments, r.ref?.assignments));
      const a = results["check-tmp-a"].queries, c = results["check-tmp-c"].queries;
      return same && a === c ? `과제 2개 → ${a}번, 과제 5개 → ${c}번` : false;
    },
  },
  {
    todo: "TODO 3",
    title: "수강생별 통계가 고치기 전과 같고, 수강생이 늘어도 쿼리 수가 그대로예요",
    hint: "수강생마다 aggregate를 부르는 반복문을 한 번의 쿼리로 바꿨는지 보세요. 결과가 다르다면 제출이 없는 수강생(0, null)과 수강생 순서(id 순)를 확인하세요.",
    run: async () => {
      const same = Object.values(results).every((r) => isDeepStrictEqual(r.mine?.students, r.ref?.students) && r.mine?.studentCount === r.ref?.studentCount && isDeepStrictEqual(r.mine?.class, r.ref?.class));
      const a = results["check-tmp-a"].queries, b = results["check-tmp-b"].queries;
      return same && a === b ? `수강생 3명 → ${a}번, 6명 → ${b}번` : false;
    },
  },
  {
    todo: "TODO 2·3",
    title: `${SLUG} 대시보드: 쿼리 ${MAX_QUERIES}번 이하, 이 반의 제출만 읽고, ${MAX_MS}ms 안에 끝나요 (쿼리마다 2ms 지연 포함)`,
    hint: "쿼리 수는 줄었는데 이 확인만 실패한다면, 터미널의 쿼리 로그에서 Prisma가 보낸 SQL을 보세요. 이 반의 데이터만 읽는지, 제출 표 전체를 묶어 세는지 확인하세요. ([6]-5)",
    run: async () => {
      const times = [];
      let queries: { sql: string; params: string }[] = [];
      for (let i = 0; i < 3; i++) {
        const m = await measure(() => getDashboardFromDb(SLUG));
        times.push(m.totalMs);
        queries = m.queries;
      }
      const ms = times.sort((x, y) => x - y)[1];
      const rows = await submissionRowsRead(queries);
      const ok = queries.length <= MAX_QUERIES && rows <= MAX_ROWS && ms <= MAX_MS;
      return ok ? `쿼리 ${queries.length}번, 제출 ${rows.toLocaleString()}행 읽음, ${Math.round(ms)}ms` : false;
    },
  },
  {
    todo: "TODO 4",
    title: "RECORD.md에 '고친 뒤' 기록과 정리 질문의 답을 썼어요",
    hint: "고친 뒤 대시보드를 다시 불러와 '고친 뒤' 표를 채우고, 맨 아래 정리 질문의 ?를 한두 문장으로 바꾸세요.",
    run: async () => {
      // 정리 질문 아래 마지막 줄이 ? 그대로면 아직 쓰지 않은 거예요.
      const lines = recordSection("정리 질문").split("\n").map((l) => l.trim()).filter(Boolean);
      const answer = lines[lines.length - 1];
      return tableFilled(recordSection("고친 뒤")) && lines.length > 2 && answer !== "?";
    },
  },
];

async function main() {
  console.log(`\n데이터베이스 성능 실습 2 자동 확인\n`);
  try {
    await db.connect();
    await db.query("SELECT 1 FROM submissions LIMIT 1");
  } catch {
    console.log("❌ 데이터베이스에 연결할 수 없거나 표가 없어요. docker compose up -d로 PostgreSQL을 켜고 npm run db:setup을 실행했는지 확인하세요.\n");
    process.exit(1);
  }

  let passed = 0;
  try {
    await removeTmp();
    await createTmp();
    await getDashboardFromDb(SLUG).catch(() => null); // 한 번 데워 두기
    for (const slug of [SLUG, ...TMP.map((t) => t[0])]) {
      try {
        await run(slug);
      } catch (err) {
        console.log(`⚠️  ${slug} 대시보드를 계산하다 오류가 났어요: ${(err as Error).message}`);
        results[slug] = { mine: null, ref: null, queries: -1, ms: 0 };
      }
    }
    for (const check of checks) {
      let result: string | boolean = false;
      try {
        result = await check.run();
      } catch {
        result = false;
      }
      if (result) {
        passed++;
        console.log(`✅ [${check.todo}] ${check.title}${typeof result === "string" ? ` (${result})` : ""}`);
      } else {
        console.log(`❌ [${check.todo}] ${check.title}`);
        console.log(`   💡 ${check.hint}`);
      }
    }
  } finally {
    await removeTmp();
    await db.end();
    await prisma.$disconnect();
  }
  console.log(`\n결과: ${checks.length}개 중 ${passed}개 통과${passed === checks.length ? " 🎉" : ""}\n`);
  process.exit(passed === checks.length ? 0 : 1);
}

main();
