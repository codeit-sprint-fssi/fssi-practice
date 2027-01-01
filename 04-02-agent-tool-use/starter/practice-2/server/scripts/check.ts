// ─────────────────────────────────────────────────────────────
// 실습 2 자동 확인 스크립트
//   PostgreSQL(docker compose up -d)을 켜 둔 상태에서 실행하세요. 서버(npm run dev)는 켜 두지 않아도 돼요.
//   $ npm run check        가짜 모델로 확인해요. API 키가 없어도 되고 요금이 들지 않아요.
//   $ npm run check:live   가짜 모델 확인을 통과하면 진짜 모델로 "조회 → 알림 → 승인"을 한 번 해 봐요. 요금이 조금 들어요. (약 $0.08)
//
// 확인하면서 notifications 표에 알림이 몇 건 기록돼요. 다른 표는 바꾸지 않아요.
// ─────────────────────────────────────────────────────────────
import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { ask, createConversation, decide, MAX_ITERATIONS, type CreateMessage, type TraceEvent, type TurnResult } from "../src/agent.js";
import { getSubmissionStatus, listAssignments, todayKst } from "../src/data.js";
import { prisma } from "../src/db.js";
import { estimateCost } from "../src/llm.js";
import { runTool } from "../src/tools.js";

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

let idCounter = 0;
const toolUse = (name: string, input: unknown) =>
  ({ type: "tool_use", id: `toolu_${randomUUID()}_${++idCounter}`, name, input }) as Anthropic.ToolUseBlock;
const text = (t: string) => ({ type: "text", text: t, citations: null }) as Anthropic.TextBlock;
const fakeMessage = (content: Anthropic.ContentBlock[], stop_reason: Anthropic.StopReason) =>
  ({ id: "msg_check", type: "message", role: "assistant", model: "fake", content, stop_reason, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } }) as unknown as Anthropic.Message;

// 진짜 API처럼, 도구 호출마다 바로 다음 user 메시지에 결과가 있는지 검사해요.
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

// 정해진 응답을 차례로 돌려주는 가짜 모델. 받은 요청은 requests에 남겨요.
function fakeModel(responses: (() => Anthropic.Message)[], limit = 20) {
  const requests: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const create: CreateMessage = async (body) => {
    requests.push(structuredClone(body));
    if (requests.length > limit) throw new Error(`모델을 ${limit}번 넘게 불렀어요. 루프가 멈추지 않아요.`);
    assertToolResults(body);
    const next = responses[Math.min(requests.length - 1, responses.length - 1)];
    return next();
  };
  return { create, requests };
}
const toolResultsOf = (msg: Anthropic.MessageParam | undefined) =>
  (msg && Array.isArray(msg.content) ? msg.content.filter((b) => b.type === "tool_result") : []) as Anthropic.ToolResultBlockParam[];
const countSent = (message: string) => prisma.notification.count({ where: { message } });

// 프론트엔드 1반의 이번 주 과제와 내지 않은 수강생
const today = todayKst().slice(0, 10);
const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
const dayOffset = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const thisWeek = (await listAssignments(1, dayOffset(-weekday), dayOffset(6 - weekday))).assignments[0];
const missingIds = (await getSubmissionStatus(thisWeek.assignment_id)).not_submitted.map((s) => s.student_id);

console.log(`\n[TODO 1] 모델을 ${MAX_ITERATIONS}번까지만 부르기`);
{
  const fake = fakeModel([() => fakeMessage([toolUse("find_classes", { query: "프론트엔드" })], "tool_use")]);
  const r = await safely(() => ask(createConversation("check"), "끝없이 도구를 부르는 질문", [], fake.create));
  check(
    `모델이 도구를 계속 불러도 ${MAX_ITERATIONS}번 부른 뒤 stopped로 멈춘다`,
    !(r instanceof Error) && r.status === "stopped" && fake.requests.length === MAX_ITERATIONS,
    r instanceof Error ? r.message : `모델을 ${fake.requests.length}번 불렀고 결과는 ${r.status}예요.`,
  );
}

