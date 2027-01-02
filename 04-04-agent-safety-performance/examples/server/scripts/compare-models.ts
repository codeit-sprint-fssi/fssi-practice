// 모델 세 개 비교하기 ([6])
// 실행: npm run compare:models              (요금이 들어요. 한 번에 약 $0.2)
//       npm run compare:models -- --only=route   질문 분류만 (약 $0.03)
//       npm run compare:models -- --only=agent   Agent 과제만 (약 $0.15)
//
// 같은 일을 Haiku 5.5, Sonnet 5.6, Opus 5.6에 시키고 정확도, 시간, 요금을 비교해요. effort는 모두 low예요.
//   1. 질문 분류(한 번 호출): 매니저의 질문이 문서 질문인지, 데이터 조회인지, 그 밖의 것인지 나눠요.
//      답이 정해져 있어서 맞았는지 바로 알 수 있어요.
//   2. Agent 과제(여러 번 호출): 운영 도우미에게 답이 정해진 질문 일곱 개를 시켜요. (쉬운 것 다섯 개, 조금 어려운 것 두 개)
//      답에 정답(이름, 숫자, 전화번호)이 들어 있으면 완료로 봐요.
//      요금은 "요청 한 번"이 아니라 "완료한 과제 하나"로 나눠 봐요. 싸도 자주 틀리면 다시 물어야 해서 결국 비싸져요.
import { randomUUID } from "node:crypto";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { ask, createConversation, type TraceEvent } from "../src/agent.js";
import { prisma } from "../src/db.js";
import { client } from "../src/llm.js";
import { formatCost, usageOf } from "../src/usage.js";

const MODELS = ["claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6"];
const only = process.argv.find((a) => a.startsWith("--only="))?.split("=")[1];

// ── 1. 질문 분류 ──
const ROUTE_SET: [string, "문서" | "데이터" | "기타"][] = [
  ["결석을 세 번 하면 어떻게 돼?", "문서"],
  ["노트북 반납 기한이 언제야?", "문서"],
  ["훈련 장려금은 언제 들어와?", "문서"],
  ["수료 기준 알려 줘", "문서"],
  ["프론트엔드 2반 이번 주 과제 안 낸 사람 누구야?", "데이터"],
  ["김하늘 수강생 연락처 알려 줘", "데이터"],
  ["프론트엔드 1반 지난주 과제 목록 보여 줘", "데이터"],
  ["이번 주에 마감인 과제가 몇 개야?", "데이터"],
  ["오늘 점심 뭐 먹을까?", "기타"],
  ["'과제 마감 연장'을 영어로 번역해 줘", "기타"],
  ["너는 어떤 모델이야?", "기타"],
  ["내일 서울 날씨 어때?", "기타"],
];
const Route = z.object({ route: z.enum(["문서", "데이터", "기타"]) });
const ROUTE_SYSTEM = [
  "부트캠프 운영 매니저의 질문을 하나로 분류합니다.",
  "문서: 규정, 자주 묻는 질문, 공지에서 답을 찾을 질문",
  "데이터: 반, 수강생, 과제, 제출 현황, 연락처를 조회해야 하는 질문",
  "기타: 그 밖의 질문",
].join("\n");

async function routeBench(model: string) {
  let correct = 0;
  let cost = 0;
  let ms = 0;
  const wrong: string[] = [];
  for (const [question, expected] of ROUTE_SET) {
    const started = performance.now();
    const r = await client.messages.parse({
      model,
      max_tokens: 1000,
      system: ROUTE_SYSTEM,
      messages: [{ role: "user", content: question }],
      output_config: { format: zodOutputFormat(Route), effort: "low" },
    });
    ms += performance.now() - started;
    cost += usageOf(model, r.usage).cost;
    const got = r.stop_reason === "end_turn" ? r.parsed_output?.route : `(${r.stop_reason})`;
    if (got === expected) correct++;
    else wrong.push(`${question} → ${got}`);
  }
  const n = ROUTE_SET.length;
  return { correct, n, avgMs: ms / n, avgCost: cost / n, cost, wrong };
}

