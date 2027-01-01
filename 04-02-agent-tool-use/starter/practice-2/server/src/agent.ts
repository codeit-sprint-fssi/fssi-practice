// 운영 도우미의 Agent 루프 (실습 2)
//
//   질문 → [모델 호출 → 도구 실행 → 결과 돌려주기]를 반복 → 모델이 도구 없이 답하면 끝
//
// 루프가 지키는 규칙 ([5], [6])
//   - 도구는 stop_reason이 "tool_use"일 때만 실행해요.
//   - 한 번에 여러 도구를 부르면 결과를 모두 모아 user 메시지 하나로 보내요.
//   - 모델의 응답(content)은 고치지 않고 그대로 이력에 붙여요. 이력은 뒤에 붙이기만 해요.
//   - 한 질문에 모델을 MAX_ITERATIONS번 넘게 부르면 멈춰요.
//   - 승인이 필요한 도구가 나오면 루프를 멈추고 매니저의 결정을 기다려요.
import type Anthropic from "@anthropic-ai/sdk";
import { CURRENT_MANAGER, todayKst } from "./data.js";
import { client, MODEL } from "./llm.js";
import { needsApproval, runTool, toolDefinitions } from "./tools.js"; // needsApproval은 TODO 3에서 써요.

export const MAX_ITERATIONS = 8;

