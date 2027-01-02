// ─────────────────────────────────────────────────────────────
// 실습 자동 확인 스크립트
//   PostgreSQL(docker compose up -d)을 켜 두고, npm run db:setup과 npm run ingest를 먼저 실행하세요.
//   $ npm run check   API 키가 없어도 되고 요금이 들지 않아요.
//
// 가짜 스트리밍 모델로 확인해요. 가짜 모델은 진짜 모델과 같은 모양의 스트림 이벤트를 흘려보내요.
// 서버(npm run dev)는 켜 두지 않아도 돼요. 이 스크립트가 빈 포트에 서버를 따로 띄워서 요청을 보내요.
// ─────────────────────────────────────────────────────────────
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { ask, createConversation, readModelStream, type StreamEvent, type TraceEvent } from "../src/agent.js";
import { createApp } from "../src/app.js";
import { prisma } from "../src/db.js";
import { streamFlags } from "../src/dev.js";
import { embedOne } from "../src/embedding.js";
import { rerankScores } from "../src/rerank.js";
import { writeEvent } from "../src/sse.js";
import { readEvents } from "../public/sse.js";
import { fakeStats, fakeStream } from "./lib/fake-model.js";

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
    return await fn();
  } catch (e) {
    return e as Error;
  }
}
const short = (v: unknown) => (JSON.stringify(v) ?? String(v)).slice(0, 160);
const SUBMISSION_Q = "프론트엔드 2반 이번 주 과제 안 낸 사람 알려 줘.";
const DOC_Q = "결석을 세 번 하면 어떻게 되나요?";

// 임베딩 모델과 리랭커를 미리 불러요. (문서 검색 도구가 써요)
await Promise.all([embedOne("준비"), rerankScores("준비", ["준비"])]);

// ── TODO 1 (1): SSE 형식 ──
console.log("[TODO 1] SSE 이벤트 형식 (src/sse.ts의 writeEvent)");
{
  let written = "";
  const r = await safely(async () => writeEvent({ write: (chunk: string) => ((written += chunk), true) } as never, { type: "text", text: "안녕" }));
  check(
    "event 줄, data 줄(JSON), 빈 줄 순서로 쓴다",
    !(r instanceof Error) && written === 'event: text\ndata: {"type":"text","text":"안녕"}\n\n',
    r instanceof Error ? `오류: ${r.message}` : `쓴 글: ${JSON.stringify(written)}. 형식은 "event: 종류\\ndata: JSON\\n\\n"이에요.`,
  );
  check("이벤트가 빈 줄(\\n\\n)로 끝난다", written.endsWith("\n\n"), "빈 줄이 없으면 브라우저는 이벤트가 끝나지 않았다고 보고 계속 기다려요.");
}

// ── TODO 1 (2): 모델 스트림 읽기 ──
console.log("[TODO 1] 모델 스트림 읽기 (src/agent.ts의 readModelStream)");
{
  const events: StreamEvent[] = [];
  const conv = createConversation("check-1");
  conv.messages.push({ role: "user", content: "인사해 줘." });
  // 도구 결과가 있는 것처럼 만들어서, 가짜 모델이 바로 글로 답하게 해요.
  conv.messages.push({ role: "assistant", content: [{ type: "tool_use", id: "toolu_x", name: "search_documents", input: { query: "인사" } }] });
  conv.messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_x", content: "수업은 매일 오전 10시에 시작합니다. 지각은 10분까지 봐줍니다." }] });
  const msg = await safely(() =>
    Promise.race([
      readModelStream(fakeStream()({ model: "fake", max_tokens: 100, messages: conv.messages }, new AbortController().signal), (e) => events.push(e)),
      sleep(5000).then(() => {
        throw new Error("5초가 지나도 끝나지 않았어요.");
      }),
    ]),
  );
  const texts = events.filter((e) => e.type === "text");
  const finalText = msg instanceof Error ? "" : msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  check("완성된 메시지를 돌려준다 (stop_reason: end_turn)", !(msg instanceof Error) && msg?.stop_reason === "end_turn",
    msg instanceof Error ? `오류: ${msg.message}` : "이벤트를 다 읽은 뒤 stream.finalMessage()를 돌려주세요.");
  check(`글자 조각을 text 이벤트로 보낸다 (${texts.length}개)`, texts.length > 3,
    "content_block_delta 이벤트 중 delta.type이 \"text_delta\"인 것을 { type: \"text\", text: event.delta.text }로 emit하세요.");
  check("조각을 이어 붙이면 완성된 답과 같다", texts.map((e) => (e as { text: string }).text).join("") === finalText && finalText.length > 0,
    "조각을 빠뜨리거나 두 번 보내지 않았는지 확인하세요. input_json_delta(도구 입력 조각)는 화면에 보내지 않아요.");
}

