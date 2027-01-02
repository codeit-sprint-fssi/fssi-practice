// ⌨️ [2] 함께 실습 ①: 문장을 임베딩하고 질문과 가까운 순서로 줄 세우기
// 실행: npx tsx playground/02-embed.ts
//
// 아래 QUERY와 SENTENCES를 바꿔 가며 다시 실행해 보세요. 요금은 들지 않아요. (이 컴퓨터에서 실행하는 모델)
import { cosineSimilarity, embed, EMBEDDING_DIM } from "../src/embedding.js";

const QUERY = "수업에 못 나가면 어떻게 되나요?";

const SENTENCES = [
  "한 달에 결석이 2회가 되면 담임 매니저가 면담을 한다.",
  "질병으로 병원 진료를 받은 날은 진료확인서를 내면 출석으로 인정한다.",
  "지각, 조퇴, 외출을 합쳐 3회가 되면 결석 1회로 본다.",
  "12월 25일(금)과 1월 1일(금)은 휴강입니다.",
  "강의실 와이파이 이름이 bootcamp-5G로 바뀝니다.",
  "노트북이 필요한 훈련생은 운영팀에 신청하세요.",
];

// 1. 임베딩: 글 하나가 숫자 1024개가 돼요.
const [queryVector, ...vectors] = await embed([QUERY, ...SENTENCES]);
console.log(`벡터 길이(차원): ${queryVector.length} (EMBEDDING_DIM = ${EMBEDDING_DIM})`);
console.log(`질문 벡터의 앞 5개 숫자: [${queryVector.slice(0, 5).map((x) => x.toFixed(4)).join(", ")}, …]`);

// 2. 질문과 문장마다 코사인 유사도를 재고, 큰 순서(가까운 순서)로 줄 세워요.
const ranked = SENTENCES.map((text, i) => ({ text, similarity: cosineSimilarity(queryVector, vectors[i]) })).sort(
  (a, b) => b.similarity - a.similarity,
);
console.log(`\n질문: ${QUERY}`);
ranked.forEach((r, i) => console.log(`${i + 1}. ${r.similarity.toFixed(3)}  ${r.text}`));
