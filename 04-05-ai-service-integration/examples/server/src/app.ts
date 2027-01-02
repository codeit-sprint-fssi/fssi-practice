// 운영 도우미의 API와 채팅 화면(public/)
//
// 04-05에서 바뀐 것: 질문과 승인 요청에 JSON 한 번이 아니라 SSE(text/event-stream)로 답해요.
//   브라우저 → POST /api/conversations/:id/messages  {"text": "…"}
//   서버     → event: status / text / tool_start / tool_end … 그리고 마지막에 done, approval, stopped, error 중 하나
//
// 모델 API 키는 이 서버에만 있어요. 브라우저는 모델 API가 아니라 이 서버에 요청하고, 서버가 모델의 스트림을 받아 다시 보내요.
import { randomUUID } from "node:crypto";
import express from "express";
import { ask, createConversation, decide, streamClaude, type Conversation, type StreamEvent, type StreamMessage, type TraceEvent, type TurnIO, type TurnResult } from "./agent.js";
import { prisma } from "./db.js";
import { streamFlags, withDevFlags } from "./dev.js";
import { openStream, writeEvent } from "./sse.js";
import { devFlags, toolDefinitions } from "./tools.js";
import { formatCost } from "./usage.js";

// streamMessage: 모델을 부르는 함수. 자동 확인에서는 가짜 모델을 넘겨요.
export function createApp(streamMessage: StreamMessage = streamClaude) {
  const app = express();
  app.use(express.json());
  app.use(express.static("public"));

  // 대화는 서버 메모리에 둬요. 서버를 다시 켜면 사라져요.
  const conversations = new Map<string, Conversation>();

  function getConversation(id: string) {
    const conv = conversations.get(id);
    if (!conv) throw Object.assign(new Error("대화를 찾을 수 없어요. 새 대화를 시작하세요."), { status: 404 });
    return conv;
  }

  // 질문 하나(또는 승인 하나)를 SSE로 흘려보내요.
  async function streamTurn(res: express.Response, conv: Conversation, runTurn: (io: TurnIO) => Promise<TurnResult>) {
    openStream(res);
    const trace: TraceEvent[] = [];
    // 연결이 이미 끊겼으면 쓰지 않아요.
    const write = (event: StreamEvent) => {
      if (!res.writableEnded && !res.destroyed) writeEvent(res, event);
    };
    // "한 번에 받기" 스위치를 켜면 이벤트를 모아 두었다가 마지막에 한꺼번에 보내요. 스트리밍을 하지 않는 서버와 같아요.
    const held: StreamEvent[] | null = streamFlags.oneShot ? [] : null;
    const emit = (event: StreamEvent) => (held ? held.push(event) : write(event));

    // 브라우저가 연결을 끊으면(중지 버튼, 탭 닫기) 모델 요청도 끊어요.
    // req가 아니라 res의 close를 봐요. req의 close는 요청 본문을 다 읽자마자 와서, 곧바로 끊어 버려요.
    // 응답을 끝까지 보낸 뒤에도 close가 오지만, 그때는 루프가 이미 끝나서 abort()해도 아무 일이 없어요.
    const controller = new AbortController();
    res.on("close", () => controller.abort());

    try {
      const result = await runTurn({ emit, signal: controller.signal, trace, streamMessage: withDevFlags(streamMessage) });
      emit({ type: result.status, ...(await summarize(conv, result, trace)) } as StreamEvent);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      console.error(`[오류] 대화 ${conv.id.slice(0, 8)}: ${message}`);
      emit({ type: "error", message });
    } finally {
      held?.forEach(write);
      res.end();
    }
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
    await streamTurn(res, conv, (io) => ask(conv, text, io));
  });

  app.post("/api/conversations/:id/approval", async (req, res) => {
    const conv = getConversation(req.params.id);
    await streamTurn(res, conv, (io) => decide(conv, req.body?.approved === true, io));
  });

  // 개발 패널: 스트리밍 스위치, 도구 실패 스위치, 보낸 알림 보기
  app.get("/api/dev", async (_req, res) => {
    const notifications = await prisma.notification.findMany({
      orderBy: { id: "desc" },
      take: 20,
      include: { student: { select: { name: true } } },
    });
    res.json({ ...streamFlags, failingTool: devFlags.failingTool, notifications });
  });
  app.post("/api/dev/flags", (req, res) => {
    for (const key of ["slowText", "failModel", "oneShot"] as const) if (key in (req.body ?? {})) streamFlags[key] = req.body[key] === true;
    if ("failingTool" in (req.body ?? {})) devFlags.failingTool = req.body.failingTool || null;
    res.json({ ...streamFlags, failingTool: devFlags.failingTool });
  });

  // 오류 처리: SSE를 시작하기 전의 오류(대화 없음 등)는 JSON으로 알려요.
  app.use((err: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    if (res.headersSent) return void res.end();
    res.status(err.status && err.status < 500 ? err.status : 500).json({ error: err.message });
  });

  return app;
}

// 승인 화면에 받는 수강생의 이름과 반을 함께 보여 줘요. 모델의 설명이 아니라 실제로 실행될 내용을 보여 줘야 해요. ([04-04])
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

// 마지막 이벤트에 붙여 보낼 것: 결과, 개발 패널의 기록, 이번 질문과 대화 전체의 토큰 사용량과 요금
async function summarize(conv: Conversation, result: TurnResult, trace: TraceEvent[]) {
  return {
    ...(await withRecipients(result)),
    trace,
    turn: { ...conv.turn, cost: formatCost(conv.turn.usage.cost) },
    usage: { ...conv.usage, cost: formatCost(conv.usage.cost) },
  };
}
