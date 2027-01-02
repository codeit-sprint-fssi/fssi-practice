// 운영 문서 읽기
//
// 단원 폴더의 corpus/(예제와 실습 서버가 같이 써요)에 있는 마크다운 세 개를 문서(SourceDoc) 목록으로 바꿔요.
//   rules.md    훈련운영규정 → 문서 1개, 조항(제N조)마다 구역
//   faq.md      자주 묻는 질문 → 문서 1개, 질문(QN)마다 구역
//   notices.md  공지 게시판 → 공지 하나가 문서 1개
//
// 구역(section)에는 "규정 제9조", "FAQ Q7", "공지 N21" 같은 이름(ref)을 붙여요.
// 청크를 어떻게 나누든 그 청크가 어느 구역에서 왔는지 알 수 있어서, 평가와 출처 표시에 써요.
import { readFileSync } from "node:fs";

export type Track = "frontend" | "backend" | "ai";

export type Section = {
  ref: string; // 예: "규정 제9조"
  path: string[]; // 제목 경로. 예: ["제2장 출결", "제9조(결석 누적에 따른 조치)"]
  start: number; // 문서 content 안에서 이 구역이 시작하는 위치 (글자 수)
  end: number;
};

export type SourceDoc = {
  slug: string; // rules, faq, N21
  title: string; // 문서 제목. 예: "부트캠프 훈련운영규정"
  kind: "rule" | "faq" | "notice";
  audience: string; // 대상. 예: "전체", "프론트엔드 2반"
  track: Track | null; // 특정 트랙에만 해당하면 그 트랙
  publishedOn: string; // YYYY-MM-DD (규정은 시행일, FAQ는 수정일, 공지는 게시일)
  content: string; // 문서 원문 (마크다운)
  sections: Section[];
};

const CORPUS_DIR = new URL("../../../../corpus/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, CORPUS_DIR), "utf8");

// "- 시행일: 2027-01-01" 같은 줄에서 값을 꺼내요.
function meta(text: string, key: string): string {
  const m = text.match(new RegExp(`^- ${key}: (.+)$`, "m"));
  if (!m) throw new Error(`"${key}" 줄을 찾지 못했어요.`);
  return m[1].trim();
}

// 대상 글자에서 트랙을 정해요. "전체"는 트랙이 없어요.
function trackOf(audience: string): Track | null {
  if (audience.startsWith("프론트엔드")) return "frontend";
  if (audience.startsWith("백엔드")) return "backend";
  if (audience.startsWith("AI")) return "ai";
  return null;
}

// 마크다운 제목(#, ##, ###)의 위치와 단계를 모두 찾아요.
function headings(content: string) {
  return [...content.matchAll(/^(#{1,3}) (.+)$/gm)].map((m) => ({ level: m[1].length, text: m[2].trim(), index: m.index! }));
}

// 규정과 FAQ: 가장 깊은 제목(###)마다 구역 하나. 구역은 다음 제목(단계 상관없이) 앞까지예요.
function sectionsByHeading(content: string, refOf: (heading: string) => string | null): Section[] {
  const hs = headings(content);
  const sections: Section[] = [];
  let chapter = "";
  for (const [i, h] of hs.entries()) {
    if (h.level === 2) chapter = h.text;
    const ref = refOf(h.text);
    if (!ref) continue;
    const end = hs[i + 1]?.index ?? content.length;
    sections.push({ ref, path: h.level === 3 ? [chapter, h.text] : [h.text], start: h.index, end });
  }
  return sections;
}

function loadRules(): SourceDoc {
  const content = read("rules.md");
  return {
    slug: "rules",
    title: "부트캠프 훈련운영규정",
    kind: "rule",
    audience: "전체",
    track: null,
    publishedOn: meta(content, "시행일"),
    content,
    sections: sectionsByHeading(content, (h) => {
      const article = h.match(/^제(\d+)조/);
      if (article) return `규정 제${article[1]}조`;
      return h === "부칙" ? "규정 부칙" : null;
    }),
  };
}

function loadFaq(): SourceDoc {
  const content = read("faq.md");
  return {
    slug: "faq",
    title: "자주 묻는 질문 (FAQ)",
    kind: "faq",
    audience: "전체",
    track: null,
    publishedOn: meta(content, "수정일"),
    content,
    sections: sectionsByHeading(content, (h) => {
      const q = h.match(/^Q(\d+)\./);
      return q ? `FAQ Q${q[1]}` : null;
    }),
  };
}

function loadNotices(): SourceDoc[] {
  const board = read("notices.md");
  const hs = headings(board).filter((h) => h.level === 2);
  return hs.map((h, i) => {
    const content = board.slice(h.index, hs[i + 1]?.index ?? board.length).trim() + "\n";
    const m = h.text.match(/^\[(N\d+)\] (.+)$/);
    if (!m) throw new Error(`공지 제목 형식이 달라요: ${h.text}`);
    const audience = meta(content, "대상");
    return {
      slug: m[1],
      title: m[2],
      kind: "notice" as const,
      audience,
      track: trackOf(audience),
      publishedOn: meta(content, "게시일"),
      content,
      sections: [{ ref: `공지 ${m[1]}`, path: [m[2]], start: 0, end: content.length }],
    };
  });
}

export function loadCorpus(): SourceDoc[] {
  return [loadRules(), loadFaq(), ...loadNotices()];
}

// 평가용 질문 세트 (corpus/eval-questions.json)
export type EvalQuestion = { id: number; type: string; question: string; expected: string[] };
export function loadEvalSet(): { questions: EvalQuestion[]; unanswerable: string[] } {
  return JSON.parse(read("eval-questions.json"));
}