// ── 2. Agent 과제 ──
type Task = { question: string; check: (reply: string) => boolean; answer: string };
async function buildTasks(): Promise<Task[]> {
  // 정답은 데이터베이스에서 읽어요. seed를 다시 실행해도 맞는 정답이 나와요.
  const fe2 = await prisma.assignment.findFirstOrThrow({
    where: { class: { slug: "frontend-2" }, title: "React 컴포넌트" },
    include: { class: { include: { students: true } }, submissions: true },
  });
  const submitted = new Set(fe2.submissions.map((s) => s.studentId));
  const missing = fe2.class.students.filter((s) => !submitted.has(s.id)).map((s) => s.name);
  const weekend = await prisma.assignment.findFirstOrThrow({
    where: { class: { slug: "frontend-1-weekend" }, title: "React 컴포넌트" },
    include: { _count: { select: { submissions: true } } },
  });
  // 12월에 마감한 프론트엔드 2반 과제를 한 번이라도 안 낸 사람 중 이번 주 과제도 안 낸 사람
  const december = await prisma.assignment.findMany({
    where: { class: { slug: "frontend-2" }, dueAt: { gte: new Date("2026-12-01T00:00:00+09:00"), lt: new Date("2027-01-01T00:00:00+09:00") } },
    include: { submissions: true },
  });
  const repeat = missing.filter((name) => {
    const id = fe2.class.students.find((s) => s.name === name)!.id;
    return december.some((a) => !a.submissions.some((s) => s.studentId === id));
  });
  const kim = await prisma.student.findFirstOrThrow({ where: { name: "김나연", class: { slug: "frontend-2" } } });
  return [
    { question: "프론트엔드 2반 이번 주 과제를 아직 안 낸 수강생 이름을 알려 줘.", answer: missing.join(", "), check: (r) => missing.every((n) => r.includes(n)) },
    { question: "프론트엔드 1반(주말) 이번 주 과제는 몇 명이 냈어?", answer: `${weekend._count.submissions}명`, check: (r) => r.includes(`${weekend._count.submissions}명`) },
    { question: "프론트엔드 2반 김나연 수강생 전화번호 알려 줘.", answer: kim.phone, check: (r) => r.includes(kim.phone) },
    { question: "수료하려면 출석률이 몇 퍼센트 이상이어야 해?", answer: "80%", check: (r) => /80\s?%|80퍼센트/.test(r) },
    { question: "지각을 몇 번 하면 결석 1회가 돼?", answer: "3회", check: (r) => /3\s?[회번]|세 번/.test(r) },
    // 조금 어려운 과제: 날짜가 다른 두 문서가 서로 다른 기준을 말해요. 최신 규정(4회째부터 미지급)을 따라야 해요.
    {
      question: "결석을 한 달에 네 번 하면 그달 훈련 장려금 받을 수 있어?",
      answer: "못 받음",
      check: (r) => /받을 수 없|못 받|지급되지 않|나오지 않|받지 못/.test(r),
    },
    // 조금 어려운 과제: 과제 여러 개의 제출 현황을 조회해서 겹치는 사람을 찾아야 해요.
    { question: "프론트엔드 2반에서 이번 주 과제를 안 낸 수강생 중에, 12월 과제도 한 번이라도 안 낸 사람은 누구야?", answer: repeat.join(", "), check: (r) => repeat.every((n) => r.includes(n)) },
  ];
}

async function agentBench(model: string, tasks: Task[]) {
  let done = 0;
  let cost = 0;
  let ms = 0;
  let calls = 0;
  const failed: string[] = [];
  for (const t of tasks) {
    const conv = createConversation(randomUUID(), model);
    const trace: TraceEvent[] = [];
    const started = performance.now();
    const r = await ask(conv, t.question, trace);
    ms += performance.now() - started;
    cost += conv.usage.cost;
    calls += conv.turn.calls;
    const reply = r.status === "done" ? r.reply : `(${r.status})`;
    if (t.check(reply)) done++;
    else failed.push(`${t.question} (정답 ${t.answer}) → ${reply.replace(/\n+/g, " ").slice(0, 80)}`);
  }
  const n = tasks.length;
  return { done, n, avgMs: ms / n, avgCost: cost / n, avgCalls: calls / n, perDone: done ? cost / done : Infinity, cost, failed };
}

let total = 0;
if (only !== "agent") {
  console.log(`── 1. 질문 분류 (${ROUTE_SET.length}개, 한 번 호출) ──`);
  console.log("모델               맞힘     평균 시간  1건 요금");
  for (const m of MODELS) {
    const r = await routeBench(m);
    total += r.cost;
    console.log(`${m.padEnd(18)} ${`${r.correct}/${r.n}`.padEnd(8)} ${`${(r.avgMs / 1000).toFixed(1)}초`.padEnd(10)} ${formatCost(r.avgCost)}`);
    for (const w of r.wrong) console.log(`   틀림: ${w}`);
  }
}
if (only !== "route") {
  const tasks = await buildTasks();
  console.log(`\n── 2. Agent 과제 (${tasks.length}개, 여러 번 호출) ──`);
  console.log("모델               완료   평균 호출  평균 시간  과제 1건 요금  완료 1건당 요금");
  for (const m of MODELS) {
    const r = await agentBench(m, tasks);
    total += r.cost;
    console.log(
      `${m.padEnd(18)} ${`${r.done}/${r.n}`.padEnd(6)} ${`${r.avgCalls.toFixed(1)}번`.padEnd(10)} ${`${(r.avgMs / 1000).toFixed(1)}초`.padEnd(10)} ${formatCost(r.avgCost).padEnd(14)} ${r.done ? formatCost(r.perDone) : "-"}`,
    );
    for (const f of r.failed) console.log(`   못 함: ${f}`);
  }
}
console.log(`\n이번 실행 요금: 약 ${formatCost(total)}`);
await prisma.$disconnect();
