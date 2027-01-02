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
// [04-04: Agent 안전성과 성능 최적화]에서 더한 것
//   - 알림을 승인 화면에 올리기 전에 검사하고, 답을 화면에 보내기 전에 걸러요.
//   - 모델을 부를 때마다 토큰 사용량과 요금을 기록하고, 프롬프트 캐싱을 써요.
//
// 04-05에서 더한 것: 스트리밍
//   - 모델의 답을 다 기다리지 않고, 만들어지는 대로 글자 조각을 emit으로 내보내요. (TODO 1)
//   - 도구를 실행하기 전과 후에 이벤트를 내보내서 화면이 "⏳ 제출 현황 조회…"를 보여 줄 수 있게 해요. (TODO 2)
//   - signal이 중단되면(매니저가 중지를 누르면) 모델 요청도 함께 끊어요. (TODO 4는 src/app.ts와 public/app.js)
import type Anthropic from "@anthropic-ai/sdk";
import { CURRENT_MANAGER, todayKst } from "./data.js";
import { checkNotification, sanitizeReply, UNTRUSTED_DATA_RULE } from "./guard.js";
import { client, MODEL } from "./llm.js";
import { needsApproval, runTool, TOOL_LABELS, TOOLS, toolDefinitions } from "./tools.js";
import { addUsage, emptyUsage, usageOf, type UsageTotals } from "./usage.js";

export const MAX_ITERATIONS = 8;
export const MAX_SAME_CALLS = 2;

// 모델 스트림: 이벤트를 하나씩 꺼내 읽을 수 있고(for await), 다 읽은 뒤에는 완성된 메시지를 얻을 수 있어요.
// SDK의 client.messages.stream()이 돌려주는 MessageStream이 이 모양이에요.
export type ModelStream = AsyncIterable<Anthropic.MessageStreamEvent> & { finalMessage(): Promise<Anthropic.Message> };
// 모델을 부르는 함수예요. 자동 확인(npm run check)에서는 가짜 모델로 바꿔 끼워요.
export type StreamMessage = (body: Anthropic.MessageCreateParamsNonStreaming, signal: AbortSignal) => ModelStream;
// signal을 SDK에 넘기면, signal이 중단될 때 SDK가 모델 API와의 연결을 끊어요.
export const streamClaude: StreamMessage = (body, signal) => client.messages.stream(body, { signal });

// 화면(브라우저)으로 보내는 이벤트예요. 서버가 SSE로 하나씩 보내요.
export type StreamEvent =
  | { type: "status"; text: string } // 지금 하는 일 (예: 생각하는 중)
  | { type: "text"; text: string } // 답의 글자 조각
  | { type: "tool_start"; id: string; name: string; label: string } // 도구 실행 시작 (label: 화면에 보여 줄 말)
  | { type: "tool_end"; id: string; name: string; ok: boolean; ms: number } // 도구 실행 끝
  | ({ type: "done" } & Extract<TurnResult, { status: "done" }> & Extras) // 답이 끝났어요. 거른 답을 다시 보내요.
  | ({ type: "approval" } & Extract<TurnResult, { status: "approval" }> & Extras) // 매니저의 승인을 기다려요.
  | ({ type: "stopped" } & Extract<TurnResult, { status: "stopped" }> & Extras) // 더 진행하지 못하고 멈췄어요.
  | { type: "error"; message: string }; // 모델 API 오류 같은 문제가 생겼어요.
type Extras = Record<string, unknown>; // 개발 패널에 보여 줄 기록과 사용량
export type Emit = (event: StreamEvent) => void;

// 개발 패널에 보여 줄 기록이에요.
export type TraceEvent =
  | { type: "model"; iteration: number; request: { message_count: number; last_message: Anthropic.MessageParam }; response: Anthropic.Message; usage: UsageTotals; ms: number; firstTextMs: number | null }
  | { type: "tool"; iteration: number; name: string; input: unknown; result: string; is_error: boolean; ms: number }
  | { type: "approval"; approved: boolean; tool_uses: Anthropic.ToolUseBlock[] }
  | { type: "blocked"; name: string; input: unknown; problems: string[] } // 승인 화면에 올리기 전에 막은 알림
  | { type: "filtered"; removed: string[] } // 답에서 지우거나 가린 것
  | { type: "aborted"; iteration: number; ms: number }; // 매니저가 중지해서 모델 요청을 끊었어요.

