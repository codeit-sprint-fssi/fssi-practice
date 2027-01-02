# playground

수업 중에 직접 실행하고 고쳐 보는 파일이에요. `examples/server` 폴더에서 실행해요.
`07-search-result.ts`만 Claude API를 불러서 요금이 조금 들어요. (한 번에 $0.02 정도) 나머지는 이 컴퓨터의 모델만 써서 요금이 없어요.

| 파일 | 실행 | 하는 일 | 교재 |
|---|---|---|---|
| `02-embed.ts` | `npx tsx playground/02-embed.ts` | 문장을 임베딩하고 질문과 가까운 순서로 줄 세우기 | [2] 함께 실습 |
| `03-pgvector.sql` | `npm run psql`로 접속해서 한 덩어리씩 붙여 넣기 | 거리 연산자, 청크끼리 비교, HNSW 인덱스, 실행 계획 | [3] 함께 실습 |
| `06-hybrid.ts` | `npx tsx playground/06-hybrid.ts` | 벡터 검색과 키워드 검색 결과를 RRF로 합치는 과정 보기 | [6] 함께 실습 |
| `07-search-result.ts` | `npx tsx playground/07-search-result.ts` | 검색 결과를 search_result 블록으로 넣고 출처가 달린 답 받기 | [7] 함께 실습 |

처음 상태로 되돌리려면 `git checkout -- playground`를 실행하세요.
