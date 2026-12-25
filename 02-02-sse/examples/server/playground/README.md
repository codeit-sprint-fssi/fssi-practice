# playground — 함께 실습 폴더

교재에서 **⌨️ 함께 실습** 표시가 있는 부분의 코드를 이 폴더에 직접 작성합니다.

```bash
# 저장소 맨 위 폴더에서 실행합니다.
cd 02-02-sse/examples/server
npx tsx watch playground/clock.ts          # [1] 함께 실습 ①
npx tsx watch playground/notice-server.ts  # [3] 함께 실습 ②
```

- `public/` 폴더의 HTML 페이지는 이미 준비되어 있어서, 서버 코드만 작성하면 브라우저에서 바로 확인할 수 있습니다.
- 막히면 같은 이름의 완성 코드가 `src/` 폴더에 있습니다.
