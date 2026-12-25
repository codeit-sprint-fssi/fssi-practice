// [2] 강의 예제: INCR은 왜 번호가 겹치지 않을까?
// 실행: npm run incr
//
// 서버 두 대(Redis 클라이언트 두 개)가 동시에 공지 번호를 100개씩, 모두 200개 발급해요.
//   방법 1: GET으로 읽고, 1을 더해, SET으로 쓰기 (명령 두 개)
//   방법 2: INCR (명령 하나)
import { createClient } from "redis";

const url = process.env.REDIS_URL ?? "redis://localhost:6379";
const serverA = await createClient({ url }).connect();
const serverB = await createClient({ url }).connect();
const KEY = "demo:last-id";

async function issueWithGetSet(client: typeof serverA) {
  const current = Number((await client.get(KEY)) ?? 0); // 1) 읽고
  const next = current + 1; //                             2) 더하고
  await client.set(KEY, String(next)); //                  3) 써요
  return next;
}

async function issueWithIncr(client: typeof serverA) {
  return client.incr(KEY);
}

async function run(title: string, issue: (c: typeof serverA) => Promise<number>) {
  await serverA.del(KEY);
  const jobs = [];
  for (let i = 0; i < 100; i++) {
    jobs.push(issue(serverA), issue(serverB));
  }
  const ids = await Promise.all(jobs);
  const unique = new Set(ids).size;
  console.log(`\n=== ${title} ===`);
  console.log(`발급 요청 200번 → 서로 다른 번호 ${unique}개, 마지막 번호 ${await serverA.get(KEY)}`);
}

await run("방법 1: GET → +1 → SET", issueWithGetSet);
await run("방법 2: INCR", issueWithIncr);

await serverA.del(KEY);
await serverA.close();
await serverB.close();
