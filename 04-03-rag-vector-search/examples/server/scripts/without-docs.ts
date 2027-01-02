// 👀 [1] 강사 시연: 문서 없이 물으면 모델은 무엇이라고 답할까요?
// 실행: npx tsx scripts/without-docs.ts      (요금 약 $0.01)
//
// 운영 도우미에게 문서 검색 도구를 주지 않고, 부트캠프 규정을 물어봐요.
import { client, estimateCost, MODEL } from "../src/llm.js";

const QUESTION = process.argv[2] ?? "결석을 세 번 하면 어떻게 되나요?";

const response = await client.messages.create({
  model: MODEL,
  max_tokens: 1024,
  output_config: { effort: "low" },
  system: "당신은 부트캠프 운영 매니저를 돕는 운영 도우미입니다. 한국어로 짧게 답합니다.",
  messages: [{ role: "user", content: QUESTION }],
});

console.log(`질문: ${QUESTION}\n`);
for (const block of response.content) if (block.type === "text") console.log(block.text);
console.log(`\n토큰: 입력 ${response.usage.input_tokens}, 출력 ${response.usage.output_tokens} (약 ${estimateCost(response.usage)})`);
