# [02-02: Server-Sent Events와 실시간 패턴] 실습 코드

## 폴더 구성

| 폴더 | 내용 |
|---|---|
| `examples/server/` | 강의 예제 서버. `src/`는 완성 코드, `playground/`는 ⌨️ 함께 실습 때 코드를 직접 쓰는 폴더, `public/`은 예제에서 쓰는 브라우저 페이지 |
| `examples/client/` | React(Next.js)에서 `EventSource`로 공지를 받는 예제 ([4] 강사 시연) |
| `starter/practice-1/` | [6] 실습 1 시작 코드: 실시간 공지 (`server/`, `client/`) |
| `starter/practice-2/` | [8] 실습 2 시작 코드: 반별 공지와 개인 알림 (`server/`, `client/`) |

## 설치

```bash
# 저장소 맨 위 폴더에서 시작합니다.

# 강의 예제 서버
(cd 02-02-sse/examples/server && npm install)

# [6] 실습 1, [8] 실습 2 시작 코드 (실습 시간에 설치해도 됩니다)
(cd 02-02-sse/starter/practice-1/server && npm install)
(cd 02-02-sse/starter/practice-1/client && npm install)
(cd 02-02-sse/starter/practice-2/server && npm install)
(cd 02-02-sse/starter/practice-2/client && npm install)
```

## 실행

```bash
# 강의 예제 서버 (교재의 각 장에 나오는 이름으로 실행합니다)
cd 02-02-sse/examples/server
npm run clock   # notice, reconnect, reconnect:no-resume, heartbeat, channels, buffering, buffering:fixed
# 실행한 뒤 http://localhost:4000 에서 예제 페이지 목록을 볼 수 있습니다. (channels는 http://localhost:4100/channels.html)

# [6] 실습 1: 터미널을 세 개 엽니다 ([8] 실습 2는 practice-1을 practice-2로 바꿉니다)
cd 02-02-sse/starter/practice-1/server && npm run dev     # 터미널 1: 서버 http://localhost:4000
cd 02-02-sse/starter/practice-1/client && npm run dev     # 터미널 2: 화면 http://localhost:3000
cd 02-02-sse/starter/practice-1/server && npm run check   # 터미널 3: 서버 TODO 자동 확인
```

예제 서버와 실습 서버는 모두 4000번 포트를 씁니다. 다른 서버를 켜기 전에 켜 둔 서버를 `Ctrl + C`로 끄세요.
