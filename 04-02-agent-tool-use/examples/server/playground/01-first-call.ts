// [1] ⌨️ 함께 실습 ①: Claude API 첫 호출
// 실행: npx tsx playground/01-first-call.ts
import { client, estimateCost, MODEL } from "../src/llm.js";

const response = await client.messages.create({
  model: MODEL,
  max_tokens: 2000,
  system: "당신은 부트캠프 운영 매니저를 돕는 운영 도우미입니다. 한국어로 짧게 답합니다.",
  messages: [{ role: "user", content: "과제 마감을 하루 앞둔 수강생에게 보낼 안내 문자를 두 문장으로 써 줘." }],
});

// 1. 응답 전체를 그대로 봐요.
console.log(JSON.stringify(response, null, 2));

// 2. content는 블록의 배열이에요. 글(text) 블록만 골라 출력해요.
for (const block of response.content) {
  if (block.type === "text") console.log("\n답:", block.text);
}

// 3. 왜 멈췄는지, 토큰을 얼마나 썼는지 봐요.
console.log("멈춘 이유:", response.stop_reason);
console.log("토큰:", response.usage.input_tokens, "→", response.usage.output_tokens, estimateCost(response.usage));
