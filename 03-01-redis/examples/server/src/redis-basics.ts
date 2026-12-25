// [2] 강의 예제: Node.js에서 Redis 명령 쓰기
// 실행: npm run basics
// redis-cli에서 입력했던 명령을 공식 클라이언트(redis 패키지)의 메서드로 똑같이 실행해요.
import { createClient } from "redis";

const client = createClient({ url: process.env.REDIS_URL ?? "redis://localhost:6379" });
client.on("error", (err) => console.error("Redis 오류:", err.code ?? err.message));
await client.connect();

// 1. String: SET / GET
await client.set("greeting", "안녕하세요");
console.log("1. GET greeting →", await client.get("greeting"));

// 객체는 그대로 넣지 않고 JSON 문자열로 바꿔서 넣어요.
const notice = { id: 1, message: "오늘 수업은 3시에 시작해요", createdAt: new Date().toISOString() };
await client.set("notice:1", JSON.stringify(notice));
const saved = await client.get("notice:1");
console.log("   GET notice:1 →", saved === null ? null : JSON.parse(saved));

// 2. INCR: 1씩 올린 값을 돌려줘요. 공지 번호를 발급할 때 써요.
await client.del("notices:last-id");
console.log("2. INCR notices:last-id →", await client.incr("notices:last-id"), await client.incr("notices:last-id"));

// 3. Hash: 필드가 여러 개인 객체(수강생 프로필)
await client.hSet("student:1", { name: "김하늘", classId: "frontend-1", bio: "" });
await client.hSet("student:1", "bio", "프론트엔드 개발자가 되고 싶어요"); // 필드 하나만 바꾸기
console.log("3. HGETALL student:1 →", await client.hGetAll("student:1"));

// 4. List: 최근 공지 3개만 남기기
await client.del("class:frontend-1:recent-notices");
for (const msg of ["공지 1", "공지 2", "공지 3", "공지 4"]) {
  await client.lPush("class:frontend-1:recent-notices", msg);
  await client.lTrim("class:frontend-1:recent-notices", 0, 2);
}
console.log("4. LRANGE recent-notices →", await client.lRange("class:frontend-1:recent-notices", 0, -1));

// 5. Set: 반에 접속 중인 수강생 (중복 없음)
await client.del("class:frontend-1:online");
await client.sAdd("class:frontend-1:online", ["김하늘", "이도윤", "김하늘"]);
console.log(
  "5. SMEMBERS online →",
  await client.sMembers("class:frontend-1:online"),
  "/ SISMEMBER 김하늘 →",
  await client.sIsMember("class:frontend-1:online", "김하늘"),
);

// 6. Sorted Set: 점수 순서로 정렬된 모음 (출석 순위)
await client.del("attendance:frontend-1");
await client.zAdd("attendance:frontend-1", [
  { score: 18, value: "김하늘" },
  { score: 20, value: "이도윤" },
  { score: 15, value: "박지우" },
]);
await client.zIncrBy("attendance:frontend-1", 1, "박지우");
console.log(
  "6. 출석 순위(높은 순) →",
  await client.zRangeWithScores("attendance:frontend-1", 0, -1, { REV: true }),
);
// 점수가 17보다 큰 것만 (교재 [3] 실습 1에서 "이 번호 뒤의 공지만 꺼내기"에 써요)
console.log(
  "   점수 17 초과 →",
  await client.zRange("attendance:frontend-1", "(17", "+inf", { BY: "SCORE" }),
);

// 7. TTL: 10초 뒤에 사라지는 키
await client.set("temp:code", "123456", { expiration: { type: "EX", value: 10 } });
console.log("7. TTL temp:code →", await client.ttl("temp:code"), "초 남음");

await client.close();
