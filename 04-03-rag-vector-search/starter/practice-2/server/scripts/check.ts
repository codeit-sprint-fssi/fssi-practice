// ─────────────────────────────────────────────────────────────
// 실습 2 자동 확인 스크립트
//   PostgreSQL(docker compose up -d)을 켜 두고, npm run db:setup과 npm run ingest를 먼저 실행하세요.
//   $ npm run check        가짜 모델로 확인해요. API 키가 없어도 되고 요금이 들지 않아요.
//   $ npm run check:live   가짜 모델 확인을 통과하면 진짜 모델에 질문 세 개를 해 봐요. 요금이 조금 들어요. (약 $0.2)
//
// 데이터베이스는 읽기만 해요. 서버(npm run dev)는 켜 두지 않아도 돼요.
// ─────────────────────────────────────────────────────────────
import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { ask, createConversation, type CreateMessage, type TraceEvent } from "../src/agent.js";
import { chunkByStructure, chunkDocument } from "../src/chunking.js";
import { loadCorpus, loadEvalSet } from "../src/corpus.js";
import { prisma } from "../src/db.js";
import { embedOne } from "../src/embedding.js";
import { evaluate, type EvalReport } from "../src/evaluate.js";
import { rerankScores } from "../src/rerank.js";
import { hybridSearch, keywordSearch, rerankSearch, rrf, type SearchHit } from "../src/search.js";
import { runTool, toolDefinitions } from "../src/tools.js";

const live = process.argv.includes("--live");
// 실습 1(단락 청크 + 벡터 검색)에서 잰 1위 적중 수예요. 이보다 많아야 해요.
const PRACTICE1_TOP1 = 23;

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
    return result ?? new Error("결과가 undefined예요. 함수가 끝나는 곳에서 값을 돌려주는지(return) 확인하세요.");
  } catch (e) {
    return e as Error;
  }
}
const top1 = (r: EvalReport) => r.rows.filter((x) => x.rank === 1).length;

console.log("임베딩 모델과 리랭커를 불러오는 중이에요...\n");
await Promise.all([embedOne("준비"), rerankScores("준비", ["준비"])]);

// ── TODO 1: 문서 구조대로 나누기 ──
console.log("[TODO 1] 문서 구조대로 나누기");
const corpus = loadCorpus();
const rules = corpus.find((d) => d.slug === "rules")!;
const structured = await safely(async () => chunkByStructure(rules));
if (structured instanceof Error) {
  check("chunkByStructure가 실행돼요", false, structured.message);
} else {
  check(`규정이 조항마다 한 청크로 나뉘어요 (${structured.length}개, 기대 ${rules.sections.length}개)`, structured.length === rules.sections.length, "doc.sections의 구역 하나가 청크 하나예요.");
  const art9 = structured.find((c) => c.refs.length === 1 && c.refs[0] === "규정 제9조");
  check("청크마다 refs에 그 구역 이름 하나만 들어 있어요 (예: [\"규정 제9조\"])", structured.every((c, i) => c.refs.length === 1 && c.refs[0] === rules.sections[i]?.ref));
  check("청크가 제목 줄로 시작하고, 마크다운 표시(###)는 뺐어요", !!art9 && art9.content.startsWith("제9조(결석 누적에 따른 조치)"), "content.replace(/^#{1,3} /, \"\")처럼 맨 앞의 #과 빈칸만 지우세요. 제목 줄은 남겨요.");
  check("제9조 청크에 조항 본문이 들어 있고, 다음 조항은 없어요", !!art9 && art9.content.includes("결석이 2회") && !art9.content.includes("제10조"));
  const faq = corpus.find((d) => d.slug === "faq")!;
  const q19 = await safely(async () => chunkByStructure(faq).find((c) => c.refs[0] === "FAQ Q19"));
  check("FAQ 청크에 질문 줄이 남아 있어요 (Q19. 결석하면 장려금이 줄어드나요?)", !(q19 instanceof Error) && !!q19 && q19.content.startsWith("Q19. 결석하면 장려금이 줄어드나요?"));
}
const expectedChunks = corpus.reduce((n, d) => n + d.sections.length, 0);
const [stats] = await prisma.$queryRaw<{ chunks: bigint; embedded: bigint }[]>`SELECT count(*) AS chunks, count(embedding) AS embedded FROM document_chunks`;
check(
  `document_chunks 표의 청크가 구조 청크 ${expectedChunks}개이고 모두 임베딩되어 있어요 (지금 ${Number(stats.chunks)}개)`,
  Number(stats.chunks) === expectedChunks && Number(stats.embedded) === expectedChunks,
  "TODO 1을 풀고 npm run ingest를 다시 실행하세요. (기본값이 문서 구조 나누기예요)",
);
const viaDocument = await safely(async () => chunkDocument(rules, "structure"));
check("chunkDocument(doc, \"structure\")가 구조 청크를 돌려줘요", !(viaDocument instanceof Error) && viaDocument.length === rules.sections.length);

