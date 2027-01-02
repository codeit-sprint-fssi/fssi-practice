// 임베딩 모델과 리랭커 내려받기
// 실행: npm run models:download
//
// 두 모델(합계 약 1.1GB)을 단원 폴더의 .models/에 한 번만 받아 두면, 예제와 실습 서버가 모두 같이 써요.
// 이미 받아 두었으면 내려받지 않고 바로 불러와서 잘 동작하는지만 확인해요.
import { execSync } from "node:child_process";
import { env } from "@huggingface/transformers";
import { embedOne, EMBEDDING_MODEL } from "../src/embedding.js";
import { rerankScores, RERANK_MODEL } from "../src/rerank.js";

console.log(`모델 폴더: ${env.cacheDir}`);

let started = performance.now();
const vector = await embedOne("모델이 잘 동작하는지 확인합니다.");
console.log(`✓ 임베딩 모델 ${EMBEDDING_MODEL}: 벡터 ${vector.length}차원 (${((performance.now() - started) / 1000).toFixed(1)}초)`);

started = performance.now();
const [related, unrelated] = await rerankScores("결석하면 어떻게 되나요?", ["결석이 2회가 되면 면담을 합니다.", "와이파이 이름이 바뀝니다."]);
console.log(`✓ 리랭커 ${RERANK_MODEL}: 관련 ${related.toFixed(3)} / 무관 ${unrelated.toFixed(3)} (${((performance.now() - started) / 1000).toFixed(1)}초)`);

try {
  console.log(`모델 폴더 크기: ${execSync(`du -sh "${env.cacheDir}"`).toString().split("\t")[0]}`);
} catch {
  // du가 없는 환경(Windows)에서는 크기를 건너뛰어요.
}
