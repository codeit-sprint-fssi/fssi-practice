// [1] 가장 작은 SSE 서버: 1초마다 현재 시각을 보내요.
//   실행: npm run clock → http://localhost:4000/clock.html
//   스트림만 보기: curl -N http://localhost:4000/time
import express from "express";

const PORT = Number(process.env.PORT ?? 4000);

const app = express();
app.use(express.static("public")); // public 폴더의 HTML 파일을 그대로 보내 줘요.

app.get("/time", (req, res) => {
  // 1) "이 응답은 이벤트 스트림이에요"라고 알리고, 헤더를 바로 보내요.
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders();
  console.log("클라이언트 연결됨");

  // 2) res.end()를 부르지 않고, 1초마다 이벤트를 하나씩 이어서 써요.
  let count = 0;
  const timer = setInterval(() => {
    count++;
    res.write(`id: ${count}\n`);
    res.write(`data: ${new Date().toLocaleTimeString("ko-KR")}\n\n`);

    // 5초마다 이름이 붙은 이벤트(alarm)도 하나 보내요. data에는 문자열만 쓸 수 있어서 JSON 문자열로 바꿔요.
    if (count % 5 === 0) {
      res.write(": 5초마다 보내는 알람이에요\n"); // 콜론(:)으로 시작하는 줄은 주석이라 브라우저가 무시해요.
      res.write("event: alarm\n");
      res.write(`data: ${JSON.stringify({ count, text: `${count}초가 지났어요.` })}\n\n`);
    }
  }, 1000);

  // 3) 클라이언트가 떠나면 타이머를 정리해요. (안 하면 아무도 없는 연결에 계속 써요)
  res.on("close", () => {
    clearInterval(timer);
    console.log(`클라이언트 연결 종료 → 타이머 정리 (보낸 시각 ${count}개)`);
  });
});

app.listen(PORT, () => {
  console.log(`시계 서버 실행 중: http://localhost:${PORT}/clock.html`);
});