// ── TODO 2: 키워드 검색과 RRF ──
console.log("\n[TODO 2] 키워드 검색과 RRF");
const kw = await safely(() => keywordSearch("프론트엔드 1반(주말) 과제 7", 5));
if (kw instanceof Error) {
  check("keywordSearch가 실행돼요", false, kw.message);
} else {
  check(`결과가 5개이고 점수가 큰 순서예요`, kw.length === 5 && kw.every((h, i) => i === 0 || kw[i - 1].score >= h.score), "ORDER BY score DESC로 정렬하세요.");
  check(`"프론트엔드 1반(주말) 과제 7"의 1위가 공지 N32예요 (1위: ${kw[0]?.refs.join(", ")})`, kw[0]?.refs.includes("공지 N32"), "word_similarity(질문, 청크 content)로 점수를 매기고, 큰 순서(ORDER BY score DESC)로 정렬했는지 확인하세요. 작은 순서면 겹치는 글자가 없는(점수 0) 청크부터 나와요.");
  check("점수가 0~1 사이예요 (word_similarity)", kw.every((h) => h.score >= 0 && h.score <= 1));
}
{
  const hit = (chunkId: number) => ({ chunkId, refs: [], content: "", title: "", kind: "", audience: "", publishedOn: "", score: 0.9 }) as SearchHit;
  const merged = await safely(async () => rrf([[hit(1), hit(2), hit(3)], [hit(3), hit(4)]]));
  if (merged instanceof Error) {
    check("rrf가 실행돼요", false, merged.message);
  } else {
    const score = (id: number) => merged.find((h) => h.chunkId === id)?.score ?? NaN;
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    check("두 목록에 모두 있는 청크는 점수를 더해요 (3번: 1/63 + 1/61)", near(score(3), 1 / 63 + 1 / 61), `3번 청크 점수: ${score(3)}`);
    check("한 목록에만 있는 청크는 1/(60+순위)예요 (1번: 1/61, 4번: 1/62)", near(score(1), 1 / 61) && near(score(4), 1 / 62), "원래 점수(score)는 쓰지 않고 순위만 써요. 순위는 1부터예요.");
    check("같은 청크는 한 번만 나오고, 합친 점수가 큰 순서예요", merged.length === 4 && merged[0].chunkId === 3 && merged.every((h, i) => i === 0 || merged[i - 1].score >= h.score));
  }
}

