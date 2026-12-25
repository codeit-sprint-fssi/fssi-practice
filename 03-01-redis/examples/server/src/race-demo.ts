// [5] 강의 예제: 캐시를 지우는 순서가 왜 중요할까?
// 실행: npm run race
//
// 수강생 1의 자기소개(bio)를 바꾸는 "쓰기"와, 같은 수강생을 읽는 "읽기"가 거의 동시에 일어나는 상황을 재현해요.
// 데이터베이스 쓰기가 1초 걸린다고 가정하고(일부러 기다려요), 쓰기 도중 0.3초에 읽기 요청이 들어와요.
import { prisma } from "./db.js";
import { redis } from "./redis.js";

const STUDENT_ID = 1;
const KEY = `student:${STUDENT_ID}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let t0 = 0;
const log = (who: string, msg: string) =>
  console.log(`${String(Math.round(performance.now() - t0)).padStart(5)}ms  ${who.padEnd(4)} ${msg}`);

// Cache-Aside로 읽기
async function read() {
  const cached = await redis.get(KEY);
  if (cached !== null) {
    log("읽기", `캐시 HIT → bio="${JSON.parse(cached).bio}"`);
    return;
  }
  const s = await prisma.student.findUniqueOrThrow({ where: { id: STUDENT_ID } });
  log("읽기", `캐시 MISS → DB에서 bio="${s.bio}" 읽음`);
  await redis.set(KEY, JSON.stringify({ id: s.id, name: s.name, bio: s.bio }));
  log("읽기", `읽은 값을 캐시에 저장`);
}

async function slowDbUpdate(bio: string) {
  await sleep(1000); // 데이터베이스 쓰기가 1초 걸린다고 가정해요.
  await prisma.student.update({ where: { id: STUDENT_ID }, data: { bio } });
  log("쓰기", `DB에 bio="${bio}" 저장 완료`);
}

async function scenario(title: string, write: () => Promise<void>) {
  // 준비: DB와 캐시 모두 "이전 소개"
  await prisma.student.update({ where: { id: STUDENT_ID }, data: { bio: "이전 소개" } });
  await redis.del(KEY);
  t0 = performance.now();
  console.log(`\n=== ${title} ===`);
  await read(); // 캐시 채우기
  await Promise.all([write(), sleep(300).then(read)]);
  await sleep(100);

  const cached = await redis.get(KEY);
  const db = await prisma.student.findUniqueOrThrow({ where: { id: STUDENT_ID } });
  console.log(
    `결과: DB bio="${db.bio}" / 캐시 bio=${cached === null ? "(없음 → 다음 읽기에서 DB의 새 값을 읽어요)" : `"${JSON.parse(cached).bio}"`}`,
  );
}

await redis.connect();

await scenario("잘못된 순서: 캐시를 먼저 지우고 DB를 바꾸기", async () => {
  await redis.del(KEY);
  log("쓰기", "캐시 삭제");
  await slowDbUpdate("새 소개");
});

await scenario("올바른 순서: DB를 먼저 바꾸고 캐시를 지우기", async () => {
  await slowDbUpdate("새 소개");
  await redis.del(KEY);
  log("쓰기", "캐시 삭제");
});

// 정리: 다른 예제에 영향을 주지 않게 원래대로 돌려 둬요.
await prisma.student.update({ where: { id: STUDENT_ID }, data: { bio: "" } });
await redis.del(KEY);
await redis.close();
await prisma.$disconnect();