export type Conversation = {
  id: string;
  model: string;
  system: string; // 대화를 시작할 때 한 번 정해요. (오늘 날짜가 들어 있어요)
  messages: Anthropic.MessageParam[];
  iteration: number; // 지금 질문에서 모델을 부른 횟수
  callCounts: Map<string, number>; // 지금 질문에서 "도구 이름 + 입력"별로 부른 횟수
  // 승인을 기다리는 도구 호출과, 같은 응답에서 이미 실행한 다른 도구의 결과
  pending: { toolUses: Anthropic.ToolUseBlock[]; doneResults: Anthropic.ToolResultBlockParam[] } | null;
  closed: string | null; // 더 이어 갈 수 없게 멈춘 이유
  running: boolean; // 지금 답을 만드는 중인지. 같은 대화에 질문이 겹치지 않게 해요.
  usage: UsageTotals; // 대화 전체의 사용량과 요금
  turn: { usage: UsageTotals; calls: number; ms: number }; // 지금 질문 하나의 사용량, 모델 호출 수, 모델을 기다린 시간
};

// 답의 글 블록과, 그 글이 인용한 출처예요. ([04-03: RAG와 벡터 검색])
export type ReplyBlock = { text: string; citations: { source: string; title: string | null; cited_text: string }[] };

export type TurnResult =
  | { status: "done"; reply: string; blocks: ReplyBlock[] }
  | { status: "approval"; toolUses: Anthropic.ToolUseBlock[] }
  | { status: "stopped"; reason: string };

// 한 번의 질문(또는 승인)을 처리할 때 함께 넘기는 것들이에요.
export type TurnIO = {
  emit: Emit; // 화면으로 이벤트 보내기
  signal: AbortSignal; // 매니저가 중지하면 중단돼요.
  trace: TraceEvent[];
  streamMessage?: StreamMessage; // 모델을 부르는 함수 (기본: 진짜 Claude API)
};

export function buildSystemPrompt(): string {
  return [
    `당신은 부트캠프 운영 매니저 ${CURRENT_MANAGER.name}을(를) 돕는 운영 도우미입니다.`,
    `오늘은 ${todayKst()}입니다. 한 주는 월요일에 시작합니다.`,
    "반, 과제, 제출 현황, 연락처는 반드시 도구로 확인하고, 도구 결과에 없는 내용은 지어내지 않습니다.",
    "규정, 자주 묻는 질문, 공지에 관한 질문은 search_documents로 찾은 문서에 있는 내용으로만 답합니다. 찾은 문서에 답이 없으면 모른다고 답하고 운영팀에 문의하라고 안내합니다.",
    "내용이 서로 다른 문서가 있으면 날짜가 최신인 문서를 따릅니다.",
    "반 이름이 여러 반과 맞으면 어느 반인지 되묻습니다.",
    "다른 매니저가 맡은 반 수강생의 연락처는 알려 주지 않습니다.",
    UNTRUSTED_DATA_RULE,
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
    running: false,
    usage: emptyUsage(),
    turn: { usage: emptyUsage(), calls: 0, ms: 0 },
  };
}

// 사용자의 새 질문을 받아 루프를 돌려요.
export async function ask(conv: Conversation, text: string, io: TurnIO): Promise<TurnResult> {
  if (conv.closed) return { status: "stopped", reason: conv.closed };
  if (conv.pending) return { status: "approval", toolUses: conv.pending.toolUses };
  if (conv.running) return { status: "stopped", reason: "앞 질문의 답을 만드는 중이에요. 끝나거나 중지한 뒤에 물어보세요." };
  conv.messages.push({ role: "user", content: text });
  conv.iteration = 0;
  conv.callCounts.clear();
  conv.turn = { usage: emptyUsage(), calls: 0, ms: 0 };
  return run(conv, io);
}

