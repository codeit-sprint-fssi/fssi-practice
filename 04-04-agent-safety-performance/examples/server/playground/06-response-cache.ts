// ⌨️ [6] 함께 실습 ③: LLM 응답을 Redis에 캐싱하기 (Cache-Aside)
// 실행: npx tsx playground/06-response-cache.ts
//       (docker compose로 Redis가 켜져 있어야 해요. 캐시를 비우려면 --flush)
//
// 문서 질문에 답하는 기능(src/faq.ts)에 Cache-Aside를 붙인 src/response-cache.ts를 불러 봐요.
//   1. 같은 질문을 두 번: 첫 번째는 MISS(모델 호출), 두 번째는 HIT(Redis에서 바로)
//   2. 띄어쓰기와 물음표만 다른 질문: 정리(normalizeQuestion)한 뒤 같은 키라서 HIT
//   3. 뜻은 같은데 글자가 다른 질문: 키가 달라서 MISS
//   4. 뜻이 비슷한 질문끼리 임베딩 유사도를 재 봐요. "뜻이 같으면 같은 답을 주자"(시맨틱 캐시)가 왜 위험한지 봐요.
import { cosineSimilarity, embed } from "../src/embedding.js";
import { prisma } from "../src/db.js";
import { redis } from "../src/redis.js";
import { cachedAnswer, faqCacheKey, FAQ_TTL_SECONDS } from "../src/response-cache.js";

await redis.connect(); // 서버와 달리 연결될 때까지 기다려요. Redis가 꺼져 있으면 여기서 멈춰요.
if (process.argv.includes("--flush")) {
  // llm:faq: 로 시작하는 키만 지워요. (다른 키는 그대로 둬요)
  for await (const keys of redis.scanIterator({ MATCH: "llm:faq:*" })) if (keys.length) await redis.del(keys);
  console.log("llm:faq:* 키를 지웠어요.\n");
}

const questions = [
  "수료 기준이 뭐예요?", // 1
  "수료 기준이 뭐예요?", // 1 같은 질문 한 번 더
  "  수료 기준이   뭐예요 ", // 2 띄어쓰기, 물음표만 달라요
  "수료하려면 뭘 채워야 해?", // 3 뜻은 같고 글자가 달라요
];
for (const q of questions) {
  const r = await cachedAnswer(q);
  console.log(`[${r.cache}] ${r.totalMs}ms ${r.cache === "HIT" ? "$0" : `$${r.usage.cost.toFixed(4)}`} ${JSON.stringify(q)}`);
  console.log(`       키 ${r.key}`);
  console.log(`       답 ${r.answer.replace(/\n+/g, " ").slice(0, 90)}…`);
}
const key = await faqCacheKey(questions[0]);
console.log(`\n남은 시간(TTL): ${await redis.ttl(key)}초 / 처음 넣을 때 ${FAQ_TTL_SECONDS}초`);

// 4. 시맨틱 캐시: 질문을 임베딩해서 가까우면 저장된 답을 주는 방식이에요. 유사도만 보면 어떤 일이 생길까요?
const base = "수료 기준이 뭐예요?";
const others = ["수료하려면 뭘 채워야 해?", "수료 못 하면 어떻게 돼요?", "수료식은 언제예요?", "결석을 세 번 하면 어떻게 돼?"];
const [b, ...vs] = await embed([base, ...others]);
console.log(`\n"${base}"와의 유사도`);
others.forEach((q, i) => console.log(`  ${cosineSimilarity(b, vs[i]).toFixed(3)}  ${q}`));

await redis.quit();
await prisma.$disconnect();
