# playground

수업 중에 직접 실행하고 고쳐 보는 파일이에요. `examples/server` 폴더에서 실행해요. `03-sanitize.ts`를 빼면 모두 Claude API를 불러서 요금이 조금 들어요.

| 파일 | 실행 | 하는 일 | 한 번 요금 | 교재 |
|---|---|---|---|---|
| `03-sanitize.ts` | `npx tsx playground/03-sanitize.ts` | 답 거르기(`sanitizeReply`)와 주소 허용 목록이 무엇을 지우고 막는지 보기 | 없음 (모델을 부르지 않아요) | [3] 함께 실습 ① |
| `03-structured-output.ts` | `npx tsx playground/03-structured-output.ts` | 제출 코멘트를 분류한 결과를 Zod 스키마로 받고, 내용을 코드로 한 번 더 검사하기 | 약 $0.02 | [3] 함께 실습 ① |
| `05-prompt-caching.ts` | `npx tsx playground/05-prompt-caching.ts` | 캐시 없음 / cache_control / 앞부분이 매번 바뀌는 프롬프트를 두 번씩 보내 토큰과 요금 비교하기 | Haiku 약 $0.01, `--model=claude-opus-5-6`이면 약 $0.3 | [5] 함께 실습 ② |
| `06-response-cache.ts` | `npx tsx playground/06-response-cache.ts --flush` | 문서 질문의 답을 Redis에 캐싱하고 HIT/MISS 보기, 비슷한 질문끼리 임베딩 유사도 재 보기 | 약 $0.03 (HIT이면 $0) | [6] 함께 실습 ③ |

`06-response-cache.ts`는 Redis가 켜져 있어야 해요. (`docker compose up -d`)
처음 상태로 되돌리려면 `git checkout -- playground`를 실행하세요.
