// 서버가 브라우저로 보내는 SSE(Server-Sent Events) 응답 ([02-02: Server-Sent Events와 실시간 패턴])
//
// 한 이벤트는 "event:" 줄과 "data:" 줄, 그리고 빈 줄 하나로 끝나요.
//   event: text
//   data: {"type":"text","text":"안녕"}
//   (빈 줄)
// 빈 줄이 없으면 브라우저는 이벤트가 아직 끝나지 않았다고 보고 기다려요.
import type { Response } from "express";
import type { StreamEvent } from "./agent.js";

// SSE 응답을 시작해요. 헤더를 바로 보내서 브라우저가 기다리지 않고 읽기 시작하게 해요.
export function openStream(res: Response) {
  res.status(200);
  res.set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform", // 중간의 프록시가 모아 두거나 압축하지 않게 해요.
    Connection: "keep-alive",
    "X-Accel-Buffering": "no", // Nginx가 모아 두지 않게 해요.
  });
  res.flushHeaders();
}

// TODO 1 (1): 이벤트 하나를 SSE 형식으로 res.write()로 쓰세요. 지금은 아무것도 쓰지 않아요.
//   event: 이벤트 종류 (event.type)
//   data: 이벤트 전체를 JSON 한 줄로 (JSON.stringify)
//   (빈 줄)  ← 이벤트가 끝났다는 표시예요. 이 줄이 없으면 브라우저는 이벤트가 끝나지 않았다고 보고 기다려요.
export function writeEvent(res: Pick<Response, "write">, event: StreamEvent) {}
