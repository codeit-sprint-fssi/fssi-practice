// 문서 검색 ([04-03: RAG와 벡터 검색]에서 만든 코드 그대로예요)
//
//   vectorSearch   질문을 임베딩해서 코사인 거리가 가까운 청크 찾기
//   keywordSearch  pg_trgm의 글자 조각 유사도로 찾기
//   rrf            여러 검색 결과를 순위로 합치기
//   hybridSearch   벡터 + 키워드를 RRF로 합치기
//   rerankSearch   하이브리드 후보를 리랭커로 다시 줄 세우기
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

// 트랙을 주면 그 트랙 문서와 전체 대상 문서만 찾아요. ([04-03: RAG와 벡터 검색])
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

// 키워드 검색. 질문과 청크가 글자 조각(3글자씩)을 얼마나 함께 가졌는지로 점수를 매겨요.
// word_similarity(질문, 청크)는 청크 안에서 질문과 가장 많이 겹치는 부분의 유사도예요. (0~1)
export async function keywordSearch(query: string, k = 5, filter?: SearchFilter): Promise<SearchHit[]> {
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT c.id AS "chunkId", c.refs, c.content, d.title, d.kind, d.audience, d.published_on AS "publishedOn",
           word_similarity(${query}, c.content) AS score
    FROM document_chunks c JOIN documents d ON d.id = c.document_id
    WHERE true ${trackCondition(filter)}
    ORDER BY score DESC, c.id
    LIMIT ${k}`;
  return rows.map(toHit);
}

// RRF(Reciprocal Rank Fusion). 점수 대신 순위로 합쳐요. 각 목록에서 r위인 청크는 1 / (60 + r)점을 받아요.
// 벡터 점수(0.5~0.8)와 키워드 점수(0.1~0.7)는 척도가 달라서 그대로 더할 수 없기 때문이에요.
export function rrf(lists: SearchHit[][], k = 60): SearchHit[] {
  const merged = new Map<number, SearchHit>();
  for (const list of lists) {
    list.forEach((hit, i) => {
      const prev = merged.get(hit.chunkId);
      const add = 1 / (k + i + 1);
      merged.set(hit.chunkId, { ...hit, score: (prev?.score ?? 0) + add });
    });
  }
  return [...merged.values()].sort((a, b) => b.score - a.score);
}

export async function hybridSearch(query: string, k = 5, filter?: SearchFilter, candidates = 20): Promise<SearchHit[]> {
  const [byVector, byKeyword] = await Promise.all([vectorSearch(query, candidates, filter), keywordSearch(query, candidates, filter)]);
  return rrf([byVector, byKeyword]).slice(0, k);
}

// 하이브리드로 후보를 넓게(20개) 뽑고, 리랭커가 질문과 함께 읽어 다시 줄 세운 뒤 상위 k개만 써요.
export async function rerankSearch(query: string, k = 5, filter?: SearchFilter, candidates = 20): Promise<SearchHit[]> {
  const pool = await hybridSearch(query, candidates, filter, candidates);
  const scores = await rerankScores(query, pool.map((h) => h.content));
  return pool
    .map((h, i) => ({ ...h, score: scores[i] }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}
