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
  // TODO 3 (1): 응답 본문을 조각으로 읽으면서, 빈 줄로 끝난 이벤트를 하나씩 onEvent에 넘기세요.
  //   1. response.body.pipeThrough(new TextDecoderStream()).getReader()로 글자를 읽는 reader를 만들어요.
  //   2. reader.read()가 { value, done }을 줘요. done이 true가 될 때까지 value를 buffer에 이어 붙여요.
  //   3. buffer에 "\n\n"이 있는 동안, 그 앞까지를 이벤트 하나로 잘라 내고 buffer에서 지워요.
  //   4. 이벤트의 줄 중 "data:"로 시작하는 줄에서 "data:" 뒤의 글을 JSON.parse해서 onEvent에 넘겨요.
}
