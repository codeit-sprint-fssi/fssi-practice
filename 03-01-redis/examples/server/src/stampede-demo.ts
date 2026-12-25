// [5] 강의 예제: 캐시가 비어 있는 순간 요청이 몰리면? (캐시 스탬피드)
// 실행: npm run stampede
//
// 반 대시보드 캐시를 지운 직후, 같은 대시보드를 요청 20개가 동시에 읽어요.
// Cache-Aside는 캐시 미스면 각자 데이터베이스에서 계산하므로, 같은 계산이 20번 일어나요.
import { getDashboardFromDb } from "./dashboard-query.js";
import { prisma } from "./db.js";
import { redis } from "./redis.js";

const SLUG = "frontend-1";
const KEY = `dashboard:class:${SLUG}`;
const REQUESTS = 20;
let dbCalls = 0;

async function getDashboard() {
  const cached = await redis.get(KEY);
  if (cached !== null) return "HIT";
  dbCalls++;
  const dashboard = await getDashboardFromDb(SLUG);
  await redis.set(KEY, JSON.stringify(dashboard), { expiration: { type: "EX", value: 60 } });
  return "MISS";
}

async function run(title: string) {
  dbCalls = 0;
  const t0 = performance.now();
  const results = await Promise.all(
    Array.from({ length: REQUESTS }, async () => {
      const r = await getDashboard();
      return { r, ms: Math.round(performance.now() - t0) };
    }),
  );
  const times = results.map((x) => x.ms);
  console.log(`\n=== ${title} ===`);
  console.log(`요청 ${REQUESTS}개 → HIT ${results.filter((x) => x.r === "HIT").length}개, MISS ${results.filter((x) => x.r === "MISS").length}개`);
  console.log(`데이터베이스에서 대시보드를 계산한 횟수: ${dbCalls}번`);
  console.log(`가장 빠른 응답 ${Math.min(...times)}ms, 가장 느린 응답 ${Math.max(...times)}ms`);
}

await redis.connect();

// 비교용: 요청 하나만 있을 때 계산 시간
await redis.del(KEY);
dbCalls = 0;
let t = performance.now();
await getDashboard();
console.log(`요청 1개일 때 계산 시간: ${Math.round(performance.now() - t)}ms`);

await redis.del(KEY);
await run("캐시가 빈 순간 동시에 20개");
await run("캐시가 찬 뒤 동시에 20개");

await redis.close();
await prisma.$disconnect();
