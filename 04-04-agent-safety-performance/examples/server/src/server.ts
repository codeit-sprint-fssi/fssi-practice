// 운영 도우미 서버: 채팅 화면(public/index.html)과 API
// 실행: npm run dev → http://localhost:4000
import { randomUUID } from "node:crypto";
import express from "express";
import { ask, createConversation, decide, type Conversation, type TraceEvent, type TurnResult } from "./agent.js";
import { prisma } from "./db.js";
import { defenses, type DefenseName } from "./defenses.js";
import { embedOne } from "./embedding.js";
import { llmSettings, MODEL } from "./llm.js";
import { connectRedis } from "./redis.js";
import { cachedAnswer } from "./response-cache.js";
import { rerankScores } from "./rerank.js";
import { devFlags, toolDefinitions } from "./tools.js";
import { formatCost } from "./usage.js";

const app = express();
app.use(express.json());
app.use(express.static("public"));
connectRedis();

// 대화는 서버 메모리에 둬요. 서버를 다시 켜면 사라져요.
const conversations = new Map<string, Conversation>();

function getConversation(id: string) {
  const conv = conversations.get(id);
  if (!conv) throw Object.assign(new Error("대화를 찾을 수 없어요. 새 대화를 시작하세요."), { status: 404 });
  return conv;
}

// 승인 화면에 받는 수강생의 이름과 반을 함께 보여 줘요. 모델의 설명이 아니라 실제로 실행될 내용을 보여 줘야 해요. ([2])
async function withRecipients(result: TurnResult) {
  if (result.status !== "approval") return result;
  const toolUses = await Promise.all(
    result.toolUses.map(async (t) => {
      const ids = ((t.input as { student_ids?: unknown }).student_ids ?? []) as number[];
      const students = await prisma.student.findMany({ where: { id: { in: ids.filter(Number.isInteger) } }, include: { class: true } });
      return { ...t, recipients: students.map((s) => `${s.name} (${s.class.name}, id ${s.id})`) };
    }),
  );
  return { ...result, toolUses };
}

async function reply(conv: Conversation, result: TurnResult, trace: TraceEvent[]) {
  return {
    ...(await withRecipients(result)),
    trace,
    // 이번 질문과 대화 전체의 토큰 사용량, 요금, 모델을 기다린 시간이에요. ([5])
    turn: { ...conv.turn, cost: formatCost(conv.turn.usage.cost) },
    usage: { ...conv.usage, cost: formatCost(conv.usage.cost) },
  };
}

app.post("/api/conversations", (_req, res) => {
  const conv = createConversation(randomUUID());
  conversations.set(conv.id, conv);
  res.json({ id: conv.id, model: conv.model, system: conv.system, tools: toolDefinitions });
});

app.post("/api/conversations/:id/messages", async (req, res) => {
  const conv = getConversation(req.params.id);
  const text = String(req.body?.text ?? "").trim();
  if (!text) return void res.status(400).json({ error: "질문을 입력하세요." });
  const trace: TraceEvent[] = [];
  const result = await ask(conv, text, trace);
  res.json(await reply(conv, result, trace));
});

app.post("/api/conversations/:id/approval", async (req, res) => {
  const conv = getConversation(req.params.id);
  const trace: TraceEvent[] = [];
  const result = await decide(conv, req.body?.approved === true, trace);
  res.json(await reply(conv, result, trace));
});

// 문서 질문에 바로 답하기(응답 캐시 사용) ([6])
app.get("/api/faq", async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  if (!q) return void res.status(400).json({ error: "질문을 입력하세요. 예: /api/faq?q=수료 기준이 뭐예요?" });
  const r = await cachedAnswer(q);
  res.set("X-Cache", r.cache).json({ ...r, cost: r.cache === "HIT" ? "$0 (캐시)" : formatCost(r.usage.cost) });
});

// 개발 패널: 방어 층 스위치, 프롬프트 캐싱, 도구 실패 스위치, 보낸 알림 보기
app.get("/api/dev", async (_req, res) => {
  const notifications = await prisma.notification.findMany({
    orderBy: { id: "desc" },
    take: 20,
    include: { student: { select: { name: true } } },
  });
  res.json({ defenses, promptCache: llmSettings.promptCache, failingTool: devFlags.failingTool, notifications });
});
app.post("/api/dev/defenses", (req, res) => {
  for (const [key, value] of Object.entries(req.body ?? {})) if (key in defenses) defenses[key as DefenseName] = value === true;
  res.json(defenses);
});
app.post("/api/dev/prompt-cache", (req, res) => {
  llmSettings.promptCache = req.body?.on === true;
  res.json({ promptCache: llmSettings.promptCache });
});
app.post("/api/dev/failing-tool", (req, res) => {
  devFlags.failingTool = req.body?.tool || null;
  res.json({ failingTool: devFlags.failingTool });
});

// 오류 처리: API 오류(키 없음, 요금 부족 등)도 화면에 보여 줘요.
app.use((err: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(err.status && err.status < 500 ? err.status : 500).json({ error: err.message });
});

app.listen(4000, async (error) => {
  // Express 5는 포트를 열지 못한 오류(예: 다른 서버가 4000번을 쓰는 중)를 여기로 넘겨요. 던져서 서버를 멈춰요.
  if (error) throw error;
  console.log(`운영 도우미: http://localhost:4000 (모델 ${MODEL})`);
  // 첫 질문이 느리지 않도록 임베딩 모델과 리랭커를 미리 불러 둬요.
  const started = performance.now();
  await Promise.all([embedOne("준비"), rerankScores("준비", ["준비"])]);
  console.log(`임베딩 모델과 리랭커를 불러왔어요. (${((performance.now() - started) / 1000).toFixed(1)}초)`);
});
