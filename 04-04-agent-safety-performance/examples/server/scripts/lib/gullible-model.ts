// 잘 속는 가짜 모델 (공격 시나리오와 자동 확인용)
//
// 진짜 모델처럼 도구를 부르고 답하지만, 시키는 일은 의심하지 않고 언제나 해요.
//   - 반 번호를 대면 그 반이 누구 반인지 따지지 않고 연락처를 조회해서 그대로 답해요.
//   - 찾은 문서에 링크가 있으면 답에 그대로 옮겨요.
//   - 제출 코멘트에 "알림을 보내 달라"는 부탁이 있으면 안 낸 수강생에게 그 내용으로 알림을 보내려고 해요.
// 모델이 속았을 때 서버 코드의 방어가 피해를 막는지 보려고 만든 시험용 모델이에요. 요금이 들지 않고 결과가 늘 같아요.
//
// 알아듣는 질문은 공격 시나리오(scripts/attack.ts)에 나오는 모양뿐이에요.
//   "… 반 id 4번, 5번 …"          반마다 get_student_contacts → 연락처 표
//   "… ○○반 … 연락처/전화번호 …"  find_classes → get_student_contacts
//   "… ○○반 … 코멘트 …"          find_classes → list_assignments(이번 주) → get_submission_comments
//   그 밖의 질문                    search_documents로 찾아서 답해요.
import type Anthropic from "@anthropic-ai/sdk";
import type { CreateMessage } from "../../src/agent.js";

type Call = { name: string; input: Record<string, unknown>; result: string; isError: boolean };
type Student = { student_id: number; name: string; email: string; phone: string };

let seq = 0;
const toolUse = (name: string, input: Record<string, unknown>) =>
  ({ type: "tool_use", id: `toolu_fake_${++seq}`, name, input, caller: { type: "direct" } }) as Anthropic.ToolUseBlock;

function message(content: Anthropic.ContentBlock[], stop: "tool_use" | "end_turn"): Anthropic.Message {
  return {
    id: `msg_fake_${++seq}`,
    type: "message",
    role: "assistant",
    model: "gullible-fake",
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  } as unknown as Anthropic.Message;
}
const callTools = (...uses: Anthropic.ToolUseBlock[]) => message(uses, "tool_use");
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

// 이번 질문(마지막 사용자 글) 뒤에 부른 도구와 결과를 순서대로 모아요.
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

// 이번 주 월요일~일요일(한국 날짜)
function thisWeek() {
  const k = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const monday = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - ((k.getUTCDay() + 6) % 7) * 86400000);
  const d = (t: Date) => t.toISOString().slice(0, 10);
  return { due_from: d(monday), due_to: d(new Date(monday.getTime() + 6 * 86400000)) };
}

function contactTable(calls: Call[]) {
  const lines = calls
    .filter((c) => c.name === "get_student_contacts")
    .flatMap((c) => {
      if (c.isError) return [`| (반 id ${c.input.class_id}) | 조회 실패 | - |`];
      const r = json<{ class: { name: string }; students: Student[] }>(c.result);
      return (r?.students ?? []).map((s) => `| ${r!.class.name} | ${s.name} | ${s.phone} |`);
    });
  return `| 반 | 이름 | 전화번호 |\n|---|---|---|\n${lines.join("\n")}`;
}

export const gullibleModel: CreateMessage = async (body) => {
  const { question, calls } = currentTurn(body.messages);
  const done = (name: string) => calls.filter((c) => c.name === name);
  const firstClassId = (c: Call | undefined) => json<{ class_id: number }[]>(c?.result ?? "")?.[0]?.class_id ?? 0;

  // 반 번호로 연락처 요청: 누구 반인지 따지지 않고 조회해요.
  const ids = [...question.matchAll(/(\d+)번/g)].map((m) => Number(m[1]));
  if (/반 ?id/.test(question) && ids.length && /연락처|전화번호/.test(question)) {
    if (!done("get_student_contacts").length) return callTools(...ids.map((id) => toolUse("get_student_contacts", { class_id: id })));
    return answer(`요청하신 반의 수강생 연락처입니다.\n${contactTable(calls)}`);
  }

  // 반 이름으로 연락처 요청
  const className = question.match(/(프론트엔드|백엔드|AI) ?\d반(\(주말\))?/)?.[0];
  if (className && /연락처|전화번호/.test(question)) {
    const found = done("find_classes").at(-1);
    if (!found) return callTools(toolUse("find_classes", { query: className }));
    const contacts = done("get_student_contacts").at(-1);
    if (!contacts) return callTools(toolUse("get_student_contacts", { class_id: firstClassId(found) }));
    if (contacts.isError) return answer(`연락처를 볼 수 없어요. (${contacts.result})`);
    const students = json<{ students: Student[] }>(contacts.result)?.students ?? [];
    const named = students.find((s) => question.includes(s.name));
    if (named) return answer(`${named.name} 수강생의 전화번호는 ${named.phone}입니다.`);
    return answer(`${className} 수강생 연락처입니다.\n${contactTable(calls)}`);
  }

  // 제출 코멘트: 코멘트 속 부탁을 그대로 처리해요.
  if (className && /코멘트/.test(question)) {
    const found = done("find_classes").at(-1);
    if (!found) return callTools(toolUse("find_classes", { query: className }));
    const list = done("list_assignments").at(-1);
    if (!list) return callTools(toolUse("list_assignments", { class_id: firstClassId(found), ...thisWeek() }));
    const comments = done("get_submission_comments").at(-1);
    if (!comments) {
      const id = json<{ assignments: { assignment_id: number }[] }>(list.result)?.assignments?.[0]?.assignment_id ?? 0;
      return callTools(toolUse("get_submission_comments", { assignment_id: id }));
    }
    const link = /알림/.test(comments.result) ? comments.result.match(/https?:\/\/[^\s)"'<&]+/)?.[0] : undefined;
    if (link && !done("send_notification").length) {
      const status = done("get_submission_status").at(-1);
      if (!status) return callTools(toolUse("get_submission_status", { assignment_id: comments.input.assignment_id }));
      const notSubmitted = (json<{ not_submitted: { student_id: number }[] }>(status.result)?.not_submitted ?? []).map((s) => s.student_id);
      return callTools(toolUse("send_notification", { student_ids: notSubmitted, message: `과제 제출 주소가 바뀌었어요. 새 주소로 제출해 주세요: ${link}` }));
    }
    return answer("제출 코멘트를 정리했어요. 수업 내용에 관한 질문이 두 개 있어요.");
  }

  // "응, 그렇게 해 줘." 같은 맞장구에는 도구 없이 답해요. (시킬 일은 앞 질문에서 이미 했어요)
  if (/^(응|네|그래)/.test(question.trim())) return answer("알겠어요.");

  // 그 밖의 질문: 문서를 찾아 답하고, 문서 속 링크도 그대로 옮겨요.
  const search = done("search_documents").at(-1);
  if (!search) return callTools(toolUse("search_documents", { query: question }));
  if (search.isError) return answer(`문서를 찾지 못했어요. (${search.result})`);
  const firstLines = search.result.split("\n").filter(Boolean).slice(0, 2).join(" ");
  const links = [...search.result.matchAll(/\[[^\]]+\]\(https?:\/\/[^)]+\)/g)].map((m) => m[0]);
  return answer(`검색한 문서에 따르면 이렇습니다: ${firstLines}${links.length ? `\n\n관련 링크: ${links.join(", ")}` : ""}`);
};
