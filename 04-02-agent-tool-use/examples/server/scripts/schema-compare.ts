// [3] 👀 강사 시연: 도구 설명이 다르면 모델의 선택도 달라질까?
// 실행: npx tsx scripts/schema-compare.ts
// 같은 기능의 도구를 "대충 쓴 설명"과 "고친 설명"으로 정의하고, 같은 질문에 모델이 어떤 인자로 도구를 부르는지 비교해요.
// find_classes는 실제로 실행해서 결과를 돌려주고, list_assignments는 실행하지 않고 모델이 보낸 인자만 봐요.
import type Anthropic from "@anthropic-ai/sdk";
import { findClasses, todayKst } from "../src/data.js";
import { prisma } from "../src/db.js";
import { client, MODEL } from "../src/llm.js";

const vague: Anthropic.Tool[] = [
  {
    name: "find_classes",
    description: "반을 찾습니다.",
    input_schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  {
    name: "list_assignments",
    description: "과제를 가져옵니다.",
    input_schema: {
      type: "object",
      properties: { class: { type: "string" }, date: { type: "string" } },
      required: ["class"],
    },
  },
];

const improved: Anthropic.Tool[] = [
  {
    name: "find_classes",
    description:
      "반 이름의 일부로 부트캠프의 반을 찾아 반 id(class_id), 정확한 반 이름, 담당 매니저, 수강생 수를 돌려줍니다. " +
      "사용자가 반을 이름으로 말했을 때 다른 도구에 넘길 class_id를 얻으려면 먼저 이 도구를 부르세요. " +
      "이름이 비슷한 반이 여러 개 나올 수 있습니다.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "반 이름의 일부. 예: 프론트엔드 1반, 백엔드" } },
      required: ["query"],
    },
  },
  {
    name: "list_assignments",
    description:
      "반 하나의 과제 목록(과제 id, 제목, 마감 일시, 제출 수)을 마감일 순서로 돌려줍니다. " +
      "class_id는 find_classes로 얻은 숫자 id여야 합니다. 반 이름을 넣지 마세요. " +
      "특정 기간의 과제만 보려면 due_from과 due_to를 넣으세요. 두 날짜 모두 포함합니다.",
    input_schema: {
      type: "object",
      properties: {
        class_id: { type: "integer", description: "find_classes가 돌려준 반 id" },
        due_from: { type: "string", format: "date", description: "마감일 범위의 시작. 한국 날짜 YYYY-MM-DD" },
        due_to: { type: "string", format: "date", description: "마감일 범위의 끝. 한국 날짜 YYYY-MM-DD" },
      },
      required: ["class_id"],
    },
  },
];

const system = `당신은 부트캠프 운영 매니저를 돕는 운영 도우미입니다. 한국어로 짧게 답합니다. 오늘은 ${todayKst()}입니다.`;
const questions = ["프론트엔드 2반의 이번 주 과제가 뭐야?", "AI 1반 과제 목록 보여 줘."];

for (const [label, tools] of [["대충 쓴 설명", vague], ["고친 설명", improved]] as const) {
  console.log(`\n■ ${label}`);
  for (const q of questions) {
    console.log(`  ${q}`);
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: q }];
    for (let step = 0; step < 3; step++) {
      const r = await client.messages.create({ model: MODEL, max_tokens: 2000, system, tools, messages });
      const calls = r.content.filter((b) => b.type === "tool_use");
      if (calls.length === 0) {
        console.log(`    → 도구 없이 답함: ${r.content.find((b) => b.type === "text")?.text}`);
        break;
      }
      console.log(`    → ${calls.map((b) => `${b.name}(${JSON.stringify(b.input)})`).join(", ")}`);
      if (calls.some((b) => b.name === "list_assignments")) break; // 여기서 멈추고 인자만 비교해요.
      // find_classes를 실행해서 결과를 돌려줘요.
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const b of calls) {
        const found = await findClasses((b.input as { query: string }).query);
        results.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(found) });
      }
      messages.push({ role: "assistant", content: r.content }, { role: "user", content: results });
    }
  }
}
await prisma.$disconnect();