// ── TODO 2: 도구 실행 이벤트 ──
console.log("[TODO 2] 도구 실행 시작과 끝 (src/agent.ts의 timed)");
{
  const events: StreamEvent[] = [];
  const trace: TraceEvent[] = [];
  const conv = createConversation("check-2");
  const r = await safely(() => ask(conv, SUBMISSION_Q, { emit: (e) => events.push(e), signal: new AbortController().signal, trace, streamMessage: fakeStream() }));
  const starts = events.filter((e) => e.type === "tool_start") as Extract<StreamEvent, { type: "tool_start" }>[];
  const ends = events.filter((e) => e.type === "tool_end") as Extract<StreamEvent, { type: "tool_end" }>[];
  check("질문에 끝까지 답한다", !(r instanceof Error) && r.status === "done", r instanceof Error ? `오류: ${r.message}` : short(r));
  check(`도구 3개마다 tool_start를 보낸다 (${starts.length}개)`, starts.length === 3, "timed()에서 도구를 실행하기 전에 { type: \"tool_start\", id, name, label }을 emit하세요.");
  check(`도구 3개마다 tool_end를 보낸다 (${ends.length}개)`, ends.length === 3, "도구 실행이 끝난 뒤 { type: \"tool_end\", id, name, ok, ms }를 emit하세요.");
  check("tool_start에 사람이 읽을 label이 있다 (예: 반 찾기)", starts[0]?.label === "반 찾기", `받은 것: ${short(starts[0])}. TOOL_LABELS[toolUse.name]을 쓰세요.`);
  const ordered = starts.every((s) => {
    const si = events.indexOf(s);
    const ei = events.findIndex((e) => e.type === "tool_end" && e.id === s.id);
    return ei > si;
  });
  check("같은 id의 tool_end가 tool_start 뒤에 온다", starts.length > 0 && ordered, "tool_end의 id는 tool_start와 같은 toolUse.id여야 화면이 같은 줄을 찾아 바꿀 수 있어요.");
  check("tool_end의 ok와 ms가 맞다", ends.length > 0 && ends.every((e) => e.ok === true && typeof e.ms === "number"), `받은 것: ${short(ends[0])}. 이 질문의 도구는 모두 성공해요. ok는 result.is_error !== true, ms는 걸린 시간(숫자)이에요.`);
  const lastEnd = events.map((e) => e.type).lastIndexOf("tool_end");
  check("답의 글자는 도구 실행이 끝난 뒤에 온다", lastEnd >= 0 && events.slice(lastEnd).some((e) => e.type === "text"), "도구 결과를 받은 다음 모델 호출의 글자도 text 이벤트로 나가야 해요.");
}

// ── TODO 3 (1): 브라우저에서 SSE 읽기 ──
console.log("[TODO 3] fetch 응답에서 SSE 읽기 (public/sse.js의 readEvents)");
{
  const sse = 'event: status\ndata: {"type":"status","text":"생각하는 중…"}\n\nevent: text\ndata: {"type":"text","text":"프론트엔드"}\n\nevent: text\ndata: {"type":"text","text":" 2반"}\n\nevent: done\ndata: {"type":"done","reply":"프론트엔드 2반"}\n\n';
  const bytes = new TextEncoder().encode(sse);
  // 이벤트 경계와 상관없이 잘라서 보내요. 한글 글자의 바이트 중간에서도 잘라요.
  const cuts = [5, 31, 32, 50, 61, 90, 113, 130, bytes.length];
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      let prev = 0;
      for (const cut of cuts) {
        c.enqueue(bytes.slice(prev, cut));
        prev = cut;
      }
      c.close();
    },
  });
  const got: { type: string; text?: string }[] = [];
  const r = await safely(() => readEvents(new Response(body), (e: { type: string }) => got.push(e)));
  check("조각이 이벤트 중간에서 잘려 와도 이벤트 4개를 순서대로 읽는다", !(r instanceof Error) && got.map((e) => e.type).join(",") === "status,text,text,done",
    r instanceof Error ? `오류: ${r.message}` : `읽은 이벤트: ${got.map((e) => e.type).join(",") || "없음"}. 받은 글을 buffer에 모으고 "\\n\\n"까지 온 것만 꺼내세요.`);
  check("data를 JSON으로 바꿔서 넘긴다", got[0]?.text === "생각하는 중…" && got[1]?.text === "프론트엔드" && got[2]?.text === " 2반",
    `읽은 글: ${short(got.slice(0, 3).map((e) => e.text))}. "data:" 뒤의 글을 JSON.parse하세요. 한글이 깨졌다면 조각마다 따로 글자로 바꾸지 말고 TextDecoderStream으로 읽으세요.`);
}

