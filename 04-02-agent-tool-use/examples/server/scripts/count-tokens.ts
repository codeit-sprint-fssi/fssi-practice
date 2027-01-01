// [1] 👀 강사 시연: 같은 뜻의 한국어와 영어는 토큰 수가 같을까?
// 실행: npx tsx scripts/count-tokens.ts
// 토큰 수 세기(count_tokens)는 요금이 들지 않아요.
import { client, MODEL } from "../src/llm.js";

const sentences = [
  "프론트엔드 1반에서 이번 주 과제를 아직 안 낸 수강생이 누구야?",
  "Who in Frontend Class 1 hasn't submitted this week's assignment yet?",
];

for (const text of sentences) {
  const { input_tokens } = await client.messages.countTokens({
    model: MODEL,
    messages: [{ role: "user", content: text }],
  });
  console.log(`${input_tokens}토큰 · ${text.length}글자 · ${text}`);
}
