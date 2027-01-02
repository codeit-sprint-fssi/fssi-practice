-- ⌨️ [3] 함께 실습 ②: pgvector 둘러보기
-- npm run psql로 접속한 뒤, 단계마다 한 덩어리씩 복사해서 붙여 넣으세요.
-- (npm run db:setup과 npm run ingest를 먼저 실행해 document_chunks에 청크가 있어야 해요.)

-- 1. 설치된 확장 확인: vector(pgvector)와 pg_trgm이 보여야 해요.
\dx

-- 2. 테이블 구조: embedding 열의 타입이 vector(1024)예요.
\d document_chunks

-- 3. 거리 연산자 세 가지. 작을수록 가까워요.
--    <=> 코사인 거리(1 - 코사인 유사도), <-> 유클리드 거리, <#> 내적에 -1을 곱한 값
SELECT '[1,0]'::vector <=> '[1,0]'::vector AS same,
       '[1,0]'::vector <=> '[0,1]'::vector AS right_angle,
       '[1,0]'::vector <=> '[-1,0]'::vector AS opposite;

-- 4. 청크끼리 비교: "규정 제9조" 청크와 가까운 청크 5개.
--    psql에서는 글을 임베딩할 수 없어서, 이미 저장된 청크의 벡터를 질문 대신 써요.
SELECT c.id, c.refs, round((1 - (c.embedding <=> q.embedding))::numeric, 3) AS similarity, left(c.content, 40) AS content
FROM document_chunks c,
     (SELECT embedding FROM document_chunks WHERE '규정 제9조' = ANY (refs) LIMIT 1) q
ORDER BY c.embedding <=> q.embedding
LIMIT 5;

-- 5. 인덱스가 없을 때의 실행 계획: Seq Scan(모든 청크와 거리 계산) 후 Sort
EXPLAIN (ANALYZE, COSTS OFF, BUFFERS OFF)
SELECT c.id
FROM document_chunks c,
     (SELECT embedding FROM document_chunks WHERE '규정 제9조' = ANY (refs) LIMIT 1) q
ORDER BY c.embedding <=> q.embedding
LIMIT 5;

-- 6. HNSW 인덱스 만들기. <=>(코사인 거리)로 정렬하니 vector_cosine_ops를 써요.
CREATE INDEX document_chunks_embedding_hnsw ON document_chunks USING hnsw (embedding vector_cosine_ops);

-- 7. 인덱스를 쓰는지 확인. 실행 계획은 npm run explain으로 봐요. (질문을 임베딩해서 EXPLAIN ANALYZE를 실행해요)
--    psql 밖의 터미널에서:
--      npm run explain                 → 청크가 적어서 여전히 Seq Scan을 골라요.
--      npm run explain -- --no-seqscan → Index Scan using document_chunks_embedding_hnsw

-- 8. 흔한 실수: 연산자와 인덱스의 거리 종류가 다르면 인덱스를 못 써요.
DROP INDEX document_chunks_embedding_hnsw;
CREATE INDEX document_chunks_embedding_hnsw ON document_chunks USING hnsw (embedding vector_l2_ops);
--      npm run explain -- --no-seqscan → 인덱스를 만들었는데도 Seq Scan + Sort

-- 9. 바르게 되돌려 두기
DROP INDEX document_chunks_embedding_hnsw;
CREATE INDEX document_chunks_embedding_hnsw ON document_chunks USING hnsw (embedding vector_cosine_ops);

-- 10. 검색 설정 확인 (pgvector 1.0 기본값)
--     hnsw.ef_search: 한 번 검색할 때 살펴보는 후보 수(기본 40). 크게 하면 정확하지만 느려요.
--     hnsw.iterative_scan: WHERE 조건으로 결과가 모자라면 인덱스를 더 훑을지(기본 strict_order)
SHOW hnsw.ef_search;
SHOW hnsw.iterative_scan;
