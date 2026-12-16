// 서버의 ping에 pong으로 답하지 않는 클라이언트
//   배터리가 꺼지거나 네트워크가 갑자기 사라진 노트북을 흉내 내요.
//   실행: (ws-heartbeat 서버를 켠 뒤) npm run silent-client
import WebSocket from "ws";

const ws = new WebSocket("ws://localhost:4000/ws", { autoPong: false });

function time() {
  return new Date().toLocaleTimeString("ko-KR");
}

ws.on("open", () => console.log(`${time()} 연결됨. 이제 ping이 와도 pong을 보내지 않아요.`));
ws.on("ping", () => console.log(`${time()} ping 받음 (pong은 보내지 않아요)`));
ws.on("close", (code) => console.log(`${time()} 연결 종료: 코드 ${code}`));
