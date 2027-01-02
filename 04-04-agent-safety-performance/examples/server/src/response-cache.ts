// LLM 응답 캐시: Cache-Aside ([6], [03-01: Redis와 캐싱 전략]과 같은 모양)
//
//   1. 캐시 키로 Redis에서 먼저 찾아요. 있으면(HIT) 모델을 부르지 않고 바로 돌려줘요.
//   2. 없으면(MISS) 모델을 불러 답을 만들고, Redis에 TTL을 붙여 넣어 둔 뒤 돌려줘요.
//   3. Redis가 꺼져 있어도 에러로 끝내지 않고 모델을 불러 답해요. 캐시는 빨라지게 하는 장치일 뿐이에요.
//
// 캐시 키에 넣는 것: 답을 바꾸는 것은 모두 넣어요.
//   llm:faq:{모델}:prompt{프롬프트 버전}:docs-{문서 버전}:{정리한 질문의 해시}
//   - 모델이나 프롬프트를 바꾸면 키가 바뀌어서 예전 답을 쓰지 않아요.
//   - 문서가 바뀌면 문서 버전이 바뀌어서 예전 문서로 만든 답을 쓰지 않아요. 남은 키는 TTL이 지나면 사라져요.
//   - 이 답은 누가 물어도 같아서 사용자는 넣지 않아요. 사용자마다 답이 다르면 사용자(또는 권한)를 꼭 넣어야 해요.
import { createHash } from "node:crypto";
import { prisma } from "./db.js";
import { answerFromDocs, FAQ_PROMPT_VERSION, type FaqAnswer } from "./faq.js";
import { MODEL } from "./llm.js";
import { redis } from "./redis.js";

export const FAQ_TTL_SECONDS = 60 * 60 * 24; // 하루. 문서 버전이 키에 있어서 길게 둬도 예전 문서의 답은 나오지 않아요.

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

// 띄어쓰기와 끝의 물음표·마침표만 정리해요. 글자가 하나라도 다르면 다른 질문으로 봐요.
export const normalizeQuestion = (q: string) => q.trim().replace(/\s+/g, " ").replace(/[?？.!]+$/, "");

// 문서 버전: 모든 문서의 내용 해시를 이어 붙여 다시 해시한 값의 앞 8글자예요. 문서가 하나라도 바뀌면 달라져요.
export async function docsVersion(): Promise<string> {
  const docs = await prisma.document.findMany({ select: { contentHash: true }, orderBy: { slug: "asc" } });
  return sha256(docs.map((d) => d.contentHash).join(",")).slice(0, 8);
}

export async function faqCacheKey(question: string, model = MODEL) {
  return `llm:faq:${model}:prompt${FAQ_PROMPT_VERSION}:docs-${await docsVersion()}:${sha256(normalizeQuestion(question)).slice(0, 16)}`;
}

export type CachedFaqAnswer = FaqAnswer & { cache: "HIT" | "MISS" | "OFF"; key: string; totalMs: number };

export async function cachedAnswer(question: string): Promise<CachedFaqAnswer> {
  const started = performance.now();
  const key = await faqCacheKey(question);

  // 1. 캐시에서 먼저 찾아요.
  let cached: string | null = null;
  let redisOk = true;
  try {
    cached = await redis.get(key);
  } catch {
    redisOk = false; // Redis에 문제가 있어도 모델을 불러 답해요.
  }
  if (cached !== null) return { ...(JSON.parse(cached) as FaqAnswer), cache: "HIT", key, totalMs: Math.round(performance.now() - started) };

  // 2. 없으면 모델을 불러 답을 만들어요. (몇 초 걸리고 요금이 들어요)
  const fresh = await answerFromDocs(question);

  // 3. 만든 답을 TTL을 붙여 넣어 두고 돌려줘요.
  if (redisOk) {
    try {
      await redis.set(key, JSON.stringify(fresh), { expiration: { type: "EX", value: FAQ_TTL_SECONDS } });
    } catch {
      redisOk = false;
    }
  }
  return { ...fresh, cache: redisOk ? "MISS" : "OFF", key, totalMs: Math.round(performance.now() - started) };
}
