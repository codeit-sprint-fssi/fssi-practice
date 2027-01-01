// 운영 도우미의 Agent 루프 (실습 1)
//
// 실습 1에서는 이 단순한 루프를 그대로 써요. 루프는 [5]에서 자세히 배우고, [7] 실습 2에서 더 안전하게 고쳐요.
//   질문 → [모델 호출 → 도구 실행 → 결과 돌려주기]를 반복 → 모델이 도구 없이 답하면 끝
import type Anthropic from "@anthropic-ai/sdk";
import { CURRENT_MANAGER, todayKst } from "./data.js";
import { client, MODEL } from "./llm.js";
import { runTool, toolDefinitions } from "./tools.js";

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
  pending: { toolUses: Anthropic.ToolUseBlock[]; doneResults: Anthropic.ToolResultBlockParam[] } | null; // 실습 2에서 써요.
  closed: string | null; // 실습 2에서 써요.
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

export async function ask(conv: Conversation, text: string, trace: TraceEvent[], createMessage = callClaude): Promise<TurnResult> {
  conv.messages.push({ role: "user", content: text });
  conv.iteration = 0;

  while (true) {
    conv.iteration++;
    const response = await createMessage({
      model: MODEL,
      max_tokens: 4000,
      system: conv.system,
      tools: toolDefinitions,
      messages: conv.messages,
      output_config: { effort: "low" },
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

    const toolUses = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (toolUses.length === 0) {
      const reply = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
      return { status: "done", reply };
    }

    // TODO 4: 지금은 첫 번째 도구 호출만 실행해요. 모델이 도구를 한 번에 여러 개 부르면 API가 400 오류를 돌려줘요.
    //   도구 호출을 모두 실행하고, 결과를 user 메시지 하나에 모아 보내세요.
    const result = await timed(conv, toolUses[0], trace);
    conv.messages.push({ role: "user", content: [result] });
  }
}

// 실습 2에서 만들어요.
export async function decide(_conv: Conversation, _approved: boolean, _trace: TraceEvent[], _createMessage = callClaude): Promise<TurnResult> {
  return { status: "stopped", reason: "승인 기능은 실습 2에서 만들어요." };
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
