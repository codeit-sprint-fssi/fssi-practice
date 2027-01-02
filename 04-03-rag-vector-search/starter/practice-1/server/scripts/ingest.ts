// 운영 문서를 단락 단위 청크로 나누어 임베딩하고 document_chunks 표에 저장해요.
// 실행: npm run ingest
import { prisma } from "../src/db.js";
import { ingestAll } from "../src/ingest.js";

const started = performance.now();
console.log("임베딩 모델을 불러오는 중이에요... (처음에는 몇 초 걸려요)");
const { documentCount, chunkCount } = await ingestAll();
const saved = await prisma.documentChunk.count();
console.log(`문서 ${documentCount}개 → 청크 ${chunkCount}개 (${((performance.now() - started) / 1000).toFixed(1)}초)`);
console.log(`document_chunks 표에 저장된 청크: ${saved}개`);
await prisma.$disconnect();