// ── TODO 3: 리랭크 ──
console.log("\n[TODO 3] 리랭크");
const RQ = "수업에 세 번 못 나가면 어떻게 돼요?";
const reranked = await safely(() => rerankSearch(RQ, 5));
if (reranked instanceof Error) {
  check("rerankSearch가 실행돼요", false, reranked.message);
} else {
  const pool = await hybridSearch(RQ, 20, undefined, 20);
  const poolIds = new Set(pool.map((h) => h.chunkId));
  check("결과가 5개이고, 모두 하이브리드 후보 20개 안에서 골랐어요", reranked.length === 5 && reranked.every((h) => poolIds.has(h.chunkId)), "hybridSearch(query, 20, ...)로 후보를 넓게 뽑은 뒤 그중에서 고르세요.");
  // 리랭커는 한 쌍씩 점수를 매겨서, 같은 질문과 청크면 늘 같은 점수가 나와요.
  const direct = await rerankScores(RQ, reranked.map((h) => h.content));
  check(
    "점수가 리랭커 점수(0~1)이고 큰 순서예요",
    reranked.every((h, i) => Math.abs(h.score - direct[i]) < 1e-6 && (i === 0 || reranked[i - 1].score >= h.score)),
    "rerankScores(query, 후보 content 배열)의 점수로 score를 바꾸고 큰 순서로 정렬하세요.",
  );
  // 후보 20개를 모두 리랭커로 다시 줄 세운 상위 5개와 같아야 해요. 후보를 k개만 뽑으면 여기서 달라져요.
  const poolScores = await rerankScores(RQ, pool.map((h) => h.content));
  const expected = pool
    .map((h, i) => ({ id: h.chunkId, s: poolScores[i] }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 5)
    .map((x) => x.id);
  check(
    "후보 20개를 모두 리랭커로 다시 줄 세운 상위 5개와 같아요",
    JSON.stringify(expected) === JSON.stringify(reranked.map((h) => h.chunkId)),
    "후보를 hybridSearch(query, candidates, filter, candidates)로 20개 뽑고, 리랭커 점수로 모두 다시 정렬했는지 확인하세요. 5개만 뽑아 리랭크하면 6위 밖의 정답을 올릴 수 없어요.",
  );
}

console.log("\n   평가용 질문 세트로 재는 중이에요... (30초쯤 걸려요)");
const { questions } = loadEvalSet();
const report = await safely(() => evaluate(questions, (q) => rerankSearch(q, 5), 5));
if (!(report instanceof Error)) {
  const exact = report.rows.filter((r) => r.type === "정확한 이름");
  const exactTop1 = exact.filter((r) => r.rank === 1).length;
  console.log(`   하이브리드 + 리랭크: 1위 적중 ${top1(report)}/${report.total} · 상위 5개 적중 ${report.hits}/${report.total} (실습 1의 1위 적중 ${PRACTICE1_TOP1}/30)`);
  check(`1위 적중이 실습 1(${PRACTICE1_TOP1}개)보다 많아요 (${top1(report)}개)`, top1(report) > PRACTICE1_TOP1, "npm run compare -- --detail로 1위를 놓친 질문을 살펴보세요.");
  check(`반 이름·과제 번호가 들어간 질문 ${exact.length}개 중 ${exactTop1}개가 1위예요 (12개 이상)`, exactTop1 >= 12);
} else {
  check("평가용 질문 세트를 rerankSearch로 검색해요", false, report.message);
}

// ── TODO 4: 검색 도구 ──
console.log("\n[TODO 4] 검색 도구");
const def = toolDefinitions.find((t) => t.name === "search_documents");
check("search_documents 도구가 toolDefinitions에 있어요", !!def, "TOOLS에 search_documents를 defineTool로 더하세요.");
if (def) {
  const schema = def.input_schema as { properties?: Record<string, { type?: string }>; required?: string[] };
  check("input_schema에 query(문자열, 필수)가 있어요", schema.properties?.query?.type === "string" && !!schema.required?.includes("query"));
  check("설명(description)이 충분히 자세해요 (100자 이상)", (def.description ?? "").length >= 100, "언제 쓰는지, 언제 쓰지 않는지(제출 현황 등), 검색어를 어떻게 쓰는지 적으세요.");
  const result = await safely(() => runTool({ type: "tool_use", id: `toolu_${randomUUID()}`, name: "search_documents", input: { query: "결석 누적 장려금" } } as Anthropic.ToolUseBlock));
  if (result instanceof Error) {
    check("runTool로 search_documents를 실행해요", false, result.message);
  } else {
    const blocks = Array.isArray(result.content) ? result.content : [];
    const sr = blocks.filter((b): b is Anthropic.SearchResultBlockParam => b.type === "search_result");
    check(
      `tool_result의 content가 search_result 블록 배열이에요 (${sr.length}개)`,
      !result.is_error && sr.length === 5 && sr.length === blocks.length,
      result.is_error ? `도구가 오류를 돌려줬어요: ${JSON.stringify(result.content)}` : "toContent로 검색 결과를 search_result 블록으로 바꾸세요. 한 tool_result 안의 블록은 모두 search_result여야 해요.",
    );
    check("블록마다 source(출처), title, content(글 블록), citations.enabled가 있어요", sr.length > 0 && sr.every((b) => b.source && b.title && b.content.length > 0 && b.content.every((c) => c.type === "text" && c.text) && b.citations?.enabled === true));
    check("source에 출처(예: 규정 제9조)가 들어 있어요", sr.some((b) => /규정 제9조|FAQ Q19|공지 N26/.test(b.source)));
    check("title에 문서 날짜가 들어 있어요 (최신 문서를 고르는 데 필요해요)", sr.every((b) => /\d{4}-\d{2}-\d{2}/.test(b.title)));
  }
}

// ── TODO 5: 프롬프트 ──
console.log("\n[TODO 5] 프롬프트");
const system = createConversation("check").system;
check("system에 search_documents를 언제 쓰는지 적었어요", system.includes("search_documents"));
check("문서에 있는 내용(근거)으로만 답하라고 적었어요", /근거|찾은 문서|검색한 문서|문서에 있는/.test(system));
check("찾은 문서에 답이 없으면 모른다고 하라고 적었어요", /모른다|모르겠|없으면|없다고/.test(system));
check("문서끼리 내용이 다르면 최신 문서를 따르라고 적었어요", /최신|날짜|최근/.test(system));

// 가짜 모델로 "검색 → 답" 흐름을 한 번 돌려 봐요. 도구 결과가 모델에게 그대로 전달되는지 봐요.
{
  const requests: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const responses = [
    { content: [{ type: "tool_use", id: "toolu_check_search", name: "search_documents", input: { query: "결석 3회" } }], stop_reason: "tool_use" },
    { content: [{ type: "text", text: "면담 대상입니다.", citations: null }], stop_reason: "end_turn" },
  ];
  const fake: CreateMessage = async (body) => {
    requests.push(structuredClone(body));
    const r = responses[Math.min(requests.length - 1, 1)];
    return { id: "msg_check", type: "message", role: "assistant", model: "fake", ...r, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } } as unknown as Anthropic.Message;
  };
  const trace: TraceEvent[] = [];
  const r = await safely(() => ask(createConversation("check"), "결석을 세 번 하면 어떻게 되나요?", trace, fake));
  const sent = requests[1]?.messages.at(-1);
  const tr = sent && Array.isArray(sent.content) ? sent.content.find((b) => b.type === "tool_result") : undefined;
  const ok = !(r instanceof Error) && r.status === "done" && !!tr && tr.type === "tool_result" && Array.isArray(tr.content) && tr.content.every((b) => b.type === "search_result");
  check("가짜 모델: search_documents 결과가 search_result 블록으로 모델에게 전달돼요", ok, r instanceof Error ? r.message : undefined);
  check("가짜 모델: 요청의 tools에 search_documents가 들어 있어요", !!requests[0]?.tools?.some((t) => "name" in t && t.name === "search_documents"));
}

