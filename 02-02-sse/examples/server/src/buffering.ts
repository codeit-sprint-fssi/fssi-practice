// [9] 압축 미들웨어를 붙인 시계 서버: 이벤트가 제때 도착할까요?
//   실행: npm run buffering        → http://localhost:4000/clock.html
//   고친 버전: npm run buffering:fixed
//   curl로 보기: curl -N --compressed http://localhost:4000/time
import compression from "compression";
import express from "express";

const PORT = 4000;
const FLUSH = process.argv.includes("--flush");

const app = express();
app.use(compression()); // 응답을 gzip으로 압축해요. 보통은 응답 크기를 줄여 주는 좋은 미들웨어예요.
app.use(express.static("public"));

app.get("/time", (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders();
  console.log("클라이언트 연결됨");

  let count = 0;
  const timer = setInterval(() => {
    count++;
    res.write(`id: ${count}\ndata: ${new Date().toLocaleTimeString("ko-KR")}\n\n`);
    // compression이 붙여 주는 res.flush(): 지금까지 압축한 내용을 바로 내보내요.
    if (FLUSH) res.flush();
  }, 1000);

  res.on("close", () => {
    clearInterval(timer);
    console.log(`클라이언트 연결 종료 (보낸 시각 ${count}개)`);
  });
});

app.listen(PORT, () => {
  console.log(`압축 시계 서버 실행 중: http://localhost:${PORT}/clock.html (flush ${FLUSH ? "함" : "안 함"})`);
});
