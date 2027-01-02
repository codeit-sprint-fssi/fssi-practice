// ⌨️ [5] 함께 실습 ②: 프롬프트 캐싱으로 입력 요금과 시간 줄이기
// 실행: npx tsx playground/05-prompt-caching.ts
//       npx tsx playground/05-prompt-caching.ts --model=claude-opus-5-6   (요금이 더 들어요. 약 $0.3)
//
// 운영 문서 세 개(규정, FAQ, 공지)를 통째로 시스템 프롬프트에 넣고 질문을 두 번씩 보내요. 세 가지 방식을 비교해요.
//   A. cache_control 없음                 → 두 번 모두 입력 전체를 기본 가격으로 처리해요.
//   B. 시스템 프롬프트 끝에 cache_control → 첫 번째는 캐시에 저장(1.25배), 두 번째는 캐시에서 읽어요(0.1배 이하).
//   C. B와 같은데 시스템 프롬프트 맨 앞에 지금 시각을 넣음
//      → 앞부분이 매번 달라서 캐시를 한 번도 못 읽어요. 저장 요금(1.25배)만 두 번 내요.
//
// 캐싱이 동작하는 방식은 모델과 상관없이 같아서, 기본으로는 요금이 싼 Haiku로 재요.
import type Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { client } from "../src/llm.js";
import { formatCost, usageOf } from "../src/usage.js";

const model = process.argv.find((a) => a.startsWith("--model="))?.split("=")[1] ?? "claude-haiku-5-5";
const corpus = ["rules.md", "faq.md", "notices.md"]
  .map((f) => readFileSync(new URL(`../../../corpus/${f}`, import.meta.url), "utf8"))
  .join("\n\n");
const instructions = "당신은 부트캠프 운영 도우미입니다. 아래 운영 문서에 있는 내용으로만 한 문장으로 답합니다.";

async function ask(label: string, system: Anthropic.TextBlockParam[], question: string) {
  const started = performance.now();
  const r = await client.messages.create({
    model,
    max_tokens: 1000,
    system,
    messages: [{ role: "user", content: question }],
    output_config: { effort: "low" },
  });
  const ms = Math.round(performance.now() - started);
  const u = usageOf(model, r.usage);
  // 입력 = input_tokens + cache_creation_input_tokens + cache_read_input_tokens
  console.log(
    `${label.padEnd(12)} 입력 ${String(u.input).padStart(5)} | 캐시 저장 ${String(u.cacheWrite).padStart(5)} | 캐시 읽기 ${String(u.cacheRead).padStart(5)} | 출력 ${String(u.output).padStart(4)} | ${formatCost(u.cost)} | ${ms}ms`,
  );
  return u.cost;
}

console.log(`모델: ${model}\n`);
const q1 = "결석을 세 번 하면 어떻게 돼?";
const q2 = "노트북은 언제까지 반납해?";

// A. 캐시 없음
const plain: Anthropic.TextBlockParam[] = [{ type: "text", text: `${instructions}\n\n${corpus}` }];
let a = await ask("A 첫 번째", plain, q1);
a += await ask("A 두 번째", plain, q2);

// B. 시스템 프롬프트 끝에 캐시 표시. 여기까지(도구 → 시스템)가 같으면 다음 요청이 캐시에서 읽어요.
const cached: Anthropic.TextBlockParam[] = [{ type: "text", text: `${instructions}\n\n${corpus}`, cache_control: { type: "ephemeral" } }];
let b = await ask("B 첫 번째", cached, q1);
b += await ask("B 두 번째", cached, q2);

// C. 맨 앞에 지금 시각(밀리초까지)을 넣으면 요청마다 앞부분이 달라져요.
const breaker = (): Anthropic.TextBlockParam[] => [
  { type: "text", text: `지금 시각: ${new Date().toISOString()}\n${instructions}\n\n${corpus}`, cache_control: { type: "ephemeral" } },
];
let c = await ask("C 첫 번째", breaker(), q1);
c += await ask("C 두 번째", breaker(), q2);

console.log(`\n두 번 보낸 요금: A ${formatCost(a)} / B ${formatCost(b)} / C ${formatCost(c)}`);
console.log("B를 한 번 더 실행하면 5분 안에는 첫 번째 요청부터 캐시에서 읽어요. 실행할 때마다 숫자가 어떻게 바뀌는지 보세요.");
