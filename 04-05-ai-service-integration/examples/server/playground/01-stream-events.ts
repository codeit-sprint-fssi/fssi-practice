// [1] ⌨️ 함께 실습 ①: 모델의 스트림 이벤트를 눈으로 보기
//
// 같은 질문을 두 번 보내요.
//   1. messages.create: 답이 다 만들어진 뒤에 한 번에 받아요.
//   2. messages.stream: 만들어지는 대로 이벤트를 하나씩 받아요. 이벤트마다 도착한 시각을 찍어요.
//
// 실행: npx tsx playground/01-stream-events.ts            (요금 약 $0.02, Claude Opus 5.6)
//       npx tsx playground/01-stream-events.ts --tool     (도구를 하나 주고, 도구 호출 블록이 어떻게 오는지 봐요)
import type Anthropic from "@anthropic-ai/sdk";
import { client, MODEL } from "../src/llm.js";
import { usageOf } from "../src/usage.js";

const withTool = process.argv.includes("--tool");
const body: Anthropic.MessageCreateParamsNonStreaming = {
  model: MODEL,
  max_tokens: 2000,
  output_config: { effort: "low" }, // 운영 도우미와 같은 설정이에요.
  messages: [
    {
      role: "user",
      content: withTool ? "프론트엔드 2반을 찾아 줘." : "SSE와 WebSocket의 차이를 다섯 줄로 설명해 줘. 한 줄에 한 가지씩.",
    },
  ],
  ...(withTool && {
    tools: [
      {
        name: "find_classes",
        description: "반 이름의 일부로 부트캠프의 반을 찾습니다.",
        input_schema: { type: "object", properties: { query: { type: "string", description: "반 이름의 일부" } }, required: ["query"] },
      },
    ],
  }),
};
const sec = (ms: number) => `${(ms / 1000).toFixed(2)}초`;

// ── 1. 한 번에 받기 ──
if (!withTool) {
  console.log("── 1. messages.create (다 만들어진 뒤에 받기) ──");
  const t0 = performance.now();
  const message = await client.messages.create(body);
  const total = performance.now() - t0;
  console.log(`+${sec(total)} 응답 도착 (stop_reason: ${message.stop_reason}, 출력 ${message.usage.output_tokens}토큰, $${usageOf(MODEL, message.usage).cost.toFixed(4)})`);
  console.log("화면에 첫 글자가 보이는 때도, 답이 끝나는 때도 이 시각이에요.\n");
}

// ── 2. 흘려 받기 ──
console.log("── 2. messages.stream (만들어지는 대로 받기) ──");
const t0 = performance.now();
let firstText: number | null = null;
const stream = client.messages.stream(body);
for await (const event of stream) {
  const at = `+${sec(performance.now() - t0)}`;
  if (event.type === "content_block_delta") {
    if (event.delta.type === "text_delta") {
      firstText ??= performance.now() - t0;
      console.log(`${at} content_block_delta text_delta ${JSON.stringify(event.delta.text)}`);
    } else if (event.delta.type === "input_json_delta") {
      console.log(`${at} content_block_delta input_json_delta ${JSON.stringify(event.delta.partial_json)}`);
    } else console.log(`${at} content_block_delta ${event.delta.type}`);
  } else if (event.type === "content_block_start") {
    const b = event.content_block;
    console.log(`${at} content_block_start (${b.type}${b.type === "tool_use" ? ` ${b.name}` : ""})`);
  } else if (event.type === "message_delta") {
    console.log(`${at} message_delta (stop_reason: ${event.delta.stop_reason}, 출력 ${event.usage.output_tokens}토큰)`);
  } else console.log(`${at} ${event.type}`);
}
const message = await stream.finalMessage(); // 조각을 모아 만든 완성된 메시지
const total = performance.now() - t0;
console.log();
console.log(`첫 글자: ${firstText === null ? "없음 (글 블록이 없어요)" : sec(firstText)} / 끝: ${sec(total)} / $${usageOf(MODEL, message.usage).cost.toFixed(4)}`);
if (withTool) console.log("완성된 메시지의 도구 입력:", JSON.stringify(message.content.find((b) => b.type === "tool_use")));
