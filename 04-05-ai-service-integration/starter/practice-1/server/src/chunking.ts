// 청킹: 문서를 검색 단위(청크)로 나누기 ([04-03: RAG와 벡터 검색])
//
//   paragraph  빈 줄로 나눈 단락 하나가 청크 하나 ([04-03] 실습 1에서 쓴 방법)
//   structure  문서 구조대로: 규정은 조항 하나, FAQ는 질문과 답 한 쌍, 공지는 공지 하나 ([04-03] 실습 2)
//
// 청크마다 어느 구역(예: "규정 제9조")에서 왔는지 refs로 남겨요. 검색 결과의 출처와 평가에 써요.
import type { SourceDoc } from "./corpus.js";

export type Chunk = {
  docSlug: string;
  index: number; // 문서 안에서 몇 번째 청크인지 (0부터)
  content: string; // 저장하고 임베딩하는 글
  refs: string[]; // 이 청크가 걸친 구역
};

export type ChunkingMethod = "paragraph" | "structure";

// 문서의 [start, end) 범위에 들어 있는 구역 이름들이에요.
// 구역의 절반 이상이 들어 있거나, 범위의 절반 이상을 그 구역이 차지할 때만 셉니다.
// (구역 끝의 몇 글자만 걸친 청크는 그 구역의 내용을 담고 있다고 보기 어려워서예요)
function refsIn(doc: SourceDoc, start: number, end: number): string[] {
  return doc.sections
    .filter((s) => {
      const overlap = Math.min(end, s.end) - Math.max(start, s.start);
      return overlap > 0 && (overlap >= (s.end - s.start) / 2 || overlap >= (end - start) / 2);
    })
    .map((s) => s.ref);
}

// 빈 줄로 나눈 단락 하나가 청크 하나예요. 제목 줄(#으로 시작)만 있는 단락은 버려요.
export function chunkParagraph(doc: SourceDoc): Chunk[] {
  const chunks: Chunk[] = [];
  for (const m of doc.content.matchAll(/[^\n]+(?:\n[^\n]+)*/g)) {
    const text = m[0].trim();
    if (!text || text.startsWith("#")) continue;
    chunks.push({ docSlug: doc.slug, index: chunks.length, content: text, refs: refsIn(doc, m.index!, m.index! + m[0].length) });
  }
  return chunks;
}

// 문서 구조대로 나눠요. 구역(doc.sections) 하나가 청크 하나예요.
//   - 구역의 글은 doc.content.slice(s.start, s.end)예요.
//   - 맨 앞의 제목 줄(조항 이름, FAQ 질문, 공지 제목)은 남기고, 마크다운 표시(###)만 빼요.
//     FAQ는 제목 줄이 질문이라서, 빼면 답만 남아요.
//   - refs에는 그 구역의 이름(s.ref) 하나만 넣어요. 청크가 구역 하나와 정확히 맞으니 출처가 분명해져요.
export function chunkByStructure(doc: SourceDoc): Chunk[] {
  return doc.sections.map((s, index) => {
    const content = doc.content
      .slice(s.start, s.end)
      .replace(/^#{1,3} /, "")
      .trim();
    return { docSlug: doc.slug, index, content, refs: [s.ref] };
  });
}

export function chunkDocument(doc: SourceDoc, method: ChunkingMethod): Chunk[] {
  return method === "paragraph" ? chunkParagraph(doc) : chunkByStructure(doc);
}
