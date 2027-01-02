// 문서 검색: 질문과 뜻이 가까운 청크 찾기 ([2], [3])
import { prisma } from "./db.js";
import { embedOne, toSql } from "./embedding.js";

export type SearchHit = {
  chunkId: number;
  refs: string[];
  content: string;
  title: string; // 문서 제목
  kind: string; // rule | faq | notice
  audience: string;
  publishedOn: string; // YYYY-MM-DD
  score: number; // 코사인 유사도 (클수록 가까움)
};

type Row = Omit<SearchHit, "score" | "publishedOn"> & { publishedOn: Date; score: number };
const toHit = (r: Row): SearchHit => ({ ...r, score: Number(r.score), publishedOn: r.publishedOn.toISOString().slice(0, 10) });

// TODO 2: 질문과 뜻이 가까운 청크 k개를 찾으세요.
//   1. embedOne()으로 질문을 임베딩하고 toSql()로 SQL에 넘길 글자로 바꿔요. (문서와 같은 모델이어야 해요)
//   2. prisma.$queryRaw<Row[]>`...`로 document_chunks와 documents를 JOIN해서 가져와요.
//      SELECT 열 이름은 Row 타입에 맞춰 별칭을 붙여요. 예) c.id AS "chunkId", d.published_on AS "publishedOn"
//   3. <=>는 코사인 "거리"예요. 작을수록 가까우니 ORDER BY c.embedding <=> ${v}::vector (작은 순서) LIMIT ${k}
//   4. score에는 유사도 = 1 - 거리를 넣어요. (클수록 가까움, 화면에 보이는 점수)
//   5. rows.map(toHit)으로 돌려줘요.
export async function vectorSearch(query: string, k = 5): Promise<SearchHit[]> {
  throw new Error("TODO 2: vectorSearch를 작성하세요.");
}