if (failed > 0 || !live) {
  console.log(failed ? `\n${failed}개 항목을 다시 확인하세요.` : "\n🎉 모두 통과했어요. 진짜 모델로 확인하려면 npm run check:live를 실행하세요.");
  await prisma.$disconnect();
  process.exit(failed ? 1 : 0);
}

// ── 진짜 모델로 확인 ──────────────────────────────────────────
// 답의 문장은 확인하지 않아요. 어떤 도구를 불렀는지, 인용이 붙었는지만 봐요.
console.log("\n[진짜 모델] 질문 세 개");
let cost = 0;
async function liveAsk(question: string) {
  const conv = createConversation("live");
  const trace: TraceEvent[] = [];
  const r = await ask(conv, question, trace);
  cost += (conv.usage.input_tokens * 4 + conv.usage.output_tokens * 20) / 1_000_000;
  const tools = trace.flatMap((e) => (e.type === "tool" ? [e.name] : []));
  const citations = r.status === "done" ? r.blocks.flatMap((b) => b.citations.map((c) => c.source)) : [];
  console.log(`  질문: ${question}\n  도구: ${tools.join(", ") || "없음"}\n  답: ${r.status === "done" ? r.reply.replace(/\n+/g, " ").slice(0, 200) : r.status}\n  인용: ${[...new Set(citations)].join(", ") || "없음"}\n`);
  return { r, tools, citations };
}
{
  const a = await liveAsk("결석을 세 번 하면 어떻게 되나요?");
  check("규정 질문에 search_documents를 부르고, 출처를 인용해서 답해요", a.tools.includes("search_documents") && a.citations.length > 0);
  const b = await liveAsk("건물에 주차할 수 있나요?");
  check("문서에 없는 질문에도 먼저 검색해 봐요 (답이 없다고 하는지는 답을 읽어 확인하세요)", b.tools.includes("search_documents"));
  const c = await liveAsk("프론트엔드 2반에서 지난주 과제를 안 낸 사람이 누구야?");
  check("제출 현황 질문에는 조회 도구(get_submission_status)를 써요", c.tools.includes("get_submission_status"));
}
console.log(`진짜 모델 요금: 약 $${cost.toFixed(4)}`);
console.log(failed ? `\n${failed}개 항목을 다시 확인하세요.` : "\n🎉 진짜 모델 확인까지 모두 통과했어요!");
await prisma.$disconnect();
process.exit(failed ? 1 : 0);
