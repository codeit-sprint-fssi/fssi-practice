// ─────────────────────────────────────────────────────────────
// 실습 자동 확인 스크립트
//   Redis·PostgreSQL(docker compose up -d)과 서버(npm run dev)를 켜 둔 상태에서, 다른 터미널에서 실행하세요.
//   $ npm run check
//
// 확인 과정에서 frontend-1 반에 '과제 제출'이 몇 건 생기고, 첫 수강생의 프로필을 잠깐 바꿨다가 되돌려요.
// 마지막 확인에서는 Redis에 연결할 수 없는 서버를 4001번 포트에 하나 더 띄웠다가 꺼요.
// ─────────────────────────────────────────────────────────────
import { spawn } from "node:child_process";
import { createClient } from "redis";

const BASE_URL = "http://localhost:4000";
const BROKEN_URL = "http://localhost:4001";
const SLUG = "frontend-1";
const DASHBOARD_KEY = `dashboard:class:${SLUG}`;

type Dashboard = {
  class: { slug: string };
  assignments: { id: number; submittedCount: number }[];
  students: { id: number; name: string }[];
  generatedAt: string;
};
type Profile = { id: number; name: string; bio: string; classSlug: string };

const redis = createClient({ url: process.env.REDIS_URL ?? "redis://localhost:6379" });
redis.on("error", () => {});

async function call<T>(method: string, path: string, body?: unknown, base = BASE_URL) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  return { status: res.status, cache: res.headers.get("X-Cache"), data: (await res.json()) as T };
}
const getDashboard = (base = BASE_URL) => call<Dashboard>("GET", `/api/classes/${SLUG}/dashboard`, undefined, base);
const dbComputations = async () => (await call<{ dbComputations: number }>("GET", "/dev/stats")).data.dbComputations;

let first: Dashboard; // frontend-1 대시보드 (확인에 쓸 수강생과 과제를 여기서 골라요)

type Check = { todo: string; title: string; hint: string; run: () => Promise<boolean> };

