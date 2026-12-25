# playground — 함께 실습 폴더

교재에서 **⌨️ 함께 실습** 표시가 있는 부분의 코드를 이 폴더에 직접 작성합니다.

```bash
# 저장소 맨 위 폴더에서 실행합니다.
cd 03-01-redis/examples/server
npx tsx playground/redis-basics.ts                           # [2] 함께 실습
npx tsx watch playground/dashboard-server.ts                 # [4] 함께 실습
npx tsx watch playground/session-server.ts --port=4001       # [8] 함께 실습 (터미널 두 개)
npx tsx watch playground/session-server.ts --port=4002
```

- 세 파일 모두 시작 부분(연결, 라우트 골격)은 이미 들어 있습니다. 교재의 단계를 따라 Redis를 쓰는 코드만 추가합니다.
- 막히면 같은 이름의 완성 코드가 `src/` 폴더에 있습니다.
