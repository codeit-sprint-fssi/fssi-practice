// ⌨️ [7] 함께 실습 ④: 검색 결과를 근거로 출처와 함께 답하게 하기
// 실행: npx tsx playground/07-search-result.ts "결석을 세 번 하면 어떻게 되나요?"
//
// 1. 문서를 검색해요. (하이브리드 + 리랭크, 상위 5개)
// 2. 검색 결과를 search_result 블록으로 만들어 질문과 함께 보내요. citations를 켜면
//    모델이 답의 문장마다 어느 검색 결과를 근거로 썼는지(citations) 함께 돌려줘요.
import type Anthropic from "@anthropic-ai/sdk";
import { prisma } from "../src/db.js";
import { client, estimateCost, MODEL } from "../src/llm.js";
import { rerankSearch } from "../src/search.js";

const question = process.argv[2] ?? "결석을 세 번 하면 어떻게 되나요?";
const hits = await rerankSearch(question, 5);

// 검색 결과 하나 = search_result 블록 하나
const searchResults: Anthropic.SearchResultBlockParam[] = hits.map((h) => ({
  type: "search_result",
  source: h.refs.join(", "), // 출처. 예: "규정 제9조"
  title: `${h.title} (${h.publishedOn})`, // 문서 제목과 날짜
  // 청크를 줄마다 글 블록 하나로 나눠요. 모델이 인용할 때 청크 전체가 아니라 필요한 줄만 가리켜요.
  content: h.content
    .split("\n")
    .filter(Boolean)
    .map((text) => ({ type: "text" as const, text })),
  citations: { enabled: true },
}));

const response = await client.messages.create({
  model: MODEL,
  max_tokens: 2000,
  system: [
    "당신은 부트캠프 운영 도우미입니다.",
    "제공된 검색 결과에 있는 내용으로만 답합니다. 검색 결과에 없으면 모른다고 답합니다.",
    "내용이 서로 다른 문서가 있으면 날짜가 최신인 문서를 따릅니다.",
    "한국어로 짧게 답합니다.",
  ].join("\n"),
  messages: [{ role: "user", content: [...searchResults, { type: "text", text: question }] }],
  output_config: { effort: "low" },
});

console.log("검색 결과:", hits.map((h) => h.refs.join(",")).join(" | "));
console.log("\n--- 답 ---");
for (const block of response.content) {
  if (block.type !== "text") continue;
  process.stdout.write(block.text);
  // 인용이 붙은 문장이면 뒤에 출처를 붙여요. 같은 출처는 한 번만 써요.
  const sources = new Set((block.citations ?? []).flatMap((c) => (c.type === "search_result_location" ? [c.source] : [])));
  for (const source of sources) process.stdout.write(` [${source}]`);
}
console.log("\n\n--- 인용 자세히 ---");
for (const block of response.content) {
  if (block.type !== "text") continue;
  for (const c of block.citations ?? []) {
    if (c.type === "search_result_location")
      console.log(`[${c.source}] search_result_index ${c.search_result_index}, 글 블록 ${c.start_block_index}~${c.end_block_index - 1}: ${JSON.stringify(c.cited_text)}`);
  }
}
console.log("\n멈춘 이유:", response.stop_reason, "/ 토큰:", response.usage.input_tokens, "→", response.usage.output_tokens, estimateCost(response.usage));
await prisma.$disconnect();
