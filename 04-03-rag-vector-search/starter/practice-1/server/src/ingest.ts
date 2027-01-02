// 문서 넣기(ingest): documents 표의 문서를 청크로 나누고, 임베딩해서 document_chunks 표에 저장해요.
//
//   문서 → 청킹 → 임베딩 → 저장       (RAG에서 "미리 하는 일" [1])
//
// 임베딩은 한 번 만들어 저장해 두고 질문할 때마다 다시 쓰지 않아요. 문서가 바뀌었을 때만 다시 만들어요.
import { chunkParagraph } from "./chunking.js";
import { loadCorpus } from "./corpus.js";
import { prisma } from "./db.js";
import { embed, toSql } from "./embedding.js";

export async function ingestAll() {
  const sources = new Map(loadCorpus().map((d) => [d.slug, d]));
  const documents = await prisma.document.findMany({ orderBy: { id: "asc" } });
  let chunkCount = 0;
  for (const doc of documents) {
    const source = sources.get(doc.slug);
    if (!source) throw new Error(`corpus/에 없는 문서예요: ${doc.slug}`);
    const chunks = chunkParagraph(source); // 제공: 단락 단위로 나눈 청크

    // TODO 1: 청크를 임베딩해서 document_chunks 표에 저장하세요.
    //   1. embed()로 청크의 글(c.content)을 한 번에 임베딩해요. 결과는 청크와 같은 순서의 벡터 배열이에요.
    //   2. 이 문서의 예전 청크를 지우고(deleteMany) 새 청크를 넣는 일을 prisma.$transaction([...]) 하나로 묶어요.
    //      (다시 실행해도 청크가 두 번 들어가지 않고, 중간에 실패하면 예전 청크가 그대로 남아요.)
    //   3. Prisma에는 벡터 타입이 없어서 INSERT는 prisma.$executeRaw`...`로 직접 써요.
    //      열: document_id, chunk_index, refs, content, embedding
    //      벡터는 toSql(vector)로 '[0.1,0.2,...]' 글자를 만들어 넘기고, SQL에서 ::vector를 붙여 바꿔요.
    //      예) VALUES (${doc.id}, ${c.index}, ${c.refs}, ${c.content}, ${toSql(vector)}::vector)

    chunkCount += chunks.length;
  }
  return { documentCount: documents.length, chunkCount };
}
