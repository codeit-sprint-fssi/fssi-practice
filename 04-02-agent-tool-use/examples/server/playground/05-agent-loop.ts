// [5] ⌨️ 함께 실습 ③: Agent 루프 직접 쓰기
// 실행: npx tsx playground/05-agent-loop.ts "프론트엔드 2반 이번 주 과제 미제출자 알려 줘."
//
// [2]의 02-one-round.ts는 도구를 한 번만 실행하고 끝났어요. 여기서는 모델이 도구 없이 답할 때까지 반복해요.
// 도구 정의와 실행은 src/tools.ts의 것을 그대로 써요.
import type Anthropic from "@anthropic-ai/sdk";
import { todayKst } from "../src/data.js";
import { prisma } from "../src/db.js";
import { client, estimateCost, MODEL } from "../src/llm.js";
import { runTool, toolDefinitions } from "../src/tools.js";

const question = process.argv[2] ?? "프론트엔드 2반 이번 주 과제 미제출자 알려 줘.";
const system = `당신은 부트캠프 운영 도우미입니다. 오늘은 ${todayKst()}이고, 한 주는 월요일에 시작합니다. 데이터는 반드시 도구로 확인합니다. 한국어로 짧게 답합니다.`;
// 알림 보내기는 매니저 승인이 필요해서 [6]에서 따로 다뤄요. 여기서는 조회 도구만 줘요.
const tools = toolDefinitions.filter((t) => t.name !== "send_notification");

const MAX_ITERATIONS = 8;
const messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];
const total = { input_tokens: 0, output_tokens: 0 };

for (let i = 1; i <= MAX_ITERATIONS; i++) {
  const response = await client.messages.create({ model: MODEL, max_tokens: 4000, system, tools, messages, output_config: { effort: "low" } });
  total.input_tokens += response.usage.input_tokens;
  total.output_tokens += response.usage.output_tokens;
  console.log(`모델 호출 ${i}: stop_reason=${response.stop_reason} (입력 토큰 ${response.usage.input_tokens})`);

  // 1. 모델의 응답은 고치지 않고 그대로 이력에 붙여요.
  messages.push({ role: "assistant", content: response.content });

  // 2. 도구를 부르지 않았으면 끝이에요.
  if (response.stop_reason !== "tool_use") {
    console.log("\n답:", response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n"));
    break;
  }

  // 3. 도구를 모두 실행하고, 결과를 user 메시지 하나에 모아 보내요.
  const results: Anthropic.ToolResultBlockParam[] = [];
  for (const block of response.content) {
    if (block.type !== "tool_use") continue;
    const result = await runTool(block);
    console.log(`  도구 실행: ${block.name}(${JSON.stringify(block.input)})${result.is_error ? " → 실패" : ""}`);
    results.push(result);
  }
  messages.push({ role: "user", content: results });

  if (i === MAX_ITERATIONS) console.log(`\n모델을 ${MAX_ITERATIONS}번 불러도 끝나지 않아서 멈췄어요.`);
}

console.log(`\n토큰: ${total.input_tokens} → ${total.output_tokens} (${estimateCost(total as Anthropic.Usage)})`);
await prisma.$disconnect();
