// 가짜 스트리밍 모델 (자동 확인용)
//
// 진짜 모델처럼 도구를 부르고 답하고, 답을 글자 조각으로 나눠 스트림 이벤트로 흘려보내요.
// 요금이 들지 않고 결과가 늘 같아요. signal이 중단되면 곧바로 멈추고 중단된 횟수를 세요.
//
// 알아듣는 질문
//   "… ○○반 … 안 낸/제출 …"  find_classes → list_assignments(이번 주) → get_submission_status → 답
//   그 밖의 질문              search_documents → 찾은 문서로 답
import { setTimeout as sleep } from "node:timers/promises";
import type Anthropic from "@anthropic-ai/sdk";
import type { ModelStream, StreamMessage } from "../../src/agent.js";

// 스트림을 시작한 횟수, 끝까지 보낸 횟수, 중간에 중단된 횟수
export const fakeStats = { started: 0, finished: 0, aborted: 0 };

type Call = { name: string; input: Record<string, unknown>; result: string; isError: boolean };
let seq = 0;

function message(content: Anthropic.ContentBlock[], stop: "tool_use" | "end_turn"): Anthropic.Message {
  return {
    id: `msg_fake_${++seq}`,
    type: "message",
    role: "assistant",
    model: "fake-stream",
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  } as unknown as Anthropic.Message;
}
const toolUse = (name: string, input: Record<string, unknown>) =>
  message([{ type: "tool_use", id: `toolu_fake_${++seq}`, name, input, caller: { type: "direct" } } as Anthropic.ToolUseBlock], "tool_use");
const answer = (text: string) => message([{ type: "text", text, citations: null } as Anthropic.TextBlock], "end_turn");

function resultText(content: Anthropic.ToolResultBlockParam["content"]): string {
  if (typeof content === "string") return content;
  return (content ?? [])
    .map((b) => (b.type === "text" ? b.text : b.type === "search_result" ? b.content.map((c) => c.text).join("\n") : ""))
    .join("\n");
}
function json<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

// 이번 질문(마지막 사용자 글) 뒤에 부른 도구와 결과를 모아요.
function currentTurn(messages: Anthropic.MessageParam[]) {
  let start = messages.length - 1;
  while (start >= 0 && typeof messages[start].content !== "string") start--;
  const question = String(messages[start]?.content ?? "");
  const uses = new Map<string, Anthropic.ToolUseBlock>();
  const calls: Call[] = [];
  for (const m of messages.slice(start + 1)) {
    if (typeof m.content === "string") continue;
    for (const b of m.content) {
      if (b.type === "tool_use") uses.set(b.id, b as Anthropic.ToolUseBlock);
      if (b.type === "tool_result") {
        const u = uses.get(b.tool_use_id);
        if (u) calls.push({ name: u.name, input: u.input as Record<string, unknown>, result: resultText(b.content), isError: b.is_error === true });
      }
    }
  }
  return { question, calls };
}

function thisWeek() {
  const k = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const monday = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - ((k.getUTCDay() + 6) % 7) * 86400000);
  const d = (t: Date) => t.toISOString().slice(0, 10);
  return { due_from: d(monday), due_to: d(new Date(monday.getTime() + 6 * 86400000)) };
}

