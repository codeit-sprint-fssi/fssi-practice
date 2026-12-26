// ─────────────────────────────────────────────────────────────
// 실습 1 자동 확인 스크립트
//   PostgreSQL(docker compose up -d)을 켜 둔 상태에서 실행하세요. 서버(npm run dev)는 켜 두지 않아도 돼요.
//   $ npm run check
//
// src/queries.ts의 함수를 직접 실행해서 결과가 맞는지 보고,
// 함수가 보낸 SQL을 EXPLAIN ANALYZE 해서 어떤 방법으로 찾았는지 확인해요.
// 데이터는 바꾸지 않아요.
// ─────────────────────────────────────────────────────────────
import { readdirSync, readFileSync, existsSync } from "node:fs";
import pg from "pg";
import { DATABASE_URL } from "../prisma.config.js";

process.argv.push("--quiet");
const { findStudentByEmail, getGradingQueue, getRecentSubmissions, SAMPLE } = await import("../src/queries.js");
const { measure } = await import("../src/query-log.js");
const { prisma } = await import("../src/db.js");

// submitted_at을 Prisma와 같은 기준(UTC)의 밀리초로 읽어요. (pg는 시간대 없는 시각을 이 컴퓨터의 시간대로 읽어서 어긋나요)
const EPOCH_MS = "(extract(epoch FROM submitted_at) * 1000)::bigint AS ms";

const MAX_MS = 5; // 실행 시간 기준 (넉넉하게 잡았어요. 고치기 전에는 보통 10ms가 넘어요)

const db = new pg.Client({ connectionString: DATABASE_URL });

type PlanNode = { "Node Type": string; "Relation Name"?: string; "Index Name"?: string; Plans?: PlanNode[] };
type Explained = { nodes: PlanNode[]; ms: number };

