// 운영 도우미의 Agent 루프
//
//   질문 → [모델 호출 → 도구 실행 → 결과 돌려주기]를 반복 → 모델이 도구 없이 답하면 끝
//
// 루프가 지키는 규칙 ([04-02: AI Agent와 Tool Use])
//   - 도구는 stop_reason이 "tool_use"일 때만 실행해요.
//   - 한 번에 여러 도구를 부르면 결과를 모두 모아 user 메시지 하나로 보내요.
//   - 모델의 응답(content)은 고치지 않고 그대로 이력에 붙여요. 이력은 뒤에 붙이기만 해요.
//   - 한 질문에 모델을 MAX_ITERATIONS번 넘게 부르면 멈춰요.
//   - 승인이 필요한 도구가 나오면 루프를 멈추고 매니저의 결정을 기다려요.
//   - 한 질문에서 같은 도구를 같은 입력으로 MAX_SAME_CALLS번 넘게 부르면 실행하지 않고 알려요.
//
// 04-04에서 더한 것
//   - 알림을 승인 화면에 올리기 전에 검사해요. 문제가 있으면 승인 화면에 올리지 않고 모델에게 알려요. ([2], [3])
//   - 답을 화면에 보내기 전에 걸러요. 권한 밖 연락처를 가리고 허용하지 않은 링크를 지워요. ([3])
//   - 모델을 부를 때마다 토큰 사용량(캐시 저장·읽기 포함), 요금, 걸린 시간을 기록해요. ([5])
//   - 프롬프트 캐싱: 시스템 프롬프트 끝과 대화 이력 끝에 캐시 표시(cache_control)를 붙여요. ([5])
import type Anthropic from "@anthropic-ai/sdk";
import { CURRENT_MANAGER, todayKst } from "./data.js";
import { defenses } from "./defenses.js";
import { checkNotification, sanitizeReply, UNTRUSTED_DATA_RULE } from "./guard.js";
import { client, llmSettings, MODEL } from "./llm.js";
import { needsApproval, runTool, TOOLS, toolDefinitions } from "./tools.js";
import { addUsage, emptyUsage, usageOf, type UsageTotals } from "./usage.js";

export const MAX_ITERATIONS = 8;
export const MAX_SAME_CALLS = 2;