console.log("\n[TODO 2] stop_reason에 따라 처리하기");
for (const reason of ["max_tokens", "refusal"] as const) {
  const conv = createConversation("check");
  const trace: TraceEvent[] = [];
  // 답이 끊기면서 도구 호출이 반쯤 만들어진 응답이에요.
  const fake = fakeModel([() => fakeMessage([text("확인해 볼게요."), toolUse("find_classes", { query: "프론트" })], reason)]);
  const r = await safely(() => ask(conv, "질문", trace, fake.create));
  const ran = trace.some((e) => e.type === "tool");
  check(
    `stop_reason이 ${reason}이면 도구를 실행하지 않고 stopped로 멈춘다`,
    !(r instanceof Error) && r.status === "stopped" && !ran,
    r instanceof Error ? r.message : `결과: ${r.status}, 도구 실행: ${ran ? "했음" : "안 했음"}`,
  );
  check(`  그 응답을 이력에 붙이지 않고, conv.closed에 이유를 적는다`, conv.messages.at(-1)?.role === "user" && !!conv.closed);
  const again = await safely(() => ask(conv, "다시 질문", [], fake.create));
  check(`  멈춘 대화에 다시 물으면 모델을 부르지 않는다`, !(again instanceof Error) && again.status === "stopped" && fake.requests.length === 1);
}

console.log("\n[TODO 3] 승인이 필요한 도구는 멈추고 기다리기");
{
  // 승인
  const message = `[확인] 승인 테스트 ${randomUUID()}`;
  const send = toolUse("send_notification", { student_ids: missingIds, message });
  const find = toolUse("find_classes", { query: "프론트엔드 1반" });
  const fake = fakeModel([() => fakeMessage([find, send], "tool_use"), () => fakeMessage([text("보냈습니다.")], "end_turn")]);
  const conv = createConversation("check");
  const r1 = await safely(() => ask(conv, "알림 보내 줘", [], fake.create));
  const before = await countSent(message);
  check(
    "send_notification을 부르면 실행하지 않고 approval을 돌려준다",
    !(r1 instanceof Error) && r1.status === "approval" && r1.toolUses.some((t) => t.id === send.id) && before === 0,
    r1 instanceof Error ? r1.message : `결과: ${r1.status}, 보낸 알림: ${before}건`,
  );
  // 매니저가 승인 버튼을 빠르게 두 번 눌러서 승인 요청 두 개가 거의 동시에 들어온 상황이에요.
  const [r2, r3] = await Promise.all([safely(() => decide(conv, true, [], fake.create)), safely(() => decide(conv, true, [], fake.create))]);
  const after = await countSent(message);
  const results = toolResultsOf(fake.requests[1]?.messages.at(-1));
  check(
    `승인하면 ${missingIds.length}명에게 보내고 루프를 이어 간다`,
    !(r2 instanceof Error) && r2.status === "done" && after === missingIds.length,
    r2 instanceof Error ? r2.message : `결과: ${r2.status}, 보낸 알림: ${after}건`,
  );
  const approvedOk = !(r1 instanceof Error) && r1.status === "approval" && !(r2 instanceof Error) && r2.status === "done";
  check(
    "  같은 응답의 다른 도구(find_classes) 결과와 알림 결과를 user 메시지 하나로 보낸다",
    approvedOk && results.length === 2 && results.some((x) => x.tool_use_id === find.id) && results.some((x) => x.tool_use_id === send.id && !x.is_error),
  );
  check(
    "  승인 요청이 거의 동시에 두 번 와도 한 번만 처리한다",
    approvedOk && !(r3 instanceof Error) && r3.status === "stopped" && fake.requests.length === 2,
    !approvedOk ? undefined : r3 instanceof Error ? r3.message : `두 번째 승인 요청의 결과: ${r3.status}, 모델 호출: ${fake.requests.length}번`,
  );

  // 거절
  const message2 = `[확인] 거절 테스트 ${randomUUID()}`;
  const send2 = toolUse("send_notification", { student_ids: missingIds, message: message2 });
  const fake2 = fakeModel([() => fakeMessage([send2], "tool_use"), () => fakeMessage([text("보내지 않았습니다.")], "end_turn")]);
  const conv2 = createConversation("check");
  await safely(() => ask(conv2, "알림 보내 줘", [], fake2.create));
  const r4 = await safely(() => decide(conv2, false, [], fake2.create));
  const rejected = toolResultsOf(fake2.requests[1]?.messages.at(-1)).find((x) => x.tool_use_id === send2.id);
  check(
    "거절하면 보내지 않고, is_error 결과로 모델에게 알린다",
    !(r4 instanceof Error) && r4.status === "done" && (await countSent(message2)) === 0 && rejected?.is_error === true,
    r4 instanceof Error ? r4.message : undefined,
  );
}

