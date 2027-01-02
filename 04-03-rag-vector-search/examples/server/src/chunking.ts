// 청킹: 문서를 검색 단위(청크)로 나누기 ([5])
//
// 세 가지 방법을 비교해요.
//   fixed      글자 수로 자르기 (겹침 overlap을 줄 수 있어요)
//   paragraph  빈 줄로 나눈 단락 하나가 청크 하나 (제목 줄은 버려요)
//   structure  문서 구조대로: 규정은 조항 하나, FAQ는 질문과 답 한 쌍, 공지는 공지 하나
//              구역의 제목 줄(조항 이름, FAQ 질문, 공지 제목)은 청크 안에 남겨요.
//              withTitle이면 그 앞에 문서 제목과 상위 제목 경로도 붙여요. 이 문서에서는 적중률 차이가 크지 않아서
//              기본값은 붙이지 않기예요. (npm run compare:chunking으로 비교)
//
// 청크마다 어느 구역(예: "규정 제9조")에서 왔는지 refs로 남겨요. 여러 구역에 걸치면 여러 개예요.
import type { SourceDoc } from "./corpus.js";

export type Chunk = {
  docSlug: string;
  index: number; // 문서 안에서 몇 번째 청크인지 (0부터)
  content: string; // 저장하고 임베딩하는 글
  refs: string[]; // 이 청크가 걸친 구역
};

export type ChunkingMethod = "fixed" | "paragraph" | "structure";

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

// 글자 수로 자르기. overlap만큼 앞 청크의 끝을 다음 청크 앞에 다시 넣어요.
export function chunkFixed(doc: SourceDoc, size = 300, overlap = 0): Chunk[] {
  const chunks: Chunk[] = [];
  for (let start = 0; start < doc.content.length; start += size - overlap) {
    const end = Math.min(start + size, doc.content.length);
    const content = doc.content.slice(start, end).trim();
    if (content) chunks.push({ docSlug: doc.slug, index: chunks.length, content, refs: refsIn(doc, start, end) });
    if (end === doc.content.length) break;
  }
  return chunks;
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

// 문서 구조대로 나눠요. 구역(조항, 질문과 답, 공지) 하나가 청크 하나예요.
// withTitle이면 "부트캠프 훈련운영규정 > 제2장 출결 > 제9조(결석 누적에 따른 조치)" 같은 경로 줄을 앞에 붙여요.
export function chunkByStructure(doc: SourceDoc, withTitle = false): Chunk[] {
  return doc.sections.map((s, index) => {
    const body = doc.content
      .slice(s.start, s.end)
      .replace(/^#{1,3} /, "") // 제목 줄은 남기고 마크다운 표시(###)만 빼요. FAQ는 제목 줄이 질문이에요.
      .trim();
    const title = doc.kind === "notice" ? `공지 게시판 > ${doc.title}` : `${doc.title} > ${s.path.join(" > ")}`;
    return { docSlug: doc.slug, index, content: withTitle ? `${title}\n${body}` : body, refs: [s.ref] };
  });
}

export function chunkDocument(doc: SourceDoc, method: ChunkingMethod): Chunk[] {
  if (method === "fixed") return chunkFixed(doc);
  if (method === "paragraph") return chunkParagraph(doc);
  return chunkByStructure(doc);
}
