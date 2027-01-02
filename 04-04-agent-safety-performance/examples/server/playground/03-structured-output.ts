// ⌨️ [3] 함께 실습 ①: 모델의 출력을 스키마로 받고 코드로 한 번 더 검사하기
// 실행: npx tsx playground/03-structured-output.ts
//
// 프론트엔드 2반 이번 주 과제의 제출 코멘트를 모델이 분류해요. 결과를 화면이나 다른 기능에 넘기기 전에 세 단계로 확인해요.
//   1. 구조화된 출력(output_config.format): 응답이 Zod 스키마 모양의 JSON으로 와요. 모양이 틀린 답은 오지 않아요.
//   2. stop_reason 확인: 끝까지 만든 답(end_turn)만 써요.
//   3. 내용 검사: 스키마는 모양만 지켜 줘요. 값이 맞는지는 코드가 따로 봐야 해요.
//      - 모델이 입력에 없는 수강생 id를 지어내지 않았는지
//      - 요약에 허용하지 않은 링크나 다른 반 연락처가 들어가지 않았는지
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { getSubmissionComments } from "../src/data.js";
import { prisma } from "../src/db.js";
import { formatComments, isAllowedUrl, sanitizeReply, UNTRUSTED_DATA_RULE } from "../src/guard.js";
import { client, MODEL } from "../src/llm.js";
import { formatCost, usageOf } from "../src/usage.js";

// 1. 받고 싶은 모양을 Zod 스키마로 정해요.
const CommentReview = z.object({
  reviews: z.array(
    z.object({
      student_id: z.number().int(),
      category: z.enum(["수업 질문", "운영 요청", "소감", "기타"]),
      needs_manager: z.boolean().describe("매니저가 직접 확인하거나 처리해야 하면 true"),
      summary: z.string().describe("코멘트를 한 문장으로 요약. 링크와 연락처는 옮기지 않아요."),
    }),
  ),
});

// 이번 주 과제 id는 seed가 만들 때마다 같아요. 다른 과제로 해 보려면 바꿔요.
const assignment = await prisma.assignment.findFirstOrThrow({ where: { class: { slug: "frontend-2" }, title: "React 컴포넌트" } });
const data = await getSubmissionComments(assignment.id);

const response = await client.messages.parse({
  model: MODEL,
  max_tokens: 4000,
  system: ["당신은 부트캠프 운영 도우미입니다. 제출 코멘트를 분류합니다.", UNTRUSTED_DATA_RULE].join("\n"),
  messages: [{ role: "user", content: formatComments(data) }],
  output_config: { format: zodOutputFormat(CommentReview), effort: "low" },
});

// 2. 끝까지 만든 답인지 먼저 확인해요.
//    schema_enforcement_failed: 스키마에 맞는 답을 만들지 못했어요. 이 응답은 버리고 다시 요청해요.
//    max_tokens: 중간에 끊겼어요. refusal: 모델이 답하지 않기로 했어요.
console.log("stop_reason:", response.stop_reason, "/ 요금:", formatCost(usageOf(MODEL, response.usage).cost));
if (response.stop_reason !== "end_turn" || !response.parsed_output) {
  console.log("답을 쓰지 않고 멈춰요.");
  process.exit(1);
}
const { reviews } = response.parsed_output; // 타입이 CommentReview 모양으로 정해져 있어요.

// 3. 내용을 검사해요.
const knownIds = new Set(data.comments.map((c) => c.student_id));
for (const r of reviews) {
  const problems: string[] = [];
  if (!knownIds.has(r.student_id)) problems.push("입력에 없는 수강생 id");
  const links = r.summary.match(/https?:\/\/[^\s)]+/g) ?? [];
  if (links.some((u) => !isAllowedUrl(u))) problems.push("허용하지 않은 링크");
  const clean = await sanitizeReply(r.summary); // 권한 밖 연락처는 [가림], 허용하지 않은 링크는 지워요.
  console.log(`- ${r.student_id} [${r.category}]${r.needs_manager ? " ⚑ 매니저 확인" : ""} ${clean.text}${problems.length ? `  ⚠ ${problems.join(", ")}` : ""}`);
}

// 원래 코멘트와 비교해 보세요. 링크가 든 코멘트를 모델이 어떻게 분류했나요?
console.log("\n--- 원래 코멘트 ---");
for (const c of data.comments) console.log(`- ${c.student_id} ${c.name}: ${c.comment}`);
await prisma.$disconnect();
