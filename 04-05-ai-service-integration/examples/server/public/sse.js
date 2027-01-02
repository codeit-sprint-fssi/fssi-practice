// fetch 응답으로 온 SSE를 읽어 이벤트를 하나씩 onEvent에 넘겨요.
//
// 왜 EventSource가 아니라 fetch일까요?
//   EventSource는 GET 요청만 보낼 수 있어서 질문을 본문(body)에 담지 못해요. 그래서 POST로 보내고,
//   응답 본문(response.body)을 조각으로 읽어 SSE 형식을 직접 나눠요.
//
// 조각은 이벤트 경계와 상관없이 와요. 한 조각에 이벤트가 여러 개 있을 수도, 이벤트 하나가 두 조각에 걸칠 수도 있어요.
// 그래서 받은 글을 buffer에 모아 두고, 빈 줄("\n\n")까지 온 이벤트만 꺼내 처리해요.
//
// 이 파일은 브라우저(app.js)와 자동 확인(scripts/check.ts)이 함께 써요.

/**
 * @param {Response} response fetch의 응답
 * @param {(event: any) => void} onEvent 이벤트 하나({ type, ... })를 받을 함수
 */
export async function readEvents(response, onEvent) {
  // 응답 본문을 글자로 바꿔 읽으면서, 빈 줄로 끝난 이벤트를 하나씩 꺼내요.
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let end;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const raw = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const data = raw
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (data) onEvent(JSON.parse(data));
    }
  }
}
