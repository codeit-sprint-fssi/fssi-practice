// [2] 함께 실습: Node.js에서 Redis 명령 쓰기
// 실행: npx tsx playground/redis-basics.ts
// 완성 코드: src/redis-basics.ts
import { createClient } from "redis";

const client = createClient({ url: "redis://localhost:6379" });
client.on("error", (err) => console.error("Redis 오류:", err.code ?? err.message));
await client.connect();

// 여기에 교재를 따라 코드를 작성하세요.

await client.close();
