// [5] ⌨️ 함께 실습 ③: Tool Runner로 같은 루프 돌리기
// 실행: npx tsx playground/05-tool-runner.ts "프론트엔드 2반 이번 주 과제 미제출자 알려 줘."
//
// src/agent.ts에서 직접 쓴 루프(모델 호출 → 도구 실행 → 결과 돌려주기)를 SDK의 Tool Runner가 대신 돌려요.
// 도구마다 Zod 스키마와 run 함수만 주면 돼요. run이 예외를 던지면 그 메시지를 is_error 결과로 모델에게 보내 줘요.
import type Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { findClasses, getSubmissionStatus, listAssignments, todayKst } from "../src/data.js";
import { prisma } from "../src/db.js";
import { client, estimateCost, MODEL } from "../src/llm.js";

const question = process.argv[2] ?? "프론트엔드 2반 이번 주 과제 미제출자 알려 줘.";

const tools = [
  betaZodTool({
    name: "find_classes",
    description: "반 이름의 일부로 반을 찾아 class_id, 정확한 반 이름, 담당 매니저, 수강생 수를 돌려줍니다. 다른 도구에 넘길 class_id를 얻을 때 먼저 부르세요.",
    inputSchema: z.object({ query: z.string().min(1).describe("반 이름의 일부") }),
    run: async ({ query }) => JSON.stringify(await findClasses(query)),
  }),
  betaZodTool({
    name: "list_assignments",
    description: "반 하나의 과제 목록(과제 id, 제목, 마감 일시, 제출 수)을 돌려줍니다. class_id는 find_classes로 얻은 숫자 id입니다. due_from, due_to(한국 날짜 YYYY-MM-DD, 양끝 포함)로 기간을 좁힐 수 있습니다.",
    inputSchema: z.object({
      class_id: z.int().min(1),
      due_from: z.string().optional(),
      due_to: z.string().optional(),
    }),
    run: async ({ class_id, due_from, due_to }) => JSON.stringify(await listAssignments(class_id, due_from, due_to)),
  }),
  betaZodTool({
    name: "get_submission_status",
    description: "과제 하나의 제출 현황(제출 수, 내지 않은 수강생 id와 이름)을 돌려줍니다. assignment_id는 list_assignments로 얻은 숫자 id입니다.",
    inputSchema: z.object({ assignment_id: z.int().min(1) }),
    run: async ({ assignment_id }) => JSON.stringify(await getSubmissionStatus(assignment_id)),
  }),
];

const runner = client.beta.messages.toolRunner({
  model: MODEL,
  max_tokens: 4000,
  system: `당신은 부트캠프 운영 도우미입니다. 오늘은 ${todayKst()}이고, 한 주는 월요일에 시작합니다. 데이터는 반드시 도구로 확인합니다. 한국어로 짧게 답합니다.`,
  tools,
  messages: [{ role: "user", content: question }],
  max_iterations: 8, // 모델을 8번 넘게 부르지 않아요.
  thread: false, // 직접 쓴 루프처럼 매번 전체 이력을 보내요.
  output_config: { effort: "low" },
});

// for await로 돌리면 모델의 응답이 올 때마다 볼 수 있어요. 도구는 이 반복문 본문이 끝난 뒤에 Tool Runner가 실행해요.
let step = 0;
const total = { input_tokens: 0, output_tokens: 0 };
for await (const message of runner) {
  step++;
  total.input_tokens += message.usage.input_tokens;
  total.output_tokens += message.usage.output_tokens;
  const calls = message.content.flatMap((b) => (b.type === "tool_use" ? [`${b.name}(${JSON.stringify(b.input)})`] : []));
  console.log(`모델 호출 ${step}: stop_reason=${message.stop_reason}${calls.length ? ` → ${calls.join(", ")}` : ""}`);
  if (message.stop_reason === "end_turn") {
    console.log("\n답:", message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n"));
  }
}
console.log(`\n토큰: ${total.input_tokens} → ${total.output_tokens} (${estimateCost(total as Anthropic.Usage)})`);
await prisma.$disconnect();
