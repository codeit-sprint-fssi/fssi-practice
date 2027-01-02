// 문서 넣기(ingest): documents 표의 문서를 청크로 나누고, 임베딩해서 document_chunks 표에 저장해요.
//
//   문서 → 청킹 → 임베딩 → 저장       (RAG에서 "미리 하는 일" [04-03: RAG와 벡터 검색])
//
// 임베딩은 한 번 만들어 저장해 두고 질문할 때마다 다시 쓰지 않아요. 문서가 바뀌었을 때만 다시 만들어요.
import { chunkDocument, type ChunkingMethod } from "./chunking.js";
import { loadCorpus } from "./corpus.js";
import { prisma } from "./db.js";
import { embed, toSql } from "./embedding.js";

export async function ingestAll(method: ChunkingMethod = "structure") {
  const sources = new Map(loadCorpus().map((d) => [d.slug, d]));
  const documents = await prisma.document.findMany({ orderBy: { id: "asc" } });
  let chunkCount = 0;
  for (const doc of documents) {
    const source = sources.get(doc.slug);
    if (!source) throw new Error(`corpus/에 없는 문서예요: ${doc.slug}`);
    const chunks = chunkDocument(source, method);
    const vectors = await embed(chunks.map((c) => c.content));

    // 문서 하나의 청크를 한 번에 바꿔요. 중간에 실패하면 예전 청크가 그대로 남아요.
    await prisma.$transaction([
      prisma.documentChunk.deleteMany({ where: { documentId: doc.id } }),
      ...chunks.map(
        (c, i) => prisma.$executeRaw`
          INSERT INTO document_chunks (document_id, chunk_index, refs, content, embedding)
          VALUES (${doc.id}, ${c.index}, ${c.refs}, ${c.content}, ${toSql(vectors[i])}::vector)`,
      ),
    ]);
    chunkCount += chunks.length;
  }
  return { documentCount: documents.length, chunkCount };
}
