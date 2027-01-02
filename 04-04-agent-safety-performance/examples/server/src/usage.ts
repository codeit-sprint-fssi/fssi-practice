// 토큰 사용량과 요금 계산 ([5])
//
// 응답의 usage에는 입력 토큰이 세 갈래로 나뉘어 와요.
//   input_tokens                 캐시와 상관없이 처리한 입력 (기본 가격)
//   cache_creation_input_tokens  캐시에 새로 저장한 입력 (5분 캐시는 기본 가격의 1.25배)
//   cache_read_input_tokens      캐시에서 읽은 입력 (모델마다 기본 가격의 0.05~0.1배)
// 세 값을 더한 것이 그 요청의 전체 입력 토큰이에요.
//
// 가격(100만 토큰당 달러)은 2027-01-02에 Claude API 가격표에서 옮겼어요. 가격은 바뀔 수 있으니 공식 문서를 확인하세요.
//   https://platform.claude.com/docs/en/about-claude/pricing
import type Anthropic from "@anthropic-ai/sdk";

type Price = { input: number; cacheWrite: number; cacheRead: number; output: number };
export const PRICES: Record<string, Price> = {
  "claude-opus-5-6": { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 },
  "claude-sonnet-5-6": { input: 2, cacheWrite: 2.5, cacheRead: 0.1, output: 10 },
  "claude-haiku-5-5": { input: 0.1, cacheWrite: 0.125, cacheRead: 0.01, output: 0.5 }, // 입력 10만 토큰 이하 요청의 가격
};

export type UsageTotals = { input: number; cacheWrite: number; cacheRead: number; output: number; cost: number };
export const emptyUsage = (): UsageTotals => ({ input: 0, cacheWrite: 0, cacheRead: 0, output: 0, cost: 0 });

// 응답 하나의 사용량을 정리하고 요금을 계산해요.
export function usageOf(model: string, u: Anthropic.Usage): UsageTotals {
  const p = PRICES[model] ?? PRICES["claude-opus-5-6"];
  const input = u.input_tokens;
  const cacheWrite = u.cache_creation_input_tokens ?? 0;
  const cacheRead = u.cache_read_input_tokens ?? 0;
  const output = u.output_tokens;
  const cost = (input * p.input + cacheWrite * p.cacheWrite + cacheRead * p.cacheRead + output * p.output) / 1_000_000;
  return { input, cacheWrite, cacheRead, output, cost };
}

export function addUsage(total: UsageTotals, u: UsageTotals) {
  total.input += u.input;
  total.cacheWrite += u.cacheWrite;
  total.cacheRead += u.cacheRead;
  total.output += u.output;
  total.cost += u.cost;
}

export const formatCost = (dollars: number) => `$${dollars.toFixed(4)}`;
