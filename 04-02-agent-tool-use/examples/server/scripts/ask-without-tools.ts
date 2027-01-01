// [1] 👀 강사 시연: 도구 없이 우리 서비스의 데이터를 물어보면?
// 실행: npx tsx scripts/ask-without-tools.ts
import { client, MODEL } from "../src/llm.js";

const response = await client.messages.create({
  model: MODEL,
  max_tokens: 2000,
  system: "당신은 부트캠프 운영 매니저를 돕는 운영 도우미입니다. 한국어로 짧게 답합니다.",
  messages: [{ role: "user", content: "프론트엔드 1반에서 이번 주 과제를 아직 안 낸 수강생이 누구야?" }],
});

for (const block of response.content) {
  if (block.type === "text") console.log(block.text);
}