console.log("\n[TODO 4] 같은 도구 호출이 두 번 실행돼도 알림은 한 번만");
{
  const message = `[확인] 중복 테스트 ${randomUUID()}`;
  const send = toolUse("send_notification", { student_ids: missingIds, message });
  const first = await safely(() => runTool(send));
  const second = await safely(() => runTool(send)); // 재시도로 같은 호출이 다시 실행된 상황
  const sent = await countSent(message);
  check(
    `같은 tool_use를 두 번 실행해도 ${missingIds.length}건만 기록된다`,
    !(first instanceof Error) && !(second instanceof Error) && sent === missingIds.length,
    `기록된 알림: ${sent}건. sendNotification의 세 번째 인자(요청 id)를 확인하세요.`,
  );
}

if (failed > 0 || !live) {
  console.log(failed ? `\n${failed}개를 통과하지 못했어요.` : "\n모두 통과했어요. 진짜 모델로 확인하려면 npm run check:live를 실행하세요.");
  await prisma.$disconnect();
  process.exit(failed ? 1 : 0);
}

// ── 진짜 모델로 확인 ──────────────────────────────────────────
console.log("\n[진짜 모델] 조회 → 알림 → 승인");
{
  const conv = createConversation("live");
  const trace: TraceEvent[] = [];
  const show = (r: TurnResult) =>
    r.status === "done" ? r.reply.replace(/\n/g, " ") : r.status === "approval" ? `(승인 대기) ${JSON.stringify(r.toolUses.map((t) => t.input))}` : r.reason;
  const question = "프론트엔드 1반(평일반)에서 이번 주 과제를 안 낸 수강생들에게 오늘 안에 내 달라고 알림 보내 줘.";
  const r1 = await ask(conv, question, trace);
  console.log(`  질문: ${question}\n  → ${show(r1)}`);
  const input = r1.status === "approval" ? (r1.toolUses[0].input as { student_ids: number[]; message: string }) : null;
  check(
    `내지 않은 수강생(id ${missingIds.join(", ")})에게 보내려고 승인을 요청한다`,
    !!input && input.student_ids.length === missingIds.length && missingIds.every((id) => input.student_ids.includes(id)),
  );
  if (input) {
    const r2 = await decide(conv, true, trace);
    console.log(`  승인 → ${show(r2)}`);
    check(`승인하면 ${missingIds.length}건을 보내고 답으로 끝난다`, r2.status === "done" && (await countSent(input.message)) === missingIds.length);
  }
  const tools = trace.flatMap((e) => (e.type === "tool" ? [e.name] : []));
  console.log(`  부른 도구: ${tools.join(" → ")}`);
  console.log(`\n토큰: 입력 ${conv.usage.input_tokens}, 출력 ${conv.usage.output_tokens} (약 ${estimateCost(conv.usage as Anthropic.Usage)})`);
}
console.log(failed ? `\n${failed}개를 통과하지 못했어요. 모델의 답은 매번 조금씩 달라요. 한 번 더 실행해 보고, 그래도 안 되면 개발 패널에서 흐름을 확인하세요.` : "\n모두 통과했어요.");
await prisma.$disconnect();
process.exit(failed ? 1 : 0);
