// [9] 탐색 질문: Redis 메모리가 가득 차면?
// 실행: npm run memory-full
//
// 연습을 위해 Redis의 최대 메모리(maxmemory)를 "지금 쓰는 양 + 2MB"로 잠깐 줄이고, 10KB짜리 값을 계속 넣어요.
// 1. 기본 정책(noeviction)일 때 어떻게 되는지
// 2. 정책을 allkeys-lru로 바꾸면 어떻게 되는지
// 끝나면 설정을 원래대로 돌리고 넣었던 키를 지워요.
// ⚠️ 2번에서는 이 예제가 넣은 키가 아닌 다른 키(공지 이력, 세션, 대시보드 캐시)도 지워질 수 있어요.
import { redis } from "./redis.js";

const VALUE = "x".repeat(10 * 1024); // 10KB
const PREFIX = "fill:";

async function usedMemory() {
  const info = await redis.info("memory");
  return Number(/used_memory:(\d+)/.exec(info)![1]);
}
async function evictedKeys() {
  const info = await redis.info("stats");
  return Number(/evicted_keys:(\d+)/.exec(info)![1]);
}
async function otherKeys() {
  const keys: string[] = [];
  for await (const batch of redis.scanIterator({ COUNT: 1000 })) {
    keys.push(...batch.filter((k) => !k.startsWith(PREFIX)));
  }
  return keys.sort();
}
async function fill(from: number, count: number) {
  for (let i = from; i < from + count; i++) {
    try {
      await redis.set(`${PREFIX}${i}`, VALUE);
    } catch (err) {
      return { ok: i - from, error: (err as Error).message };
    }
  }
  return { ok: count, error: null };
}

await redis.connect();
const original = await redis.configGet(["maxmemory", "maxmemory-policy"]);
console.log(`지금 설정: maxmemory=${original.maxmemory}, maxmemory-policy=${original["maxmemory-policy"]}`);
console.log("(maxmemory 0은 제한 없음, 컴퓨터의 메모리를 다 쓸 때까지 늘어난다는 뜻이에요.)\n");

const before = await otherKeys();
const limit = (await usedMemory()) + 2 * 1024 * 1024;
const evictedBefore = await evictedKeys();

try {
  await redis.configSet("maxmemory", String(limit));
  console.log(`maxmemory를 ${(limit / 1024 / 1024).toFixed(1)}MB로 줄였어요.\n`);

  console.log("1) maxmemory-policy=noeviction (기본값): 10KB 값을 500개 넣어 봐요.");
  await redis.configSet("maxmemory-policy", "noeviction");
  const r1 = await fill(0, 500);
  console.log(`   ${r1.ok}개 넣은 뒤 실패: ${r1.error}\n`);

  console.log("2) maxmemory-policy=allkeys-lru: 같은 값을 500개 더 넣어 봐요.");
  await redis.configSet("maxmemory-policy", "allkeys-lru");
  const r2 = await fill(r1.ok, 500);
  const evicted = (await evictedKeys()) - evictedBefore;
  const after = new Set(await otherKeys());
  const lost = before.filter((k) => !after.has(k));
  console.log(`   ${r2.ok}개 모두 넣었어요${r2.error ? ` (실패: ${r2.error})` : ""}. 대신 Redis가 키 ${evicted}개를 스스로 지웠어요.`);
  console.log(`   이 예제가 넣지 않은 키 ${before.length}개 중 ${lost.length}개가 지워졌어요${lost.length ? ": " + lost.slice(0, 5).join(", ") + (lost.length > 5 ? " …" : "") : ""}`);
} finally {
  await redis.configSet({ maxmemory: original.maxmemory, "maxmemory-policy": original["maxmemory-policy"] });
  let removed = 0;
  for await (const batch of redis.scanIterator({ MATCH: `${PREFIX}*`, COUNT: 1000 })) {
    if (batch.length) removed += await redis.del(batch);
  }
  console.log(`\n정리: 설정을 원래대로(maxmemory=${original.maxmemory}, ${original["maxmemory-policy"]}) 돌리고 ${PREFIX}* 키 ${removed}개를 지웠어요.`);
  await redis.close();
}
