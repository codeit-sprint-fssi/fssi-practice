-- 실습 1에서 만든 HNSW 인덱스예요. 검색은 <=>(코사인 거리)로 하니 vector_cosine_ops를 써요.
CREATE INDEX "document_chunks_embedding_hnsw_idx" ON "document_chunks" USING hnsw ("embedding" vector_cosine_ops);