// 모델을 부르는 함수예요. 자동 확인(npm run check)에서는 가짜 모델로 바꿔 끼워요.
export type CreateMessage = (body: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>;
const callClaude: CreateMessage = (body) => client.messages.create(body);

// 개발 패널에 보여 줄 기록이에요.
export type TraceEvent =
  | { type: "model"; iteration: number; request: { message_count: number; last_message: Anthropic.MessageParam }; response: Anthropic.Message }
  | { type: "tool"; iteration: number; name: string; input: unknown; result: string; is_error: boolean; ms: number }
  | { type: "approval"; approved: boolean; tool_uses: Anthropic.ToolUseBlock[] };

export type Conversation = {
  id: string;
  system: string; // 대화를 시작할 때 한 번 정해요. (오늘 날짜가 들어 있어요)
  messages: Anthropic.MessageParam[];
  iteration: number; // 지금 질문에서 모델을 부른 횟수
  // 승인을 기다리는 도구 호출과, 같은 응답에서 이미 실행한 다른 도구의 결과
  pending: { toolUses: Anthropic.ToolUseBlock[]; doneResults: Anthropic.ToolResultBlockParam[] } | null;
  closed: string | null; // 더 이어 갈 수 없게 멈춘 이유
  usage: { input_tokens: number; output_tokens: number };
};

export type TurnResult =
  | { status: "done"; reply: string }
  | { status: "approval"; toolUses: Anthropic.ToolUseBlock[] }
  | { status: "stopped"; reason: string };

export function createConversation(id: string): Conversation {
  const system = [
    `당신은 부트캠프 운영 매니저 ${CURRENT_MANAGER.name}을(를) 돕는 운영 도우미입니다.`,
    `오늘은 ${todayKst()}입니다. 한 주는 월요일에 시작합니다.`,
    "반, 과제, 제출 현황은 반드시 도구로 확인하고, 도구 결과에 없는 내용은 지어내지 않습니다.",
    "반 이름이 여러 반과 맞으면 어느 반인지 되묻습니다.",
    "한국어로 짧게 답합니다.",
  ].join("\n");
  return { id, system, messages: [], iteration: 0, pending: null, closed: null, usage: { input_tokens: 0, output_tokens: 0 } };
}

// 사용자의 새 질문을 받아 루프를 돌려요.
export async function ask(conv: Conversation, text: string, trace: TraceEvent[], createMessage = callClaude): Promise<TurnResult> {
  if (conv.closed) return { status: "stopped", reason: conv.closed };
  if (conv.pending) return { status: "approval", toolUses: conv.pending.toolUses };
  conv.messages.push({ role: "user", content: text });
  conv.iteration = 0;
  return loop(conv, trace, createMessage);
}

// 매니저가 승인 또는 거절하면 멈췄던 루프를 이어 가요.
//
// TODO 3 (2/2): conv.pending에 담아 둔 도구 호출을 처리하고 루프를 이어 가세요.
//   - 기다리는 도구가 없으면(conv.pending이 null) 아무것도 하지 않고 stopped를 돌려줘요.
//   - conv.pending은 바로 null로 바꿔요. (승인 버튼을 두 번 눌러도 한 번만 처리되게)
//   - 승인: 도구를 실행해요. (timed 함수를 쓰면 개발 패널에 보여요)
//   - 거절: 실행하지 않고, 거절했다는 is_error 결과를 만들어요.
//   - 같은 응답에서 이미 실행한 결과(doneResults)와 함께 user 메시지 하나로 보내고 loop를 다시 불러요.
//   - trace.push({ type: "approval", approved, tool_uses: ... })를 남기면 개발 패널에 보여요.
export async function decide(conv: Conversation, approved: boolean, trace: TraceEvent[], createMessage = callClaude): Promise<TurnResult> {
  return { status: "stopped", reason: "승인 기능을 아직 만들지 않았어요. (TODO 3)" };
}

async function loop(conv: Conversation, trace: TraceEvent[], createMessage: CreateMessage): Promise<TurnResult> {
  // TODO 1: 지금은 모델이 도구를 계속 부르면 끝없이 돌아요. 모델을 MAX_ITERATIONS번까지만 부르고,
  //   넘으면 { status: "stopped", reason: "..." }를 돌려주세요.
  while (true) {
    conv.iteration++;
    const response = await createMessage({
      model: MODEL,
      max_tokens: 4000,
      system: conv.system,
      tools: toolDefinitions,
      messages: conv.messages,
      output_config: { effort: "low" }, // 간단한 조회가 대부분이라 생각을 적게 하게 해요.
    });
    conv.usage.input_tokens += response.usage.input_tokens;
    conv.usage.output_tokens += response.usage.output_tokens;
    trace.push({
      type: "model",
      iteration: conv.iteration,
      request: { message_count: conv.messages.length, last_message: conv.messages.at(-1)! },
      response,
    });
    conv.messages.push({ role: "assistant", content: response.content });

    // TODO 2: 지금은 stop_reason을 보지 않고 도구 호출이 있으면 실행해요.
    //   - "end_turn"이면 답을 돌려줘요.
    //   - "tool_use"일 때만 도구를 실행해요.
    //   - 그 밖(max_tokens, refusal 등)이면 응답이 온전하지 않아요. 이력에 붙이지 말고,
    //     conv.closed에 이유를 적고 { status: "stopped", reason }을 돌려주세요.
    const toolUses = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (toolUses.length === 0) {
      const reply = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
      return { status: "done", reply };
    }

    // TODO 3 (1/2): 지금은 send_notification도 바로 실행해요. 승인이 필요한 도구(needsApproval)는 실행하지 말고
    //   conv.pending = { toolUses: 기다리는 도구 호출들, doneResults: 이미 실행한 결과들 }에 담은 뒤
    //   { status: "approval", toolUses }를 돌려주세요. 나머지 도구는 그대로 실행해요.
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const toolUse of toolUses) results.push(await timed(conv, toolUse, trace));
    conv.messages.push({ role: "user", content: results });
  }
}

async function timed(conv: Conversation, toolUse: Anthropic.ToolUseBlock, trace: TraceEvent[]) {
  const started = performance.now();
  const result = await runTool(toolUse);
  trace.push({
    type: "tool",
    iteration: conv.iteration,
    name: toolUse.name,
    input: toolUse.input,
    result: String(result.content),
    is_error: result.is_error === true,
    ms: Math.round(performance.now() - started),
  });
  return result;
}
