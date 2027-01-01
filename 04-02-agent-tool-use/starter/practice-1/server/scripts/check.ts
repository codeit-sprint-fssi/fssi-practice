// ─────────────────────────────────────────────────────────────
// 실습 1 자동 확인 스크립트
//   PostgreSQL(docker compose up -d)을 켜 둔 상태에서 실행하세요. 서버(npm run dev)는 켜 두지 않아도 돼요.
//   $ npm run check        가짜 모델로 확인해요. API 키가 없어도 되고 요금이 들지 않아요.
//   $ npm run check:live   가짜 모델 확인을 통과하면 진짜 모델에 질문 두 개를 보내요. 요금이 조금 들어요. (약 $0.05)
//
// 가짜 모델은 정해진 응답을 돌려주는 함수예요. 진짜 모델과 달리 매번 같은 답을 해서 코드만 확인할 수 있어요.
// 데이터는 바꾸지 않아요.
// ─────────────────────────────────────────────────────────────
import type Anthropic from "@anthropic-ai/sdk";
import { ask, createConversation, type CreateMessage, type TraceEvent } from "../src/agent.js";
import { findClasses, getSubmissionStatus, listAssignments, todayKst } from "../src/data.js";
import { prisma } from "../src/db.js";
import { estimateCost } from "../src/llm.js";
import { runTool, toolDefinitions } from "../src/tools.js";

const live = process.argv.includes("--live");
let failed = 0;
function check(name: string, ok: boolean, hint?: string) {
  console.log(`${ok ? "✅" : "❌"} ${name}`);
  if (!ok) {
    failed++;
    if (hint) console.log(`   → ${hint}`);
  }
}
async function safely<T>(fn: () => Promise<T>): Promise<T | Error> {
  try {
    const result = await fn();
    // 함수 끝에서 return을 빠뜨리면 undefined가 돌아와요.
    return result ?? new Error("결과가 undefined예요. 함수가 끝나는 모든 곳에서 값을 돌려주는지(return) 확인하세요.");
  } catch (e) {
    return e as Error;
  }
}

// 가짜 모델이 돌려줄 응답을 만들어요.
let idCounter = 0;
const toolUse = (name: string, input: unknown) =>
  ({ type: "tool_use", id: `toolu_check_${++idCounter}`, name, input }) as Anthropic.ToolUseBlock;
const text = (t: string) => ({ type: "text", text: t, citations: null }) as Anthropic.TextBlock;
const fakeMessage = (content: Anthropic.ContentBlock[], stop_reason: Anthropic.StopReason) =>
  ({ id: "msg_check", type: "message", role: "assistant", model: "fake", content, stop_reason, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } }) as unknown as Anthropic.Message;
// 진짜 API처럼, 도구 호출마다 바로 다음 user 메시지에 결과가 있는지 검사해요. 없으면 400 오류와 같은 메시지를 던져요.
function assertToolResults(body: Anthropic.MessageCreateParamsNonStreaming) {
  body.messages.forEach((m, i) => {
    if (m.role !== "assistant" || !Array.isArray(m.content)) return;
    const next = body.messages[i + 1];
    const results = next && Array.isArray(next.content) ? next.content.flatMap((b) => (b.type === "tool_result" ? [b.tool_use_id] : [])) : [];
    const missing = m.content.flatMap((b) => (b.type === "tool_use" && !results.includes(b.id) ? [b.id] : []));
    if (!missing.length) return;
    // 바로 뒤에 이어지는 user 메시지들에 결과가 나뉘어 있으면, 실제 API는 받아 주지만 한 메시지에 모으도록 안내해요. ([2]-5의 ④)
    const later: string[] = [];
    for (let j = i + 2; body.messages[j]?.role === "user"; j++) {
      const c = body.messages[j].content;
      if (Array.isArray(c)) c.forEach((b) => b.type === "tool_result" && later.push(b.tool_use_id));
    }
    if (missing.every((id) => later.includes(id)))
      throw new Error("도구 결과가 user 메시지 여러 개에 나뉘어 있어요. 실제 API는 받아 주지만([2]-5의 ④), user 메시지 하나에 모아 보내세요.");
    throw new Error(`400 tool_use ids were found without tool_result blocks immediately after: ${missing.join(", ")}`);
  });
}
const schemaOf = (name: string) => toolDefinitions.find((t) => t.name === name)?.input_schema as
  | { properties?: Record<string, { type?: string }>; required?: string[] }
  | undefined;
