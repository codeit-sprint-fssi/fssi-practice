// 실습 1 시드: 운영 문서를 documents 표에 넣어요.
// 실행: npm run db:setup (마이그레이션 + 시드) 또는 npx prisma db seed (시드만)
//
// 단원 폴더 corpus/의 훈련운영규정 1개, FAQ 1개, 공지 40개 = 문서 42개예요.
// 청크와 임베딩은 만들지 않아요. npm run ingest가 만들어요. (TODO 1)
import { createHash } from "node:crypto";
import pg from "pg";
import { DATABASE_URL } from "../prisma.config.js";
import { loadCorpus } from "../src/corpus.js";

const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();
try {
  await client.query("BEGIN");
  await client.query("TRUNCATE document_chunks, documents RESTART IDENTITY CASCADE");
  const docs = loadCorpus();
  for (const d of docs) {
    await client.query(
      "INSERT INTO documents (slug, title, kind, audience, track, published_on, content, content_hash) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
      [d.slug, d.title, d.kind, d.audience, d.track, d.publishedOn, d.content, createHash("sha256").update(d.content).digest("hex")],
    );
  }
  await client.query("COMMIT");
  console.log(`시드 완료: 운영 문서 ${docs.length}개`);
} catch (e) {
  await client.query("ROLLBACK");
  throw e;
} finally {
  await client.end();
}
