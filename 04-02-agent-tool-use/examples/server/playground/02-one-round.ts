// [2] ⌨️ 함께 실습 ②: 도구 하나로 한 번 왕복하기
// 실행: npx tsx playground/02-one-round.ts "백엔드 2반은 수강생이 몇 명이야?"
import type Anthropic from "@anthropic-ai/sdk";
import { findClasses } from "../src/data.js";
import { prisma } from "../src/db.js";
import { client, MODEL } from "../src/llm.js";

const question = process.argv[2] ?? "백엔드 2반은 수강생이 몇 명이야?";
const system = "당신은 부트캠프 운영 매니저를 돕는 운영 도우미입니다. 한국어로 짧게 답합니다.";
const show = (title: string, value: unknown) => console.log(`\n── ${title} ──\n${JSON.stringify(value, null, 2)}`);

// 1. 도구 정의: 이름, 설명, 입력 스키마(JSON Schema)
const tools: Anthropic.Tool[] = [
  {
    name: "find_classes",
    description: "반 이름의 일부로 부트캠프의 반을 찾습니다. 반 id, 정확한 반 이름, 담당 매니저, 수강생 수를 돌려줍니다.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "찾을 반 이름의 일부. 예: 프론트엔드 1반, 백엔드" },
      },
      required: ["query"],
    },
  },
];

// 2. 첫 요청: 질문과 함께 도구 목록을 보내요.
const messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];
const first = await client.messages.create({ model: MODEL, max_tokens: 2000, system, tools, messages });
show("첫 응답", { content: first.content, stop_reason: first.stop_reason });

if (first.stop_reason === "tool_use") {
  // 3. 모델이 요청한 도구를 우리 서버가 실행해요.
  const toolResults: Anthropic.ToolResultBlockParam[] = [];
  for (const block of first.content) {
    if (block.type !== "tool_use") continue;
    const input = block.input as { query: string };
    const result = await findClasses(input.query);
    toolResults.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(result) });
  }

  // 4. 모델의 응답을 그대로 이력에 넣고, 도구 결과는 user 메시지로 보내요.
  messages.push({ role: "assistant", content: first.content });
  messages.push({ role: "user", content: toolResults });
  show("두 번째 요청에 보내는 messages", messages);

  const second = await client.messages.create({ model: MODEL, max_tokens: 2000, system, tools, messages });
  show("두 번째 응답", { content: second.content, stop_reason: second.stop_reason });
}

await prisma.$disconnect();
