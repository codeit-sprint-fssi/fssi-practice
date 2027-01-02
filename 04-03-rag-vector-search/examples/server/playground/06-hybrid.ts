// ⌨️ [6] 함께 실습 ③: 키워드 검색과 RRF로 합치기
// 실행: npx tsx playground/06-hybrid.ts
//       npx tsx playground/06-hybrid.ts "다른 질문"
//
// 같은 질문을 벡터 검색과 키워드 검색으로 찾고, 두 순위를 RRF로 합치는 과정을 한 단계씩 보여 줘요.
import { prisma } from "../src/db.js";
import { keywordSearch, rrf, vectorSearch, type SearchHit } from "../src/search.js";

const QUESTION = process.argv[2] ?? "프론트엔드 1반(주말) 과제 7 마감이 언제예요?";
const N = 5;

const show = (hits: SearchHit[]) =>
  hits.forEach((h, i) => console.log(`  ${i + 1}. ${h.score.toFixed(4)}  ${h.refs.join(", ").padEnd(10)} ${h.content.slice(0, 40).replaceAll("\n", " ")}`));

console.log(`질문: ${QUESTION}\n`);

// 1. 벡터 검색: 뜻이 가까운 청크 (점수 = 코사인 유사도)
const byVector = await vectorSearch(QUESTION, N);
console.log("1. 벡터 검색");
show(byVector);

// 2. 키워드 검색: 글자 조각이 많이 겹치는 청크 (점수 = word_similarity)
const byKeyword = await keywordSearch(QUESTION, N);
console.log("\n2. 키워드 검색 (pg_trgm)");
show(byKeyword);

// 3. 글자 조각 직접 보기: pg_trgm은 단어 앞뒤에 빈칸을 붙이고 3글자씩 잘라 비교해요.
//    '마감' → '  마', ' 마감', '마감 ' 세 조각
const [{ trigrams }] = await prisma.$queryRaw<{ trigrams: string[] }[]>`SELECT show_trgm('과제 7 마감') AS trigrams`;
console.log(`\n3. '과제 7 마감'의 글자 조각 ${trigrams.length}개: ${trigrams.join(" ")}`);
console.log("   (한글이 든 조각은 세 글자를 묶은 코드값으로 보여요. 같은 단어가 들어 있으면 같은 조각이 생겨요.)");

// 4. RRF: 점수는 버리고 순위만 써요. r위 → 1 / (60 + r)점, 두 목록에 다 있으면 점수를 더해요.
console.log("\n4. RRF로 합치기 (1 / (60 + 순위))");
const vRank = new Map(byVector.map((h, i) => [h.chunkId, i + 1]));
const kRank = new Map(byKeyword.map((h, i) => [h.chunkId, i + 1]));
for (const h of rrf([byVector, byKeyword])) {
  const v = vRank.get(h.chunkId);
  const k = kRank.get(h.chunkId);
  const parts = [v ? `벡터 ${v}위 1/${60 + v}` : null, k ? `키워드 ${k}위 1/${60 + k}` : null].filter(Boolean).join(" + ");
  console.log(`  ${h.score.toFixed(4)}  ${h.refs.join(", ").padEnd(10)} ← ${parts}`);
}

await prisma.$disconnect();
