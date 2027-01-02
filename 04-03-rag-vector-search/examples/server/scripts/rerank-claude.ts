// 👀 [6] 리랭커를 Claude로 바꾸면? (로컬 리랭커 vs Claude Haiku 5.5)
// 실행: npm run rerank:claude            (평가용 질문 30개, 요금 약 $0.02)
//       npm run rerank:claude -- --limit=5
//
// 두 방법 모두 같은 하이브리드 후보 20개를 받아 상위 5개를 고르고, 적중률·시간·요금을 비교해요.
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { loadEvalSet } from "../src/corpus.js";
import { evaluate, percent, type EvalReport } from "../src/evaluate.js";
import { client } from "../src/llm.js";
import { rerankScores } from "../src/rerank.js";
import { hybridSearch, type SearchHit } from "../src/search.js";

const CANDIDATES = 20;
const K = 5;
const RERANK_MODEL = "claude-haiku-5-5"; // 100만 토큰당 입력 $0.10, 출력 $0.50
const limitArg = process.argv.find((a) => a.startsWith("--limit="));
const { questions: all } = loadEvalSet();
const questions = limitArg ? all.slice(0, Number(limitArg.split("=")[1])) : all;

// 같은 후보를 두 번 찾지 않도록 질문마다 한 번만 찾아 둬요.
const pools = new Map<string, SearchHit[]>();
for (const q of questions) pools.set(q.question, await hybridSearch(q.question, CANDIDATES, undefined, CANDIDATES));

// 1. 로컬 리랭커 (bge-reranker-v2-m3, 이 컴퓨터에서 실행)
async function localRerank(query: string): Promise<SearchHit[]> {
  const pool = pools.get(query)!;
  const scores = await rerankScores(query, pool.map((h) => h.content));
  return pool.map((h, i) => ({ ...h, score: scores[i] })).sort((a, b) => b.score - a.score).slice(0, K);
}

// 2. Claude 리랭커: 후보에 번호를 붙여 보여 주고, 질문에 답하는 데 도움이 되는 순서로 번호 5개를 받아요.
const Ranking = z.object({ ids: z.array(z.number().int()).describe("도움이 되는 순서로 고른 후보 번호 5개") });
const usage = { input: 0, output: 0, failed: 0 };

async function claudeRerank(query: string): Promise<SearchHit[]> {
  const pool = pools.get(query)!;
  const candidates = pool.map((h, i) => `<candidate id="${i}">\n${h.content}\n</candidate>`).join("\n");
  const response = await client.messages.parse({
    model: RERANK_MODEL,
    max_tokens: 1024,
    output_config: { effort: "low", format: zodOutputFormat(Ranking) },
    messages: [
      {
        role: "user",
        content:
          `${candidates}\n\n위 후보는 부트캠프 운영 문서의 일부입니다. ` +
          `다음 질문에 답하는 데 가장 도움이 되는 후보를 ${K}개 골라, 도움이 되는 순서대로 번호를 적으세요.\n\n질문: ${query}`,
      },
    ],
  });
  usage.input += response.usage.input_tokens;
  usage.output += response.usage.output_tokens;
  const ids = response.parsed_output?.ids.filter((id) => id >= 0 && id < pool.length) ?? [];
  if (ids.length === 0) usage.failed += 1; // 형식을 지키지 못하면 하이브리드 순서를 그대로 써요.
  const picked = [...new Set(ids)].map((id) => pool[id]);
  return picked.length ? picked.slice(0, K) : pool.slice(0, K);
}

async function timed(search: (q: string) => Promise<SearchHit[]>) {
  const started = performance.now();
  const result = await evaluate(questions, search, K);
  return { result, msPerQuestion: (performance.now() - started) / questions.length };
}

const top = (r: EvalReport, n: number) => percent(r.rows.filter((x) => x.rank !== null && x.rank <= n).length / r.total);

console.log(`질문 ${questions.length}개, 후보 ${CANDIDATES}개 → 상위 ${K}개\n`);
const local = await timed(localRerank);
const claude = await timed(claudeRerank);
const cost = (usage.input * 0.1 + usage.output * 0.5) / 1_000_000;

console.log("방법                    1위 적중  상위 3  상위 5  질문당 시간");
for (const [name, r] of [
  ["로컬 리랭커(bge)      ", local],
  [`Claude(${RERANK_MODEL})`, claude],
] as const) {
  console.log(`${name}  ${top(r.result, 1).padStart(7)}  ${top(r.result, 3).padStart(6)}  ${top(r.result, 5).padStart(6)}  ${Math.round(r.msPerQuestion)}ms`);
}
console.log(`\nClaude 토큰: 입력 ${usage.input} · 출력 ${usage.output} → 약 $${cost.toFixed(4)} (질문당 $${(cost / questions.length).toFixed(5)})`);
if (usage.failed) console.log(`형식을 지키지 못한 응답: ${usage.failed}개 (하이브리드 순서로 대신했어요)`);

// 두 방법의 1위가 다른 질문
const diff = questions.filter((_, i) => local.result.rows[i].rank !== claude.result.rows[i].rank);
if (diff.length) {
  console.log("\n정답 순위가 다른 질문:");
  for (const q of diff) {
    const i = questions.indexOf(q);
    const show = (r: number | null) => (r ? `${r}위` : "✗");
    console.log(`  ${q.id}. ${q.question}  로컬 ${show(local.result.rows[i].rank)} / Claude ${show(claude.result.rows[i].rank)}`);
  }
}
