// 문서 검색 ([3], [6])
//
//   vectorSearch   질문을 임베딩해서 코사인 거리가 가까운 청크 찾기 (실습 1, 제공)
//   keywordSearch  pg_trgm의 글자 조각 유사도로 찾기 (TODO 2)
//   rrf            여러 검색 결과를 순위로 합치기 (TODO 2)
//   hybridSearch   벡터 + 키워드를 RRF로 합치기 (제공)
//   rerankSearch   하이브리드 후보를 리랭커로 다시 줄 세우기 (TODO 3)
import { Prisma } from "./generated/prisma/client.js";
import { prisma } from "./db.js";
import { embedOne, toSql } from "./embedding.js";
import { rerankScores } from "./rerank.js";

export type SearchHit = {
  chunkId: number;
  refs: string[];
  content: string;
  title: string; // 문서 제목
  kind: string; // rule | faq | notice
  audience: string;
  publishedOn: string; // YYYY-MM-DD
  score: number; // 방법마다 뜻이 달라요. (벡터: 코사인 유사도, 키워드: 글자 조각 유사도, RRF: 순위 점수, 리랭크: 0~1)
};

export type SearchFilter = { track?: "frontend" | "backend" | "ai" };

type Row = Omit<SearchHit, "score" | "publishedOn"> & { publishedOn: Date; score: number };
const toHit = (r: Row): SearchHit => ({ ...r, score: Number(r.score), publishedOn: r.publishedOn.toISOString().slice(0, 10) });

// 트랙을 주면 그 트랙 문서와 전체 대상 문서만 찾아요. ([5] 메타데이터로 거르기)
const trackCondition = (f?: SearchFilter) =>
  f?.track ? Prisma.sql`AND (d.track IS NULL OR d.track = ${f.track})` : Prisma.empty;

// 벡터 검색: <=>는 코사인 거리(0에 가까울수록 비슷함)예요. 유사도 = 1 - 거리.
export async function vectorSearch(query: string, k = 5, filter?: SearchFilter): Promise<SearchHit[]> {
  const v = toSql(await embedOne(query));
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT c.id AS "chunkId", c.refs, c.content, d.title, d.kind, d.audience, d.published_on AS "publishedOn",
           1 - (c.embedding <=> ${v}::vector) AS score
    FROM document_chunks c JOIN documents d ON d.id = c.document_id
    WHERE c.embedding IS NOT NULL ${trackCondition(filter)}
    ORDER BY c.embedding <=> ${v}::vector
    LIMIT ${k}`;
  return rows.map(toHit);
}

// TODO 2 (1): 키워드 검색을 작성하세요. 질문과 청크가 글자 조각(3글자씩)을 얼마나 함께 가졌는지로 점수를 매겨요.
//   - vectorSearch와 같은 열을 가져오되, score는 word_similarity(${query}, c.content)예요. (0~1, 클수록 많이 겹침)
//     word_similarity(질문, 청크)는 청크 안에서 질문과 가장 많이 겹치는 부분의 유사도예요.
//   - 점수가 큰 순서로 정렬하고(ORDER BY score DESC, c.id), LIMIT ${k}개만 가져와요.
//   - 트랙 필터는 vectorSearch처럼 WHERE true ${trackCondition(filter)}로 넣을 수 있어요.
export async function keywordSearch(query: string, k = 5, filter?: SearchFilter): Promise<SearchHit[]> {
  throw new Error("TODO 2: keywordSearch를 작성하세요.");
}

// TODO 2 (2): RRF(Reciprocal Rank Fusion)로 여러 검색 결과를 합치세요.
//   - 벡터 점수(0.5~0.8)와 키워드 점수(0.1~0.7)는 척도가 달라서 그대로 더할 수 없어요. 점수 대신 순위를 써요.
//   - 각 목록에서 r위(1부터)인 청크는 1 / (k + r)점을 받아요. 여러 목록에 있으면 점수를 더해요.
//   - 같은 청크(chunkId)는 한 번만 남기고, score를 합친 점수로 바꾼 뒤 큰 순서로 정렬해서 돌려줘요.
//   - 힌트: Map<number, SearchHit>에 chunkId별로 모아요.
export function rrf(lists: SearchHit[][], k = 60): SearchHit[] {
  throw new Error("TODO 2: rrf를 작성하세요.");
}

export async function hybridSearch(query: string, k = 5, filter?: SearchFilter, candidates = 20): Promise<SearchHit[]> {
  const [byVector, byKeyword] = await Promise.all([vectorSearch(query, candidates, filter), keywordSearch(query, candidates, filter)]);
  return rrf([byVector, byKeyword]).slice(0, k);
}

// TODO 3: 리랭크 단계를 넣으세요.
//   1. hybridSearch(query, candidates, filter, candidates)로 후보를 넓게(20개) 뽑아요.
//   2. rerankScores(query, 후보들의 content 배열)로 후보마다 0~1 점수를 받아요. (후보와 같은 순서예요)
//   3. 후보의 score를 리랭커 점수로 바꾸고, 큰 순서로 정렬해서 상위 k개만 돌려줘요.
export async function rerankSearch(query: string, k = 5, filter?: SearchFilter, candidates = 20): Promise<SearchHit[]> {
  throw new Error("TODO 3: rerankSearch를 작성하세요.");
}