/** fn이 보낸 SQL을 모두 EXPLAIN ANALYZE 해서, 실행 계획의 노드를 펼친 목록과 실행 시간 합을 돌려줘요. */
async function explain(fn: () => Promise<unknown>): Promise<Explained> {
  await fn(); // 한 번 데워 두기
  const { queries } = await measure(fn);
  const nodes: PlanNode[] = [];
  let ms = 0;
  for (const q of queries) {
    const res = await db.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${q.sql}`, JSON.parse(q.params));
    const plan = res.rows[0]["QUERY PLAN"][0];
    ms += plan["Execution Time"];
    const walk = (n: PlanNode) => {
      nodes.push(n);
      n.Plans?.forEach(walk);
    };
    walk(plan.Plan);
  }
  return { nodes, ms };
}

const isIndexNode = (n: PlanNode) => /Index|Bitmap/.test(n["Node Type"]) && !!n["Index Name"];
const hasSeqScan = (p: Explained, table: string) => p.nodes.some((n) => /Seq Scan/.test(n["Node Type"]) && n["Relation Name"] === table);
const hasSort = (p: Explained) => p.nodes.some((n) => n["Node Type"].includes("Sort"));
const usedIndexes = (p: Explained) => p.nodes.filter(isIndexNode).map((n) => n["Index Name"]!);

async function indexDef(name: string): Promise<string> {
  const res = await db.query("SELECT indexdef FROM pg_indexes WHERE indexname = $1", [name]);
  return res.rows[0]?.indexdef ?? "";
}

/** 마이그레이션 파일(prisma/migrations/*\/migration.sql)에 이 인덱스를 만드는 문장이 있는지 봐요. */
function inMigrations(name: string): boolean {
  const dir = new URL("../prisma/migrations/", import.meta.url);
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .some((d) => {
      const file = new URL(`${d.name}/migration.sql`, dir);
      return existsSync(file) && readFileSync(file, "utf8").includes(`"${name}"`);
    });
}

function recordRows(when: "고치기 전" | "고친 뒤"): string[][] {
  const text = readFileSync(new URL("../RECORD.md", import.meta.url), "utf8");
  return text
    .split("\n")
    .filter((line) => /^\|\s*[123]\./.test(line) && line.includes(when))
    .map((line) => line.split("|").slice(1, -1).map((c) => c.trim()));
}
const filled = (rows: string[][]) => rows.length === 3 && rows.every((cells) => cells.every((c) => c !== "" && c !== "?"));

const found: Record<string, string[]> = {}; // 확인 2·3에서 쓴 인덱스 (확인 5에서 써요)

type Check = { todo: string; title: string; hint: string; run: () => Promise<string | boolean> };

const checks: Check[] = [
  {
    todo: "TODO 1",
    title: "RECORD.md에 세 쿼리의 '고치기 전' 실행 계획을 기록했어요",
    hint: "RECORD.md 표의 '고치기 전' 세 줄에서 ?를 모두 지우고 값을 채우세요. 값은 npm run explain -- recent | queue | email 출력에서 옮겨요.",
    run: async () => filled(recordRows("고치기 전")),
  },
  {
    todo: "TODO 2",
    title: "과제별 최근 제출: assignment_id로 시작하는 인덱스로 찾고, Sort 없이 20개를 돌려줘요",
    hint: "npm run explain -- recent에 Seq Scan이나 Sort가 남아 있는지 보세요. 같다(=) 조건 열과 정렬 열을 인덱스에 어떤 순서로 넣어야 Sort가 사라지는지 [4]-1·[4]-2를 다시 보세요.",
    run: async () => {
      const rows = await getRecentSubmissions(SAMPLE.assignmentId);
      const ref = await db.query(
        `SELECT ${EPOCH_MS} FROM submissions WHERE assignment_id = $1 ORDER BY submitted_at DESC LIMIT 20`,
        [SAMPLE.assignmentId],
      );
      const same = rows.length === 20 && rows.every((r, i) => r.submittedAt.getTime() === Number(ref.rows[i].ms));
      const p = await explain(() => getRecentSubmissions(SAMPLE.assignmentId));
      found.recent = usedIndexes(p);
      const defs = await Promise.all(found.recent.map(indexDef));
      const leading = defs.some((d) => /\(\s*assignment_id\s*,\s*submitted_at/.test(d));
      return same && leading && !hasSort(p) && !hasSeqScan(p, "submissions") && p.ms < MAX_MS ? `${p.ms.toFixed(2)}ms` : false;
    },
  },
  {
    todo: "TODO 3",
    title: "채점 대기열: score IS NULL 조건이 붙은 부분 인덱스로 찾고, Sort 없이 50개를 돌려줘요",
    hint: "부분 인덱스는 generator의 미리보기 기능을 켜야 선언할 수 있어요. 인덱스의 where 조건이 쿼리 조건(score IS NULL)과 같은지, 인덱스 열이 정렬 열과 맞는지 보세요. ([4]-4)",
    run: async () => {
      const rows = await getGradingQueue();
      const ref = await db.query(`SELECT ${EPOCH_MS} FROM submissions WHERE score IS NULL ORDER BY submitted_at LIMIT 50`);
      const ids = rows.map((r) => r.id);
      const nulls = await db.query("SELECT count(*)::int AS n FROM submissions WHERE id = ANY($1) AND score IS NULL", [ids]);
      const same =
        rows.length === 50 &&
        nulls.rows[0].n === 50 &&
        rows.every((r, i) => r.submittedAt.getTime() === Number(ref.rows[i].ms));
      const p = await explain(() => getGradingQueue());
      found.queue = usedIndexes(p);
      const defs = await Promise.all(found.queue.map(indexDef));
      const partial = defs.some((d) => /WHERE\s*\(?score IS NULL\)?/i.test(d));
      return same && partial && !hasSort(p) && !hasSeqScan(p, "submissions") && p.ms < MAX_MS ? `${p.ms.toFixed(2)}ms` : false;
    },
  },
  {
    todo: "TODO 4",
    title: "이메일 찾기: 대소문자·공백이 섞여도 찾고, students 표를 처음부터 읽지 않고 인덱스로 찾아요",
    hint: "npm run explain -- email의 Filter 줄에서 email 조건이 어떤 연산자로 바뀌었는지 보세요. 저장된 이메일이 모두 소문자라면, 입력을 어떻게 바꿔야 = 조건으로 찾을 수 있을까요? ([3]-7)",
    run: async () => {
      const a = await findStudentByEmail(SAMPLE.email);
      const b = await findStudentByEmail("STUDENT1@EXAMPLE.COM");
      const c = await findStudentByEmail("nobody@example.com");
      const ref = await db.query("SELECT id FROM students WHERE email = $1", [SAMPLE.email.trim().toLowerCase()]);
      const same = a?.id === ref.rows[0].id && b?.id === 1 && c === null;
      const p = await explain(() => findStudentByEmail(SAMPLE.email));
      return same && !hasSeqScan(p, "students") && usedIndexes(p).length > 0 && p.ms < MAX_MS ? `${p.ms.toFixed(2)}ms` : false;
    },
  },
  {
    todo: "TODO 2·3",
    title: "두 인덱스를 schema.prisma에 선언하고 마이그레이션 파일로 반영했어요",
    hint: "psql에서 CREATE INDEX로 직접 만든 인덱스는 마이그레이션 기록에 남지 않아요. 직접 만든 인덱스는 DROP INDEX로 지우고, schema.prisma에 선언한 뒤 npx prisma migrate dev --name 이름 으로 반영하세요.",
    run: async () => {
      const names = [...(found.recent ?? []), ...(found.queue ?? [])].filter((n) => n.startsWith("submissions_") && n !== "submissions_pkey");
      return names.length >= 2 && names.every(inMigrations);
    },
  },
  {
    todo: "TODO 5",
    title: "RECORD.md에 '고친 뒤' 실행 계획과 쿼리마다 바뀐 점 한 문장을 기록했어요",
    hint: "고친 뒤 npm run explain을 다시 실행해서 '고친 뒤' 세 줄을 채우고, 아래 '무엇이 바뀌었나요?'의 ?도 한 문장으로 바꾸세요.",
    run: async () => {
      const text = readFileSync(new URL("../RECORD.md", import.meta.url), "utf8");
      const sentences = text.split("\n").filter((l) => /^[123]\.\s.+:/.test(l));
      const written = sentences.length === 3 && sentences.every((l) => {
        const answer = l.slice(l.indexOf(":") + 1).trim();
        return answer !== "" && answer !== "?";
      });
      return filled(recordRows("고친 뒤")) && written;
    },
  },
];

async function main() {
  console.log(`\n데이터베이스 성능 실습 1 자동 확인\n`);
  try {
    await db.connect();
    await db.query("SELECT 1 FROM submissions LIMIT 1");
  } catch {
    console.log("❌ 데이터베이스에 연결할 수 없거나 표가 없어요. docker compose up -d로 PostgreSQL을 켜고 npm run db:setup을 실행했는지 확인하세요.\n");
    process.exit(1);
  }

  let passed = 0;
  for (const check of checks) {
    let result: string | boolean = false;
    try {
      result = await check.run();
    } catch {
      result = false;
    }
    if (result) {
      passed++;
      console.log(`✅ [${check.todo}] ${check.title}${typeof result === "string" ? ` (실행 시간 ${result})` : ""}`);
    } else {
      console.log(`❌ [${check.todo}] ${check.title}`);
      console.log(`   💡 ${check.hint}`);
    }
  }

  await db.end();
  await prisma.$disconnect();
  console.log(`\n결과: ${checks.length}개 중 ${passed}개 통과${passed === checks.length ? " 🎉" : ""}\n`);
  process.exit(passed === checks.length ? 0 : 1);
}

main();
