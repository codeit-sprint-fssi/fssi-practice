# [02-01: WebSocket 개념] 실습 코드

## 폴더 구성

| 폴더 | 내용 |
|---|---|
| `examples/server/` | 강의 예제 서버. `src/`는 완성 코드, `playground/`는 ⌨️ 함께 실습 때 코드를 직접 쓰는 폴더, `public/`은 예제에서 쓰는 브라우저 페이지 |
| `examples/client/` | React(Next.js)에서 `Socket.io`를 쓰는 예제 ([3]-5 강사 시연) |
| `starter/server/` | [6] 실습 시작 코드: 채팅 서버 |
| `starter/client/` | [6] 실습 시작 코드: 채팅 화면 (Next.js) |

## 설치

```bash
# 저장소 맨 위 폴더에서 시작합니다.

# 강의 예제 서버
(cd 02-01-websocket/examples/server && npm install)

# [6] 실습 시작 코드 (실습 시간에 설치해도 됩니다)
(cd 02-01-websocket/starter/server && npm install)
(cd 02-01-websocket/starter/client && npm install)
```

## 실행

```bash
# 강의 예제 서버 (교재의 각 장에 나오는 이름으로 실행합니다)
cd 02-01-websocket/examples/server
npm run short-polling   # long-polling, ws-chat, ws-heartbeat, socketio-chat, socketio-rooms

# [6] 실습: 터미널을 세 개 엽니다
cd 02-01-websocket/starter/server && npm run dev     # 터미널 1: 서버 http://localhost:4000
cd 02-01-websocket/starter/client && npm run dev     # 터미널 2: 화면 http://localhost:3000
cd 02-01-websocket/starter/server && npm run check   # 터미널 3: 서버 TODO 자동 확인
```
