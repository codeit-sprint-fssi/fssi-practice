// [4]·[5] 강의 예제: 반 대시보드 API에 Cache-Aside 적용하기
//
// 실행 방법 (모두 http://localhost:4000)
//   npm run dashboard              # [4] Cache-Aside (TTL 없음, 무효화 없음)
//   npm run dashboard:ttl          # [5] + TTL (기본 60초, TTL_SECONDS 환경 변수로 바꿀 수 있어요)
//   npm run dashboard:invalidate   # [5] + TTL + 과제를 제출하면 캐시 지우기
//   npm run dashboard:no-cache     # 캐시 없이 매번 데이터베이스에서 계산하기 (비교용)
import express from "express";
import { fileURLToPath } from "node:url";
import { prisma } from "./db.js";
import { getDashboardFromDb } from "./dashboard-query.js";
import { connectRedis, redis } from "./redis.js";

const args = process.argv.slice(2);
const MODE = args.includes("--no-cache")
  ? "no-cache"
  : args.includes("--invalidate")
    ? "invalidate"
    : args.includes("--ttl")
      ? "ttl"
      : "aside";
const TTL_SECONDS = Number(process.env.TTL_SECONDS ?? 60);
const PORT = Number(process.env.PORT ?? 4000);

const app = express();
// 같은 응답이 다시 나가면 Express가 304 Not Modified로 바꿔 보내는 기능(ETag)을 꺼요.
// 켜 두면 브라우저 캐시가 함께 동작해서, Redis 캐시의 동작을 보기 어려워요.
app.set("etag", false);
app.use(express.json());
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));

const dashboardKey = (slug: string) => `dashboard:class:${slug}`;

// 반 대시보드 조회
app.get("/api/classes/:slug/dashboard", async (req, res) => {
  const started = performance.now();
  const { slug } = req.params;
  const key = dashboardKey(slug);

  // 1. 캐시에서 먼저 찾아요.
  if (MODE !== "no-cache") {
    let cached: string | null = null;
    try {
      cached = await redis.get(key);
    } catch {
      // Redis에 문제가 있어도 에러로 끝내지 않고 데이터베이스로 가요.
      console.warn("⚠️  캐시 조회 실패 → 데이터베이스에서 계산해요");
    }
    if (cached !== null) {
      const ms = Math.round(performance.now() - started);
      console.log(`[HIT]  ${key} ${ms}ms`);
      res.set("X-Cache", "HIT").set("X-Response-Time", `${ms}ms`);
      res.json(JSON.parse(cached));
      return;
    }
  }

  // 2. 캐시에 없으면 데이터베이스에서 계산해요. (느려요)
  const dashboard = await getDashboardFromDb(slug);
  if (!dashboard) {
    res.status(404).json({ error: `반을 찾을 수 없어요: ${slug}` });
    return;
  }

  // 3. 계산한 결과를 캐시에 넣어 두고 돌려줘요.
  if (MODE !== "no-cache") {
    try {
      if (MODE === "aside") {
        await redis.set(key, JSON.stringify(dashboard));
      } else {
        await redis.set(key, JSON.stringify(dashboard), {
          expiration: { type: "EX", value: TTL_SECONDS },
        });
      }
    } catch {
      console.warn("⚠️  캐시 저장 실패 → 결과만 돌려줘요");
    }
  }

  const ms = Math.round(performance.now() - started);
  console.log(`[MISS] ${key} ${ms}ms`);
  res.set("X-Cache", MODE === "no-cache" ? "OFF" : "MISS").set("X-Response-Time", `${ms}ms`);
  res.json(dashboard);
});

// 과제 제출 (원본 데이터가 바뀌는 요청)
app.post("/api/submissions", async (req, res) => {
  const studentId = Number(req.body?.studentId);
  const assignmentId = Number(req.body?.assignmentId);
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: { class: true },
  });
  if (!student || !Number.isInteger(assignmentId)) {
    res.status(400).json({ error: "studentId와 assignmentId를 확인하세요" });
    return;
  }

  // 데이터베이스를 먼저 바꿔요.
  const submission = await prisma.submission.create({
    data: { studentId, assignmentId },
  });
  console.log(`과제 제출: ${student.name}(${student.class.slug}) → 과제 ${assignmentId}`);

  // 그다음 이 제출 때문에 내용이 바뀌는 캐시를 지워요.
  if (MODE === "invalidate") {
    try {
      await redis.del(dashboardKey(student.class.slug));
      console.log(`캐시 무효화: ${dashboardKey(student.class.slug)}`);
    } catch {
      console.warn("⚠️  캐시 무효화 실패");
    }
  }

  res.status(201).json(submission);
});

connectRedis();
app.listen(PORT, () => {
  const desc = {
    "no-cache": "캐시 없음",
    aside: "Cache-Aside (TTL 없음, 무효화 없음)",
    ttl: `Cache-Aside + TTL ${TTL_SECONDS}초`,
    invalidate: `Cache-Aside + TTL ${TTL_SECONDS}초 + 제출 시 무효화`,
  }[MODE];
  console.log(`반 대시보드 서버: http://localhost:${PORT}/dashboard.html  [${desc}]`);
});