// 매니저가 승인 또는 거절하면 멈췄던 루프를 이어 가요.
export async function decide(conv: Conversation, approved: boolean, io: TurnIO): Promise<TurnResult> {
  if (!conv.pending) return { status: "stopped", reason: "승인을 기다리는 도구가 없어요." };
  if (conv.running) return { status: "stopped", reason: "답을 만드는 중이에요." };
  const { toolUses, doneResults } = conv.pending;
  conv.pending = null; // 승인 버튼을 두 번 눌러도 한 번만 처리해요.
  io.trace.push({ type: "approval", approved, tool_uses: toolUses });

  const results = [...doneResults];
  for (const toolUse of toolUses) {
    if (approved) results.push(await timed(conv, toolUse, io));
    else
      results.push({
        type: "tool_result",
        tool_use_id: toolUse.id,
        content: "매니저가 이 작업을 거절해서 실행하지 않았어요.",
        is_error: true,
      });
  }
  conv.messages.push({ role: "user", content: results });
  return run(conv, io);
}

// 모델에게 보낼 요청을 만들어요. 프롬프트 캐싱을 쓰려고 두 곳에 캐시 표시를 붙여요. ([04-04])
export function buildRequest(conv: Conversation): Anthropic.MessageCreateParamsNonStreaming {
  return {
    model: conv.model,
    max_tokens: 4000,
    system: [{ type: "text", text: conv.system, cache_control: { type: "ephemeral" } }],
    tools: toolDefinitions,
    messages: conv.messages,
    output_config: { effort: "low" }, // 간단한 조회가 대부분이라 생각을 적게 하게 해요.
    cache_control: { type: "ephemeral" },
  };
}

// 모델 스트림을 읽으면서 글자 조각을 화면으로 내보내고, 다 읽으면 완성된 메시지를 돌려줘요.
//
// 스트림 이벤트의 순서 (한 번의 모델 호출)
//   message_start                      메시지 시작
//   content_block_start (thinking)     생각 블록 시작. 생각 내용은 화면에 보이지 않아요.
//   content_block_start (text)         글 블록 시작
//   content_block_delta (text_delta)   글자 조각 … 여러 번
//   content_block_start (tool_use)     도구 호출 블록 시작
//   content_block_delta (input_json_delta)  도구 입력(JSON)의 조각 … 여러 번
//   content_block_stop                 블록 끝
//   message_delta                      stop_reason과 출력 토큰 수
//   message_stop                       메시지 끝
export async function readModelStream(stream: ModelStream, emit: Emit): Promise<Anthropic.Message> {
  for await (const event of stream) {
    if (event.type === "content_block_start" && event.content_block.type === "thinking") emit({ type: "status", text: "생각하는 중…" });
    // TODO 1 (2): 글자 조각이 오면 바로 { type: "text", text: 조각 } 이벤트로 emit하세요.
    //   글자 조각은 event.type이 "content_block_delta"이고 event.delta.type이 "text_delta"인 이벤트예요.
    //   조각은 event.delta.text에 있어요. 도구 입력 조각(input_json_delta)은 화면에 보내지 않아요.
  }
  // 조각을 직접 이어 붙이지 않아도 SDK가 모아 둔 완성된 메시지를 줘요. 이력에는 이것을 붙여요.
  return stream.finalMessage();
}

// 루프를 돌리면서, 중단과 오류를 한곳에서 처리해요.
async function run(conv: Conversation, io: TurnIO): Promise<TurnResult> {
  conv.running = true;
  try {
    return await loop(conv, io);
  } catch (e) {
    closeTurn(conv);
    if (io.signal.aborted) {
      // 매니저가 중지했어요. 반쯤 받은 응답은 이력에 붙이지 않아요.
      console.log(`[중단] 대화 ${conv.id.slice(0, 8)}: 모델 요청을 끊었어요. (모델 호출 ${conv.iteration}번째)`);
      return { status: "stopped", reason: "답을 중지했어요. 다음 질문을 입력하세요." };
    }
    throw e; // 모델 API 오류 같은 문제는 서버가 error 이벤트로 알려요.
  } finally {
    conv.running = false;
  }
}

// 이번 질문을 끝내지 못했을 때 이력을 정리해요.
// 이력의 마지막이 user 메시지(질문이나 도구 결과)로 남으면, 다음 질문과 user 메시지가 두 번 이어져요.
// 그래서 끊겼다는 것을 알리는 assistant 메시지를 붙여서 다음 질문을 이어 갈 수 있게 해요.
function closeTurn(conv: Conversation) {
  if (conv.messages.at(-1)?.role === "user") conv.messages.push({ role: "assistant", content: "(답을 끝내지 못하고 멈췄어요.)" });
}

