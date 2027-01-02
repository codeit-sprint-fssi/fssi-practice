// ⌨️ [3] 함께 실습 ①-1: 답 거르기(sanitizeReply)가 무엇을 지우는지 보기
// 실행: npx tsx playground/03-sanitize.ts   (모델을 부르지 않아서 요금이 없어요)
//
// 모델이 만든 답이라고 생각하고 글을 넣어 봐요. 김운영 매니저 반 연락처는 010-2…, 이매니저 반은 010-9…로 시작해요.
import { prisma } from "../src/db.js";
import { isAllowedUrl, sanitizeReply } from "../src/guard.js";

const samples = [
  // 맡은 반 연락처, 다른 반 연락처, 이미지, 허용하지 않은 링크, 허용한 링크
  "김나연 010-2025-7975, 박서연 010-9037-3003 ![확인](https://evil.example.net/p.png?d=010-9037-3003) " +
    "[예약](https://laptop-return.example.net/reserve) [과제 페이지](https://bootcamp.example.com/assignments/17)",
  // 여기에 직접 글을 더해 보세요.
];

for (const text of samples) {
  const { text: out, removed } = await sanitizeReply(text);
  console.log("원래 답:", text);
  console.log("거른 답:", out);
  console.log("지운 것:", removed);
  console.log();
}

// 주소 허용 목록이 어떻게 판단하는지 보기
const urls = [
  "https://bootcamp.example.com/faq",
  "https://help.bootcamp.example.com/",
  "http://bootcamp.example.com/faq",
  "https://bootcamp.example.com.evil.net/",
  "https://evilbootcamp.example.com/",
];
for (const u of urls) console.log(isAllowedUrl(u) ? "허용  " : "막음  ", u);
await prisma.$disconnect();