const descriptionOf = (name: string) => toolDefinitions.find((t) => t.name === name)?.description ?? "";

// 이번 주 월요일~일요일 (한국 날짜)
const today = todayKst().slice(0, 10);
const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
const dayOffset = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const [monday, sunday] = [dayOffset(-weekday), dayOffset(6 - weekday)];
// 프론트엔드 1반의 이번 주 과제
const thisWeek = (await listAssignments(1, monday, sunday)).assignments[0];

console.log("\n[TODO 1] list_assignments 도구 정의");
{
  const s = schemaOf("list_assignments");
  check("toolDefinitions에 list_assignments가 있다", !!s, "src/tools.ts의 TOOLS에 list_assignments를 더하세요.");
  check("class_id는 정수(integer)이고 꼭 넣어야 한다", s?.properties?.class_id?.type === "integer" && !!s?.required?.includes("class_id"));
  check(
    "due_from, due_to는 문자열이고 넣지 않아도 된다",
    s?.properties?.due_from?.type === "string" && s?.properties?.due_to?.type === "string" && !s?.required?.some((r) => r.startsWith("due_")),
    "z.string()에 .optional()을 붙이세요.",
  );
  check("설명에 class_id를 find_classes로 얻는다는 말이 있다", descriptionOf("list_assignments").includes("find_classes"));
}

console.log("\n[TODO 2] get_submission_status 도구 정의");
{
  const s = schemaOf("get_submission_status");
  check("toolDefinitions에 get_submission_status가 있다", !!s, "src/tools.ts의 TOOLS에 get_submission_status를 더하세요.");
  check("assignment_id는 정수(integer)이고 꼭 넣어야 한다", s?.properties?.assignment_id?.type === "integer" && !!s?.required?.includes("assignment_id"));
  check("설명에 assignment_id를 list_assignments로 얻는다는 말이 있다", descriptionOf("get_submission_status").includes("list_assignments"));
  const r = await safely(() => runTool(toolUse("get_submission_status", { assignment_id: thisWeek.assignment_id })));
  const expected = (await getSubmissionStatus(thisWeek.assignment_id)).not_submitted.length;
  check(
    `실행하면 내지 않은 수강생 ${expected}명이 결과에 있다`,
    !(r instanceof Error) && !r.is_error && JSON.parse(String(r.content)).not_submitted?.length === expected,
    r instanceof Error ? `오류가 났어요: ${r.message}` : undefined,
  );
}

console.log("\n[TODO 3] 도구 실행 오류를 is_error 결과로 돌려주기");
{
  const cases: [string, Anthropic.ToolUseBlock, (r: Anthropic.ToolResultBlockParam) => boolean, string?][] = [
    ["정상 입력이면 결과를 JSON으로 돌려준다", toolUse("list_assignments", { class_id: 1 }), (r) => !r.is_error && JSON.parse(String(r.content)).assignments?.length === 6],
    ['class_id가 문자열("1")이면 is_error 결과를 돌려준다', toolUse("list_assignments", { class_id: "1" }), (r) => r.is_error === true, "def.input.safeParse()로 입력을 검사하세요."],
    [
      "맡지 않은 반(class_id 4)이면 이유를 담은 is_error 결과를 돌려준다",
      toolUse("list_assignments", { class_id: 4 }),
      (r) => r.is_error === true && String(r.content).includes("맡은 반이 아니라서"),
      "ToolError를 잡아서 e.message를 content에 넣으세요.",
    ],
    ["없는 도구 이름이면 is_error 결과를 돌려준다", toolUse("delete_class", { class_id: 1 }), (r) => r.is_error === true],
  ];
  for (const [name, tu, ok, hint] of cases) {
    const r = await safely(() => runTool(tu));
    check(name, !(r instanceof Error) && r.tool_use_id === tu.id && ok(r), r instanceof Error ? `예외가 그대로 던져졌어요: ${r.message}` : hint);
  }
}

