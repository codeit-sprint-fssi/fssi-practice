// [2] 👀 강사 시연: tool_result를 잘못 돌려보내면?
// 실행: npx tsx scripts/common-mistakes.ts
// 도구 호출이 두 개 온 응답(병렬 호출)을 받았다고 하고, 흔히 하는 실수 네 가지를 API에 그대로 보내 봐요.
import Anthropic from "@anthropic-ai/sdk";
import { client, MODEL } from "../src/llm.js";

const tools: Anthropic.Tool[] = [
  {
    name: "find_classes",
    description: "반 이름의 일부로 부트캠프의 반을 찾습니다.",
    input_schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
];
const question: Anthropic.MessageParam = { role: "user", content: "프론트엔드 2반이랑 AI 1반은 각각 수강생이 몇 명이야?" };
const toolCalls: Anthropic.ContentBlockParam[] = [
  { type: "tool_use", id: "toolu_a", name: "find_classes", input: { query: "프론트엔드 2반" } },
  { type: "tool_use", id: "toolu_b", name: "find_classes", input: { query: "AI 1반" } },
];
const resultA: Anthropic.ToolResultBlockParam = { type: "tool_result", tool_use_id: "toolu_a", content: '[{"class_id":3,"name":"프론트엔드 2반","student_count":12}]' };
const resultB: Anthropic.ToolResultBlockParam = { type: "tool_result", tool_use_id: "toolu_b", content: '[{"class_id":6,"name":"AI 1반","student_count":12}]' };

const cases: [string, Anthropic.MessageParam[]][] = [
  ["① 도구 호출 블록을 빼고 결과만 보내기", [question, { role: "user", content: [resultA, resultB] }]],
  ["② 도구 결과를 assistant 메시지에 넣기", [question, { role: "assistant", content: [...toolCalls, resultA, resultB] as any }]],
  ["③ 결과 하나를 빠뜨리기", [question, { role: "assistant", content: toolCalls }, { role: "user", content: [resultA] }]],
  [
    "④ 결과를 user 메시지 두 개로 나누어 보내기",
    [question, { role: "assistant", content: toolCalls }, { role: "user", content: [resultA] }, { role: "user", content: [resultB] }],
  ],
];

for (const [title, messages] of cases) {
  try {
    const r = await client.messages.create({ model: MODEL, max_tokens: 1000, tools, messages });
    const text = r.content.find((b) => b.type === "text")?.text;
    console.log(`${title}\n  → 성공: ${text}\n`);
  } catch (e) {
    if (e instanceof Anthropic.APIError) console.log(`${title}\n  → ${e.status} ${e.message}\n`);
    else throw e;
  }
}