const checks: Check[] = [
  {
    todo: "TODO 1",
    title: "대시보드를 두 번 요청하면 처음은 MISS, 두 번째는 HIT이고 데이터베이스 계산은 한 번만 해요",
    hint: "cacheGet()으로 먼저 찾고, 있으면 X-Cache: HIT로 바로 돌려줬는지 확인하세요. 없을 때만 getDashboardFromDb()를 부르고 cacheSet()으로 넣어요.",
    run: async () => {
      await redis.del(DASHBOARD_KEY);
      const before = await dbComputations();
      const a = await getDashboard();
      const b = await getDashboard();
      const after = await dbComputations();
      first = a.data;
      return a.cache === "MISS" && b.cache === "HIT" && after - before === 1 && a.data.generatedAt === b.data.generatedAt;
    },
  },
  {
    todo: "TODO 1",
    title: `캐시 키 ${DASHBOARD_KEY}에 대시보드가 JSON 문자열로 들어 있어요`,
    hint: "캐시 키는 keys.dashboard(slug)로 만들고, 값은 cacheSet()에 객체를 그대로 넘겨요(cacheSet이 JSON.stringify를 해요).",
    run: async () => {
      const value = await redis.get(DASHBOARD_KEY);
      return value !== null && (JSON.parse(value) as Dashboard).class?.slug === SLUG;
    },
  },
  {
    todo: "TODO 2",
    title: "대시보드 캐시에 TTL(만료 시간)이 붙어 있어요",
    hint: "DASHBOARD_TTL_SECONDS에 초 단위 숫자를 넣고, cacheSet()의 세 번째 인자로 넘겼는지 확인하세요. 정한 이유도 주석으로 남겨요.",
    run: async () => {
      const ttl = await redis.ttl(DASHBOARD_KEY);
      return ttl > 0;
    },
  },
  {
    todo: "TODO 3",
    title: "과제를 제출하면 바로 다음 대시보드 요청에서 제출 수가 바뀌어요",
    hint: "제출을 저장한 뒤 cacheDel(keys.dashboard(...))로 그 수강생이 속한 반의 대시보드 캐시를 지웠는지 확인하세요. 반 slug는 student.class.slug에 있어요.",
    run: async () => {
      await getDashboard(); // 캐시를 채워 둬요.
      const assignment = first.assignments[0];
      const before = (await getDashboard()).data.assignments.find((a) => a.id === assignment.id)!.submittedCount;
      const posted = await call("POST", "/api/submissions", { studentId: first.students[1].id, assignmentId: assignment.id });
      const next = await getDashboard();
      const after = next.data.assignments.find((a) => a.id === assignment.id)!.submittedCount;
      return posted.status === 201 && next.cache === "MISS" && after === before + 1;
    },
  },
  {
    todo: "TODO 4-1",
    title: "프로필을 고치면 캐시에도 바로 반영되어, 다음 조회가 HIT이고 새 값이에요 (Write-Through)",
    hint: "PUT /api/students/:id에서 데이터베이스를 바꾼 뒤 cacheSet(keys.student(id), profile, …)으로 바뀐 프로필을 캐시에 썼는지 확인하세요.",
    run: async () => {
      const id = first.students[0].id;
      await redis.del(`student:${id}`);
      const bio = `[자동 확인] ${Date.now()}`;
      const put = await call<Profile>("PUT", `/api/students/${id}`, { bio });
      const cachedRaw = await redis.get(`student:${id}`);
      const read = await call<Profile>("GET", `/api/students/${id}`);
      return (
        put.status === 200 &&
        cachedRaw !== null &&
        (JSON.parse(cachedRaw) as Profile).bio === bio &&
        read.cache === "HIT" &&
        read.data.bio === bio
      );
    },
  },
  {
    todo: "TODO 4-2",
    title: "이름을 고치면 반 대시보드에도 바로 새 이름이 보여요",
    hint: "이름은 대시보드의 수강생 목록에도 나와요. 프로필을 고친 뒤 cacheDel(keys.dashboard(profile.classSlug))도 했는지 확인하세요.",
    run: async () => {
      const student = first.students[0];
      await getDashboard(); // 캐시를 채워 둬요.
      if ((await getDashboard()).cache !== "HIT") return false; // 캐시가 있어야 이 확인이 의미가 있어요. (TODO 1)
      const newName = `${student.name}(확인)`;
      try {
        await call("PUT", `/api/students/${student.id}`, { name: newName });
        const next = await getDashboard();
        return next.data.students.some((s) => s.id === student.id && s.name === newName);
      } finally {
        await call("PUT", `/api/students/${student.id}`, { name: student.name, bio: "" }); // 되돌려요.
      }
    },
  },
  {
    todo: "TODO 5",
    title: "Redis에 연결할 수 없어도 대시보드·제출·프로필 API가 정상 응답해요 (느려도 괜찮아요)",
    hint: "cache.ts의 cacheGet/cacheSet/cacheDel에서 try/catch로 Redis 오류를 잡았는지 확인하세요. cacheGet은 오류가 나면 null을 돌려줘요.",
    run: async () => {
      // 아무도 쓰지 않는 포트(6390)를 Redis 주소로 줘서, Redis가 꺼진 상황을 만들어요.
      const child = spawn(process.execPath, ["--import", "tsx", "src/index.ts", "--port=4001"], {
        stdio: "ignore",
        env: { ...process.env, REDIS_URL: "redis://localhost:6390" },
      });
      try {
        let ready = false;
        for (let i = 0; i < 100 && !ready; i++) {
          await new Promise((r) => setTimeout(r, 100));
          ready = await fetch(`${BROKEN_URL}/dev/stats`).then((r) => r.ok, () => false);
        }
        if (!ready) return false;
        const student = first.students[2];
        const dashboard = await getDashboard(BROKEN_URL);
        const posted = await call("POST", "/api/submissions", { studentId: student.id, assignmentId: first.assignments[1].id }, BROKEN_URL);
        const put = await call("PUT", `/api/students/${student.id}`, { bio: "" }, BROKEN_URL);
        const read = await call("GET", `/api/students/${student.id}`, undefined, BROKEN_URL);
        return dashboard.status === 200 && posted.status === 201 && put.status === 200 && read.status === 200;
      } catch {
        return false;
      } finally {
        child.kill();
      }
    },
  },
];

async function main() {
  console.log(`\nRedis 실습 2 자동 확인 (${BASE_URL})\n`);

  const timer = setTimeout(() => {
    console.log("❌ Redis에 연결할 수 없어요. 03-01-redis 폴더에서 docker compose up -d로 Redis를 켰는지 확인하세요.\n");
    process.exit(1);
  }, 3000);
  await redis.connect();
  clearTimeout(timer);

  try {
    await fetch(`${BASE_URL}/dev/stats`);
  } catch {
    console.log("❌ 서버에 연결할 수 없어요. 먼저 다른 터미널에서 npm run dev로 서버를 켜 주세요.\n");
    process.exit(1);
  }

  let passed = 0;
  for (const check of checks) {
    let ok = false;
    try {
      ok = await check.run();
    } catch {
      ok = false;
    }
    if (ok) {
      passed++;
      console.log(`✅ [${check.todo}] ${check.title}`);
    } else {
      console.log(`❌ [${check.todo}] ${check.title}`);
      console.log(`   💡 ${check.hint}`);
    }
    if (check.todo === "TODO 1" && !first) break; // 대시보드를 못 받으면 나머지는 확인할 수 없어요.
  }

  await redis.close();
  console.log(`\n결과: ${checks.length}개 중 ${passed}개 통과${passed === checks.length ? " 🎉" : ""}\n`);
  process.exit(passed === checks.length ? 0 : 1);
}

main();
