// [1] ⌨️ 함께 실습 ①: 대화 이어 가기
// 실행: npx tsx playground/01-multi-turn.ts
import type Anthropic from "@anthropic-ai/sdk";
import { client, MODEL } from "../src/llm.js";

const system = "당신은 부트캠프 운영 매니저를 돕는 운영 도우미입니다. 한국어로 짧게 답합니다.";

async function ask(messages: Anthropic.MessageParam[]) {
  const response = await client.messages.create({ model: MODEL, max_tokens: 2000, system, messages });
  const text = response.content.find((b) => b.type === "text")?.text ?? "";
  console.log(`(입력 토큰 ${response.usage.input_tokens})`, text, "\n");
  return response;
}

// 1. 첫 질문
const first = await ask([{ role: "user", content: "과제 마감을 하루 앞둔 수강생에게 보낼 안내 문자를 두 문장으로 써 줘." }]);

// 2. 이전 대화 없이 이어서 물어보기
await ask([{ role: "user", content: "방금 쓴 문자를 한 문장으로 줄여 줘." }]);

// 3. 이전 대화를 모두 다시 보내고 물어보기
await ask([
  { role: "user", content: "과제 마감을 하루 앞둔 수강생에게 보낼 안내 문자를 두 문장으로 써 줘." },
  { role: "assistant", content: first.content },
  { role: "user", content: "방금 쓴 문자를 한 문장으로 줄여 줘." },
]);