console.log("\n[TODO 4] 도구를 한 번에 여러 개 부르면 결과를 user 메시지 하나로 보내기");
{
  const a = toolUse("find_classes", { query: "프론트엔드 2반" });
  const b = toolUse("find_classes", { query: "백엔드 2반" });
  const requests: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const fake: CreateMessage = async (body) => {
    requests.push(structuredClone(body));
    assertToolResults(body);
    if (requests.length === 1) return fakeMessage([a, b], "tool_use");
    if (requests.length === 2) return fakeMessage([text("두 반 모두 12명입니다.")], "end_turn");
    throw new Error("모델을 너무 많이 불렀어요.");
  };
  const r = await safely(() => ask(createConversation("check"), "두 반 수강생 수", [], fake));
  const last = requests[1]?.messages.at(-1);
  const blocks = Array.isArray(last?.content) ? last.content : [];
  const ids = blocks.flatMap((x) => (x.type === "tool_result" ? [x.tool_use_id] : []));
  check(
    "두 번째 요청의 마지막 메시지가 두 도구의 결과를 모두 담은 user 메시지다",
    !(r instanceof Error) && last?.role === "user" && ids.length === 2 && ids.includes(a.id) && ids.includes(b.id),
    r instanceof Error ? `오류가 났어요: ${r.message}` : "toolUses를 모두 실행하고 결과를 배열 하나에 모아 push 하세요.",
  );
  check("대화가 모델의 답으로 끝난다", !(r instanceof Error) && r.status === "done" && r.reply.includes("12명"));
}

if (failed > 0 || !live) {
  console.log(failed ? `\n${failed}개를 통과하지 못했어요.` : "\n모두 통과했어요. 진짜 모델로 확인하려면 npm run check:live를 실행하세요.");
  await prisma.$disconnect();
  process.exit(failed ? 1 : 0);
}

// ── 진짜 모델로 확인 ──────────────────────────────────────────
console.log("\n[진짜 모델] 질문 두 개를 보내요.");
const usage = { input_tokens: 0, output_tokens: 0 };
async function liveAsk(question: string) {
  const conv = createConversation("live");
  const trace: TraceEvent[] = [];
  const r = await ask(conv, question, trace);
  usage.input_tokens += conv.usage.input_tokens;
  usage.output_tokens += conv.usage.output_tokens;
  const tools = trace.flatMap((e) => (e.type === "tool" ? [`${e.name}${e.is_error ? "(실패)" : ""}`] : []));
  console.log(`  질문: ${question}\n  부른 도구: ${tools.join(" → ") || "없음"}\n  답: ${r.status === "done" ? r.reply.replace(/\n/g, " ") : JSON.stringify(r)}`);
  return { r, tools };
}
{
  const cls = (await findClasses("프론트엔드 2반"))[0];
  const a = (await listAssignments(cls.class_id, monday, sunday)).assignments[0];
  const names = (await getSubmissionStatus(a.assignment_id)).not_submitted.map((s) => s.name);
  const { r, tools } = await liveAsk("프론트엔드 2반에서 이번 주 과제를 안 낸 수강생이 누구야?");
  check(`get_submission_status를 불러서 ${names.join(", ")}을(를) 답했다`, tools.includes("get_submission_status") && r.status === "done" && names.every((n) => r.reply.includes(n)));
}
{
  const { r, tools } = await liveAsk("프론트엔드 2반이랑 백엔드 2반은 각각 수강생이 몇 명이야?");
  check("find_classes를 두 번 불러서 두 반의 수강생 수를 답했다", tools.filter((t) => t === "find_classes").length >= 2 && r.status === "done" && r.reply.includes("12"));
}
console.log(`\n토큰: 입력 ${usage.input_tokens}, 출력 ${usage.output_tokens} (약 ${estimateCost(usage as Anthropic.Usage)})`);
console.log(failed ? `\n${failed}개를 통과하지 못했어요. 모델의 답은 매번 조금씩 달라요. 한 번 더 실행해 보고, 그래도 안 되면 개발 패널에서 흐름을 확인하세요.` : "\n모두 통과했어요.");
await prisma.$disconnect();
process.exit(failed ? 1 : 0);