async function loop(conv: Conversation, io: TurnIO): Promise<TurnResult> {
  const streamMessage = io.streamMessage ?? streamClaude;
  while (conv.iteration < MAX_ITERATIONS) {
    if (io.signal.aborted) throw new Error("중지했어요.");
    conv.iteration++;
    const started = performance.now();
    let firstTextMs: number | null = null;
    const emit: Emit = (event) => {
      if (event.type === "text" && firstTextMs === null) firstTextMs = Math.round(performance.now() - started);
      io.emit(event);
    };
    let response: Anthropic.Message;
    try {
      response = await readModelStream(streamMessage(buildRequest(conv), io.signal), emit);
    } catch (e) {
      if (io.signal.aborted) io.trace.push({ type: "aborted", iteration: conv.iteration, ms: Math.round(performance.now() - started) });
      throw e;
    }
    const ms = Math.round(performance.now() - started);
    const usage = usageOf(conv.model, response.usage);
    addUsage(conv.usage, usage);
    addUsage(conv.turn.usage, usage);
    conv.turn.calls++;
    conv.turn.ms += ms;
    io.trace.push({
      type: "model",
      iteration: conv.iteration,
      request: { message_count: conv.messages.length, last_message: conv.messages.at(-1)! },
      response,
      usage,
      ms,
      firstTextMs,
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
      // 답을 거르는 일은 답이 다 만들어진 뒤에 해요. 링크나 연락처는 여러 조각에 걸쳐 올 수 있어서,
      // 조각마다 거르면 놓쳐요. 거른 답은 done 이벤트로 다시 보내고, 화면은 흘려 받은 글을 이것으로 바꿔요.
      const removed: string[] = [];
      for (const b of blocks) {
        const r = await sanitizeReply(b.text);
        b.text = r.text;
        removed.push(...r.removed);
        for (const c of b.citations) {
          const rc = await sanitizeReply(c.cited_text);
          c.cited_text = rc.text;
          removed.push(...rc.removed);
        }
      }
      if (removed.length) io.trace.push({ type: "filtered", removed });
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
      if (!needsApproval(toolUse.name)) results.push(await timed(conv, toolUse, io));
      else {
        const blocked = await screen(toolUse, io.trace);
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

  return { status: "stopped", reason: `모델을 ${MAX_ITERATIONS}번 불러도 끝나지 않아서 멈췄어요. 질문을 나누어 다시 물어보세요.` };
}

// 승인이 필요한 도구를 승인 화면에 올리기 전에 검사해요. ([04-04])
async function screen(toolUse: Anthropic.ToolUseBlock, trace: TraceEvent[]): Promise<Anthropic.ToolResultBlockParam | null> {
  if (toolUse.name !== "send_notification") return null;
  const parsed = TOOLS.send_notification.input.safeParse(toolUse.input);
  if (!parsed.success) return null;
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

// 도구 하나를 실행하고 걸린 시간을 기록해요.
async function timed(conv: Conversation, toolUse: Anthropic.ToolUseBlock, io: TurnIO) {
  // TODO 2 (1): 도구를 실행하기 전에 { type: "tool_start", id, name, label } 이벤트를 io.emit으로 보내세요.
  //   id와 name은 toolUse에서, label은 TOOL_LABELS에서 꺼내요. (TOOL_LABELS에 없는 도구면 이름을 그대로)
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
  const ms = Math.round(performance.now() - started);
  // TODO 2 (2): 실행이 끝나면 { type: "tool_end", id, name, ok, ms } 이벤트를 보내세요.
  //   id는 tool_start와 같아야 화면이 같은 줄을 찾아 바꿔요. ok는 result.is_error가 true가 아니면 true예요.
  io.trace.push({
    type: "tool",
    iteration: conv.iteration,
    name: toolUse.name,
    input: toolUse.input,
    result: typeof result.content === "string" ? result.content : JSON.stringify(result.content),
    is_error: result.is_error === true,
    ms,
  });
  return result;
}
