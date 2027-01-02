// 검색 평가: 평가용 질문 세트로 적중률 재기 ([5], [6], 실습)
//
// 적중(hit): 질문의 정답 구역(expected) 중 하나라도 상위 k개 검색 결과 안에 있으면 맞힌 것으로 봐요.
// 적중률 = 맞힌 질문 수 ÷ 전체 질문 수
import type { EvalQuestion } from "./corpus.js";

export type Ranked = { refs: string[] }[]; // 검색 결과 (순위대로)

// 정답이 처음 나온 순위(1부터). 상위 k개 안에 없으면 null이에요.
export function firstHitRank(results: Ranked, expected: string[], k: number): number | null {
  const i = results.slice(0, k).findIndex((r) => r.refs.some((ref) => expected.includes(ref)));
  return i === -1 ? null : i + 1;
}

export type EvalReport = {
  k: number;
  hitRate: number; // 0~1
  hits: number;
  total: number;
  rows: { id: number; type: string; question: string; rank: number | null; top: string[] }[];
};

export async function evaluate(questions: EvalQuestion[], search: (q: string) => Promise<Ranked>, k = 5): Promise<EvalReport> {
  const rows: EvalReport["rows"] = [];
  for (const q of questions) {
    const results = await search(q.question);
    rows.push({ id: q.id, type: q.type, question: q.question, rank: firstHitRank(results, q.expected, k), top: results.slice(0, 3).map((r) => r.refs.join("+")) });
  }
  const hits = rows.filter((r) => r.rank !== null).length;
  return { k, hitRate: hits / rows.length, hits, total: rows.length, rows };
}

export const percent = (x: number) => `${Math.round(x * 100)}%`;
