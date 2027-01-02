// 운영 문서를 청크로 나누어 임베딩하고 document_chunks 표에 저장해요.
// 실행: npm run ingest                      (문서 구조대로 나누기)
//       npm run ingest -- --chunking=paragraph   (fixed | paragraph | structure)
import type { ChunkingMethod } from "../src/chunking.js";
import { prisma } from "../src/db.js";
import { ingestAll } from "../src/ingest.js";

const arg = process.argv.find((a) => a.startsWith("--chunking="));
const method = (arg?.split("=")[1] ?? "structure") as ChunkingMethod;
if (!["fixed", "paragraph", "structure"].includes(method)) throw new Error(`청킹 방법은 fixed, paragraph, structure 중 하나예요: ${method}`);

const started = performance.now();
console.log(`청킹 방법: ${method}. 임베딩 모델을 불러오는 중이에요... (처음에는 몇 초 걸려요)`);
const { documentCount, chunkCount } = await ingestAll(method);
console.log(`문서 ${documentCount}개 → 청크 ${chunkCount}개를 임베딩해서 저장했어요. (${((performance.now() - started) / 1000).toFixed(1)}초)`);
await prisma.$disconnect();
