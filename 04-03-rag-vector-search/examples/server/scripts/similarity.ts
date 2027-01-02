// 👀 [2] 강사 시연: 임베딩은 무엇을 가깝다고 볼까요?
// 실행: npx tsx scripts/similarity.ts      (요금 없음, 이 컴퓨터의 모델)
//
// 문장 두 개씩 임베딩해서 코사인 유사도를 비교해요.
import { cosineSimilarity, embed } from "../src/embedding.js";

const PAIRS: [string, string, string][] = [
  ["단어가 다르고 뜻이 같음", "수업에 못 나가면 어떻게 되나요?", "결석하면 어떤 불이익이 있나요?"],
  ["단어가 같고 뜻이 다름", "결석하면 어떤 불이익이 있나요?", "결석한 친구에게 수업 자료를 어떻게 전하나요?"],
  ["주제가 전혀 다름", "결석하면 어떤 불이익이 있나요?", "강의실 와이파이 비밀번호가 뭐예요?"],
  ["번호만 다름", "프론트엔드 1반 과제 7 마감", "프론트엔드 2반 과제 7 마감"],
  ["언어가 다름", "결석하면 어떤 불이익이 있나요?", "What happens if I miss a class?"],
];

const vectors = await embed(PAIRS.flatMap(([, a, b]) => [a, b]));
PAIRS.forEach(([label, a, b], i) => {
  const s = cosineSimilarity(vectors[i * 2], vectors[i * 2 + 1]);
  console.log(`${s.toFixed(3)}  [${label}]\n       ${a}\n       ${b}`);
});
