# playground

수업 중에 직접 실행하고 고쳐 보는 파일이에요. `examples/server` 폴더에서 `npx tsx playground/파일이름.ts`로 실행해요.
모두 진짜 모델을 불러서 요금이 조금 들어요. (한 번에 $0.01~0.03 정도)

| 파일 | 하는 일 | 교재 |
|---|---|---|
| `01-first-call.ts` | Claude API 첫 호출, 응답 구조 보기 | [1] 함께 실습 |
| `01-multi-turn.ts` | 이전 대화를 다시 보내야 이어지는 것 보기 | [1] 함께 실습 |
| `02-one-round.ts` | 도구 하나로 한 번 왕복하기 | [2] 함께 실습 |
| `05-agent-loop.ts` | 모델이 답할 때까지 반복하는 루프 직접 쓰기 | [5] 함께 실습 |
| `05-tool-runner.ts` | 같은 루프를 SDK의 Tool Runner로 돌리기 | [5] 함께 실습 |

처음 상태로 되돌리려면 `git checkout -- playground`를 실행하세요.
