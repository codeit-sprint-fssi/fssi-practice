// 운영 도우미 서버를 켜요. API와 화면은 src/app.ts에 있어요.
// 실행: npm run dev → http://localhost:4000
import { createApp } from "./app.js";
import { embedOne } from "./embedding.js";
import { MODEL } from "./llm.js";
import { rerankScores } from "./rerank.js";

createApp().listen(4000, async (error) => {
  // Express 5는 포트를 열지 못한 오류(예: 다른 서버가 4000번을 쓰는 중)를 여기로 넘겨요. 던져서 서버를 멈춰요.
  if (error) throw error;
  console.log(`운영 도우미: http://localhost:4000 (모델 ${MODEL})`);
  // 첫 질문이 느리지 않도록 임베딩 모델과 리랭커를 미리 불러 둬요.
  const started = performance.now();
  await Promise.all([embedOne("준비"), rerankScores("준비", ["준비"])]);
  console.log(`임베딩 모델과 리랭커를 불러왔어요. (${((performance.now() - started) / 1000).toFixed(1)}초)`);
});
