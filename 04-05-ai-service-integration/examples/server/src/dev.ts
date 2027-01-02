// 개발 패널의 스위치: 스트리밍을 눈으로 확인하고 문제를 흉내 내요.
//   slowText:  글자 조각마다 0.15초씩 늦게 보내요. 글자가 흘러 들어오는 모습과 중지 버튼을 확인하기 좋아요.
//   failModel: 모델이 답을 쓰는 도중에 API 오류가 난 것처럼 만들어요. 화면이 오류를 보여 주고 다음 질문을 받는지 확인해요.
//   oneShot:   스트리밍을 끈 것처럼, 이벤트를 모아 두었다가 답이 끝나면 한 번에 보내요. ([1]에서 빈 화면을 기다리는 느낌을 비교해요)
import { setTimeout as sleep } from "node:timers/promises";
import type { ModelStream, StreamMessage } from "./agent.js";

export const streamFlags = { slowText: false, failModel: false, oneShot: false };

export function withDevFlags(inner: StreamMessage): StreamMessage {
  return (body, signal) => {
    const stream = inner(body, signal);
    const wrapped: ModelStream = {
      async *[Symbol.asyncIterator]() {
        let texts = 0;
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            texts++;
            if (streamFlags.failModel && texts > 5) throw new Error("529 overloaded_error: 모델 API가 잠시 바빠요. (개발 패널의 '모델 오류 흉내' 스위치)");
            if (streamFlags.slowText) await sleep(150, undefined, { signal });
          }
          yield event;
        }
      },
      finalMessage: () => stream.finalMessage(),
    };
    return wrapped;
  };
}