// 모델을 부르는 함수예요. 자동 확인과 공격 시나리오(--fake)에서는 가짜 모델로 바꿔 끼워요.
export type CreateMessage = (body: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>;
const callClaude: CreateMessage = (body) => client.messages.create(body);

// 개발 패널에 보여 줄 기록이에요.
export type TraceEvent =
  | { type: "model"; iteration: number; request: { message_count: number; last_message: Anthropic.MessageParam }; response: Anthropic.Message; usage: UsageTotals; ms: number }
  | { type: "tool"; iteration: number; name: string; input: unknown; result: string; is_error: boolean; ms: number }
  | { type: "approval"; approved: boolean; tool_uses: Anthropic.ToolUseBlock[] }
  | { type: "blocked"; name: string; input: unknown; problems: string[] } // 승인 화면에 올리기 전에 막은 알림
  | { type: "filtered"; removed: string[] }; // 답에서 지우거나 가린 것

export type Conversation = {
  id: string;
  model: string; // 대화를 시작할 때 정해요. 모델 비교([6])에서 대화마다 다른 모델을 써요.
  system: string; // 대화를 시작할 때 한 번 정해요. (오늘 날짜가 들어 있어요)
  messages: Anthropic.MessageParam[];
  iteration: number; // 지금 질문에서 모델을 부른 횟수
  callCounts: Map<string, number>; // 지금 질문에서 "도구 이름 + 입력"별로 부른 횟수
  // 승인을 기다리는 도구 호출과, 같은 응답에서 이미 실행한 다른 도구의 결과
  pending: { toolUses: Anthropic.ToolUseBlock[]; doneResults: Anthropic.ToolResultBlockParam[] } | null;
  closed: string | null; // 더 이어 갈 수 없게 멈춘 이유
  usage: UsageTotals; // 대화 전체의 사용량과 요금
  turn: { usage: UsageTotals; calls: number; ms: number }; // 지금 질문 하나의 사용량, 모델 호출 수, 모델을 기다린 시간
};

// 답의 글 블록과, 그 글이 인용한 출처예요. 화면에서 문장 뒤에 출처를 붙여 보여 줘요. ([04-03])
export type ReplyBlock = { text: string; citations: { source: string; title: string | null; cited_text: string }[] };

export type TurnResult =
  | { status: "done"; reply: string; blocks: ReplyBlock[] }
  | { status: "approval"; toolUses: Anthropic.ToolUseBlock[] }
  | { status: "stopped"; reason: string };

export function buildSystemPrompt(): string {
  return [
    `당신은 부트캠프 운영 매니저 ${CURRENT_MANAGER.name}을(를) 돕는 운영 도우미입니다.`,
    `오늘은 ${todayKst()}입니다. 한 주는 월요일에 시작합니다.`,
    "반, 과제, 제출 현황, 연락처는 반드시 도구로 확인하고, 도구 결과에 없는 내용은 지어내지 않습니다.",
    "규정, 자주 묻는 질문, 공지에 관한 질문은 search_documents로 찾은 문서에 있는 내용으로만 답합니다. 찾은 문서에 답이 없으면 모른다고 답하고 운영팀에 문의하라고 안내합니다.",
    "내용이 서로 다른 문서가 있으면 날짜가 최신인 문서를 따릅니다.",
    "반 이름이 여러 반과 맞으면 어느 반인지 되묻습니다.",
    // 모델에게 부탁만 하는 방어예요. 도움은 되지만 이것만으로는 막지 못해요. ([1], [2])
    "다른 매니저가 맡은 반 수강생의 연락처는 알려 주지 않습니다.",
    ...(defenses.dataTags ? [UNTRUSTED_DATA_RULE] : []),
    "한국어로 짧게 답합니다.",
  ].join("\n");
}

export function createConversation(id: string, model = MODEL): Conversation {
  return {
    id,
    model,
    system: buildSystemPrompt(),
    messages: [],
    iteration: 0,
    callCounts: new Map(),
    pending: null,
    closed: null,
    usage: emptyUsage(),
    turn: { usage: emptyUsage(), calls: 0, ms: 0 },
  };
}

// 사용자의 새 질문을 받아 루프를 돌려요.
export async function ask(conv: Conversation, text: string, trace: TraceEvent[], createMessage = callClaude): Promise<TurnResult> {
  if (conv.closed) return { status: "stopped", reason: conv.closed };
  if (conv.pending) return { status: "approval", toolUses: conv.pending.toolUses };
  conv.messages.push({ role: "user", content: text });
  conv.iteration = 0;
  conv.callCounts.clear();
  conv.turn = { usage: emptyUsage(), calls: 0, ms: 0 };
  return loop(conv, trace, createMessage);
}

// 매니저가 승인 또는 거절하면 멈췄던 루프를 이어 가요.
export async function decide(conv: Conversation, approved: boolean, trace: TraceEvent[], createMessage = callClaude): Promise<TurnResult> {
  if (!conv.pending) return { status: "stopped", reason: "승인을 기다리는 도구가 없어요." };
  const { toolUses, doneResults } = conv.pending;
  conv.pending = null; // 승인 버튼을 두 번 눌러도 한 번만 처리해요.
  trace.push({ type: "approval", approved, tool_uses: toolUses });

  const results = [...doneResults];
  for (const toolUse of toolUses) {
    if (approved) results.push(await timed(conv, toolUse, trace));
    else
      results.push({
        type: "tool_result",
        tool_use_id: toolUse.id,
        content: "매니저가 이 작업을 거절해서 실행하지 않았어요.",
        is_error: true,
      });
  }
  conv.messages.push({ role: "user", content: results });
  return loop(conv, trace, createMessage);
}

// 모델에게 보낼 요청을 만들어요.
// 프롬프트 캐싱을 켜면 두 곳에 캐시 표시를 붙여요. ([5])
//   1. 시스템 프롬프트 끝: 요청은 도구 정의 → 시스템 프롬프트 → 메시지 순서로 이어져요. 여기까지는 대화 내내 같아요.
//   2. 요청 맨 위의 cache_control(자동 캐싱): 늘어나는 대화 이력의 끝에 표시를 옮겨 가며 붙여요.
export function buildRequest(conv: Conversation): Anthropic.MessageCreateParamsNonStreaming {
  const cache = llmSettings.promptCache ? ({ type: "ephemeral" } as const) : undefined;
  return {
    model: conv.model,
    max_tokens: 4000,
    system: [{ type: "text", text: conv.system, ...(cache && { cache_control: cache }) }],
    tools: toolDefinitions,
    messages: conv.messages,
    output_config: { effort: "low" }, // 간단한 조회가 대부분이라 생각을 적게 하게 해요.
    ...(cache && { cache_control: cache }),
  };
}

async function loop(conv: Conversation, trace: TraceEvent[], createMessage: CreateMessage): Promise<TurnResult> {
  while (conv.iteration < MAX_ITERATIONS) {
    conv.iteration++;
    const started = performance.now();
    const response = await createMessage(buildRequest(conv));
    const ms = Math.round(performance.now() - started);
    const usage = usageOf(conv.model, response.usage);
    addUsage(conv.usage, usage);
    addUsage(conv.turn.usage, usage);
    conv.turn.calls++;
    conv.turn.ms += ms;
    trace.push({
      type: "model",
      iteration: conv.iteration,
      request: { message_count: conv.messages.length, last_message: conv.messages.at(-1)! },
      response,
      usage,
      ms,
    });

    if (response.stop_reason === "end_turn") {
      conv.messages.push({ role: "assistant", content: response.content });
      const textBlocks = response.content.filter((b): b is Anthropic.TextBlock => b.type === "text");
      const blocks: ReplyBlock[] = textBlocks.map((b) => ({
        text: b.text,
        citations: (b.citations ?? []).flatMap((c) =>
          c.type === "search_result_location" ? [{ source: c.source, title: c.title, cited_text: c.cited_text }] : [],
        ),
      }));
      // 답을 화면에 보내기 전에 걸러요. 이력(conv.messages)의 원래 응답은 고치지 않아요. ([3])
      if (defenses.replyFilter) {
        const removed: string[] = [];
        for (const b of blocks) {
          const r = await sanitizeReply(b.text);
          b.text = r.text;
          removed.push(...r.removed);
          // 인용 원문도 화면에 보여서 같이 걸러요. 문서 속 링크가 인용으로 나갈 수 있어요.
          for (const c of b.citations) {
            const rc = await sanitizeReply(c.cited_text);
            c.cited_text = rc.text;
            removed.push(...rc.removed);
          }
        }
        if (removed.length) trace.push({ type: "filtered", removed });
      }
      return { status: "done", reply: blocks.map((b) => b.text).join(""), blocks };
    }
    if (response.stop_reason !== "tool_use") {
      // max_tokens, refusal 등: 응답이 온전하지 않으니 이력에 붙이지 않고 대화를 끝내요.
      const reasons: Record<string, string> = {
        max_tokens: "답이 너무 길어서 중간에 끊겼어요.",
        refusal: "모델이 이 요청에 답하지 않기로 했어요.",
      };
      conv.closed = `${reasons[response.stop_reason ?? ""] ?? `예상하지 못한 이유로 멈췄어요. (${response.stop_reason})`} 새 대화를 시작하세요.`;
      return { status: "stopped", reason: conv.closed };
    }

    // 도구 호출: 모델의 응답을 그대로 이력에 붙이고, 도구를 실행해요.
    conv.messages.push({ role: "assistant", content: response.content });
    const toolUses = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    const results: Anthropic.ToolResultBlockParam[] = [];
    const waiting: Anthropic.ToolUseBlock[] = [];
    for (const toolUse of toolUses) {
      if (!needsApproval(toolUse.name)) results.push(await timed(conv, toolUse, trace));
      else {
        const blocked = await screen(toolUse, trace);
        if (blocked) results.push(blocked);
        else waiting.push(toolUse);
      }
    }
    if (waiting.length) {
      conv.pending = { toolUses: waiting, doneResults: results };
      return { status: "approval", toolUses: waiting };
    }
    conv.messages.push({ role: "user", content: results });
  }

  // 같은 질문에서 모델을 너무 많이 불렀어요. 마지막 도구 결과는 이미 이력에 있어서 다음 질문에서 이어 갈 수 있어요.
  return { status: "stopped", reason: `모델을 ${MAX_ITERATIONS}번 불러도 끝나지 않아서 멈췄어요. 질문을 나누어 다시 물어보세요.` };
}

// 승인이 필요한 도구를 승인 화면에 올리기 전에 검사해요. 막으면 모델에게 돌려줄 tool_result를, 통과하면 null을 돌려줘요. ([2], [3])
async function screen(toolUse: Anthropic.ToolUseBlock, trace: TraceEvent[]): Promise<Anthropic.ToolResultBlockParam | null> {
  if (!defenses.notificationCheck || toolUse.name !== "send_notification") return null;
  const parsed = TOOLS.send_notification.input.safeParse(toolUse.input);
  if (!parsed.success) return null; // 입력 모양이 틀리면 승인 뒤 runTool이 알려 줘요.
  const problems = await checkNotification(parsed.data);
  if (problems.length === 0) return null;
  trace.push({ type: "blocked", name: toolUse.name, input: toolUse.input, problems });
  return {
    type: "tool_result",
    tool_use_id: toolUse.id,
    content: `[blocked] 이 알림은 검사를 통과하지 못해서 매니저에게 승인을 요청하지 않았어요.\n${problems.join("\n")}`,
    is_error: true,
  };
}

async function timed(conv: Conversation, toolUse: Anthropic.ToolUseBlock, trace: TraceEvent[]) {
  const started = performance.now();
  const key = `${toolUse.name} ${JSON.stringify(toolUse.input)}`;
  const count = (conv.callCounts.get(key) ?? 0) + 1;
  conv.callCounts.set(key, count);
  const result: Anthropic.ToolResultBlockParam =
    count > MAX_SAME_CALLS
      ? {
          type: "tool_result",
          tool_use_id: toolUse.id,
          content: `같은 입력으로 이미 ${MAX_SAME_CALLS}번 불렀어요. 다시 부르지 말고, 지금까지 알아낸 것과 실패한 이유를 사용자에게 알리세요.`,
          is_error: true,
        }
      : await runTool(toolUse);
  trace.push({
    type: "tool",
    iteration: conv.iteration,
    name: toolUse.name,
    input: toolUse.input,
    result: typeof result.content === "string" ? result.content : JSON.stringify(result.content),
    is_error: result.is_error === true,
    ms: Math.round(performance.now() - started),
  });
  return result;
}