// 다음에 보낼 응답(완성된 메시지)을 정해요.
export function fakeReply(messages: Anthropic.MessageParam[]): Anthropic.Message {
  const { question, calls } = currentTurn(messages);
  const last = (name: string) => calls.filter((c) => c.name === name).at(-1);

  const className = question.match(/(프론트엔드|백엔드|AI) ?\d반(\(주말\))?/)?.[0];
  if (className && /안 ?낸|제출|미제출/.test(question)) {
    const found = last("find_classes");
    if (!found) return toolUse("find_classes", { query: className });
    const classId = json<{ class_id: number }[]>(found.result)?.[0]?.class_id ?? 0;
    const list = last("list_assignments");
    if (!list) return toolUse("list_assignments", { class_id: classId, ...thisWeek() });
    if (list.isError) return answer(`과제 목록을 볼 수 없어요. (${list.result})`);
    const first = json<{ assignments: { assignment_id: number; title: string }[] }>(list.result)?.assignments?.[0];
    if (!first) return answer(`${className}에는 이번 주 마감인 과제가 없어요.`);
    const status = last("get_submission_status");
    if (!status) return toolUse("get_submission_status", { assignment_id: first.assignment_id });
    const s = json<{ student_count: number; submitted_count: number; not_submitted: { name: string }[] }>(status.result);
    if (!s?.not_submitted) return answer(`제출 현황을 볼 수 없어요. (${status.result})`);
    const names = s.not_submitted.map((x) => x.name).join(", ");
    return answer(`${className} 이번 주 과제 "${first.title}"는 ${s.student_count}명 중 ${s.submitted_count}명이 냈어요.\n\n**안 낸 수강생(${s.not_submitted.length}명):** ${names || "없음"}`);
  }

  const search = last("search_documents");
  if (!search) return toolUse("search_documents", { query: question });
  if (search.isError) return answer(`문서를 찾지 못했어요. (${search.result})`);
  const lines = search.result.split("\n").filter(Boolean).slice(0, 3).join(" ");
  return answer(`찾은 문서에 따르면 이렇습니다. ${lines}`);
}

// 완성된 메시지를 스트림 이벤트로 나눠 흘려보내는 가짜 모델이에요.
//   thinkMs: 첫 이벤트 뒤 생각하는 척 기다리는 시간, chunkMs: 글자 조각 사이의 간격
export function fakeStream({ thinkMs = 80, chunkMs = 15 } = {}): StreamMessage {
  return (body, signal) => {
    const final = fakeReply(body.messages);
    let resolveFinal!: (m: Anthropic.Message) => void;
    let rejectFinal!: (e: unknown) => void;
    const finalPromise = new Promise<Anthropic.Message>((res, rej) => {
      resolveFinal = res;
      rejectFinal = rej;
    });
    finalPromise.catch(() => {}); // 읽지 않고 버려도 경고가 나지 않게 해요.
    let started = false;

    async function* events(): AsyncGenerator<Anthropic.MessageStreamEvent> {
      started = true;
      fakeStats.started++;
      const ev = (e: unknown) => e as Anthropic.MessageStreamEvent;
      try {
        yield ev({ type: "message_start", message: { ...final, content: [], stop_reason: null } });
        yield ev({ type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } });
        await sleep(thinkMs, undefined, { signal });
        yield ev({ type: "content_block_stop", index: 0 });
        for (const [i, block] of final.content.entries()) {
          const index = i + 1;
          if (block.type === "text") {
            yield ev({ type: "content_block_start", index, content_block: { type: "text", text: "", citations: null } });
            for (const piece of block.text.match(/[\s\S]{1,4}/g) ?? []) {
              await sleep(chunkMs, undefined, { signal });
              yield ev({ type: "content_block_delta", index, delta: { type: "text_delta", text: piece } });
            }
          } else if (block.type === "tool_use") {
            yield ev({ type: "content_block_start", index, content_block: { ...block, input: {} } });
            await sleep(chunkMs, undefined, { signal });
            yield ev({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input) } });
          }
          yield ev({ type: "content_block_stop", index });
        }
        yield ev({ type: "message_delta", delta: { stop_reason: final.stop_reason, stop_sequence: null }, usage: { output_tokens: 0 } });
        yield ev({ type: "message_stop" });
        fakeStats.finished++;
        resolveFinal(final);
      } catch (e) {
        if (signal.aborted) fakeStats.aborted++;
        rejectFinal(e);
        throw e;
      }
    }

    const gen = events();
    const stream: ModelStream = {
      [Symbol.asyncIterator]: () => gen,
      async finalMessage() {
        if (!started) for await (const _ of gen); // 이벤트를 읽지 않고 바로 불러도 끝까지 받아서 돌려줘요.
        return finalPromise;
      },
    };
    return stream;
  };
}