// ── 서버 전체: TODO 1~3을 이어서 ──
console.log("[TODO 1~3] 서버에 질문하고 SSE로 받기");
const server = createApp(fakeStream()).listen(0);
await new Promise((r) => server.once("listening", r));
const base = `http://localhost:${(server.address() as AddressInfo).port}`;
const newConv = async () => ((await (await fetch(`${base}/api/conversations`, { method: "POST" })).json()) as { id: string }).id;
async function askServer(id: string, text: string, onEvent: (e: StreamEvent, ms: number) => void, signal?: AbortSignal) {
  const started = performance.now();
  const res = await fetch(`${base}/api/conversations/${id}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }), signal });
  await readEvents(res, (e: StreamEvent) => onEvent(e, performance.now() - started));
  return res;
}
{
  const id = await newConv();
  const got: { e: StreamEvent; ms: number }[] = [];
  const started = performance.now();
  const res = await safely(() => askServer(id, DOC_Q, (e, ms) => got.push({ e, ms })));
  check("응답의 Content-Type이 text/event-stream이다", !(res instanceof Error) && (res.headers.get("content-type") ?? "").startsWith("text/event-stream"),
    res instanceof Error ? `오류: ${res.message}` : `받은 헤더: ${res.headers.get("content-type")}`);
  const firstText = got.find((g) => g.e.type === "text");
  const last = got.at(-1);
  check("마지막 이벤트가 done이다", last?.e.type === "done", `받은 이벤트: ${got.map((g) => g.e.type).join(",").slice(0, 200) || "없음"}`);
  check("첫 글자가 답이 끝나기 전에 도착한다", !!firstText && !!last && firstText.ms < last.ms - 100,
    !firstText || !last ? "글자 조각(text 이벤트)을 받지 못했어요." : `첫 글자 ${firstText.ms.toFixed(0)}ms, 끝 ${last.ms.toFixed(0)}ms. 글자 조각을 바로 보내야 해요. (모아서 한 번에 보내면 같아져요)`);
  void started;
}

// ── TODO 4: 중지 ──
console.log("[TODO 4] 중지하면 서버의 모델 요청도 끝나는지 (src/app.ts)");
{
  const id = await newConv();
  const before = { ...fakeStats };
  const controller = new AbortController();
  let texts = 0;
  let finishedAtAbort = -1;
  const r = await safely(() =>
    askServer(id, DOC_Q, (e) => {
      if (e.type === "text" && ++texts === 2) {
        finishedAtAbort = fakeStats.finished;
        controller.abort(); // 글자가 두 조각 오면 중지해요.
      }
    }, controller.signal),
  );
  check("브라우저 쪽 요청이 중지된다 (AbortError)", r instanceof Error && r.name === "AbortError", r instanceof Error ? r.message : "요청이 끝까지 와 버렸어요.");
  await sleep(500);
  check("서버가 모델 스트림을 중단한다", finishedAtAbort >= 0 && fakeStats.aborted === before.aborted + 1 && fakeStats.finished === finishedAtAbort,
    finishedAtAbort < 0
      ? "글자가 두 조각 오기 전에 응답이 끝나서 중지해 보지 못했어요. 위의 확인부터 통과시키세요."
      : `중지한 뒤 모델 스트림이 끝까지 간 횟수 ${fakeStats.finished - finishedAtAbort}번, 중단된 횟수 ${fakeStats.aborted - before.aborted}번. res.on("close")에서 AbortController를 abort()하고, 그 signal을 runTurn에 넘기세요.`);
  const again: StreamEvent[] = [];
  await safely(() => askServer(id, DOC_Q, (e) => again.push(e)));
  check("중지한 뒤 같은 대화에서 다음 질문에 답한다", again.at(-1)?.type === "done", `받은 마지막 이벤트: ${short(again.at(-1))}`);
}

// ── 오류: 모델 API 오류 ──
console.log("[오류] 답을 쓰는 도중에 모델 API 오류가 나면");
{
  const id = await newConv();
  streamFlags.failModel = true;
  const got: StreamEvent[] = [];
  await safely(() => askServer(id, DOC_Q, (e) => got.push(e)));
  streamFlags.failModel = false;
  check("error 이벤트로 알린다", got.at(-1)?.type === "error", `받은 마지막 이벤트: ${short(got.at(-1))}`);
  const again: StreamEvent[] = [];
  await safely(() => askServer(id, DOC_Q, (e) => again.push(e)));
  check("오류 뒤에도 같은 대화에서 다음 질문에 답한다", again.at(-1)?.type === "done", `받은 마지막 이벤트: ${short(again.at(-1))}`);
}

server.close();
await prisma.$disconnect();
console.log();
if (failed) {
  console.log(`${failed}개를 고쳐야 해요.`);
  process.exitCode = 1;
} else {
  console.log("🎉 모두 통과했어요. npm run dev로 화면에서도 확인하세요. (느린 응답 흉내를 켜면 중지 버튼을 누르기 쉬워요)");
}
process.exit();
