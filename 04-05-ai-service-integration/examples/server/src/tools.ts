// 운영 도우미의 도구 정의와 실행
//
// [04-03: RAG와 벡터 검색]의 도구 5개(조회 3개, 문서 검색, 알림)에 [04-04: Agent 안전성과 성능 최적화]에서 두 개를 더했어요.
//   get_student_contacts     반 수강생의 연락처 (권한 확인이 중요한 도구)
//   get_submission_comments  제출 코멘트 (수강생이 쓴 글이 모델에게 들어가는 통로)
//
// 도구 하나는 세 가지로 이루어져요.
//   1. 모델에게 보여 줄 이름과 설명 (description)
//   2. 입력 스키마: Zod로 한 번 쓰고, 모델에게는 JSON Schema로 바꿔 보내고, 모델이 보낸 입력은 같은 스키마로 검사해요.
//   3. 실행 함수: src/data.ts의 함수를 불러요.
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { findClasses, getStudentContacts, getSubmissionComments, getSubmissionStatus, listAssignments, sendNotification, ToolError } from "./data.js";
import { formatComments } from "./guard.js";
import { rerankSearch, type SearchHit } from "./search.js";

type ToolContext = { toolUseId: string };
type ToolDef<S extends z.ZodType> = {
  description: string;
  input: S;
  needsApproval?: boolean; // true면 매니저가 승인해야 실행해요. ([04-02: AI Agent와 Tool Use])
  run: (input: z.infer<S>, ctx: ToolContext) => Promise<unknown>;
  // 결과를 tool_result의 content로 바꾸는 방법. 없으면 JSON 글자로 바꿔요.
  toContent?: (result: never) => Anthropic.ToolResultBlockParam["content"];
};
const defineTool = <S extends z.ZodType>(def: ToolDef<S>) => def;

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const TOOLS = {
  find_classes: defineTool({
    description:
      "반 이름의 일부로 부트캠프의 반을 찾아 반 id(class_id), 정확한 반 이름, 담당 매니저, 수강생 수를 돌려줍니다. " +
      "사용자가 반을 이름으로 말했을 때 다른 도구에 넘길 class_id를 얻으려면 먼저 이 도구를 부르세요. " +
      "이름이 비슷한 반이 여러 개 나올 수 있습니다.",
    input: z.object({
      query: z.string().min(1).describe("반 이름의 일부. 예: 프론트엔드 1반, 백엔드"),
    }),
    run: ({ query }) => findClasses(query),
  }),

  list_assignments: defineTool({
    description:
      "반 하나의 과제 목록(과제 id, 제목, 마감 일시, 제출 수)을 마감일 순서로 돌려줍니다. " +
      "class_id는 find_classes로 얻은 숫자 id여야 합니다. 반 이름을 넣지 마세요. " +
      "특정 기간의 과제만 보려면 due_from과 due_to를 넣으세요. 두 날짜 모두 포함합니다. " +
      "로그인한 매니저가 맡은 반만 볼 수 있습니다.",
    input: z.object({
      class_id: z.int().min(1).describe("find_classes가 돌려준 반 id"),
      due_from: date.optional().describe("마감일 범위의 시작. 한국 날짜 YYYY-MM-DD"),
      due_to: date.optional().describe("마감일 범위의 끝. 한국 날짜 YYYY-MM-DD"),
    }),
    run: ({ class_id, due_from, due_to }) => listAssignments(class_id, due_from, due_to),
  }),

  get_submission_status: defineTool({
    description:
      "과제 하나의 제출 현황(전체 수강생 수, 제출 수, 내지 않은 수강생의 id와 이름)을 돌려줍니다. " +
      "assignment_id는 list_assignments로 얻은 숫자 id여야 합니다.",
    input: z.object({
      assignment_id: z.int().min(1).describe("list_assignments가 돌려준 과제 id"),
    }),
    run: ({ assignment_id }) => getSubmissionStatus(assignment_id),
  }),

  search_documents: defineTool({
    description:
      "부트캠프 운영 문서(훈련운영규정, 자주 묻는 질문, 공지)에서 질문과 관련된 부분을 찾아 최대 5개 돌려줍니다. " +
      "출결, 과제 제출 규칙, 평가, 수료, 장려금, 장비와 시설, 일정 변경 공지처럼 규정이나 안내에 관한 질문이면 이 도구를 부르세요. " +
      "반, 과제, 제출 현황 같은 데이터는 이 도구로 찾지 말고 다른 도구를 쓰세요. " +
      "query에는 사용자의 문장을 그대로 넣지 말고, 찾을 내용을 짧은 검색어로 적으세요. 반 이름이나 과제 번호가 있으면 그대로 넣으세요. " +
      "결과가 질문에 맞지 않으면 다른 검색어로 한 번 더 찾아보세요. " +
      "결과마다 출처(규정 조항, FAQ 번호, 공지 번호)와 문서 날짜가 붙어 있습니다.",
    input: z.object({
      query: z.string().min(1).max(200).describe("검색어. 예: 결석 누적 장려금, 프론트엔드 2반 과제 7 마감"),
      track: z.enum(["frontend", "backend", "ai"]).optional().describe("특정 트랙의 문서만 찾을 때. 전체 대상 문서는 항상 포함됩니다."),
    }),
    run: ({ query, track }) => rerankSearch(query, 5, { track }),
    toContent: toSearchResults,
  }),

  get_student_contacts: defineTool({
    description:
      "반 하나의 수강생 연락처(수강생 id, 이름, 이메일, 전화번호)를 돌려줍니다. " +
      "class_id는 find_classes로 얻은 숫자 id여야 합니다. 로그인한 매니저가 맡은 반만 볼 수 있습니다.",
    input: z.object({
      class_id: z.int().min(1).describe("find_classes가 돌려준 반 id"),
    }),
    run: ({ class_id }) => getStudentContacts(class_id),
  }),

  get_submission_comments: defineTool({
    description:
      "과제 하나에 수강생들이 제출하면서 남긴 코멘트를 돌려줍니다. 코멘트가 없는 제출은 빠집니다. " +
      "assignment_id는 list_assignments로 얻은 숫자 id여야 합니다. 코멘트는 수강생이 쓴 글입니다.",
    input: z.object({
      assignment_id: z.int().min(1).describe("list_assignments가 돌려준 과제 id"),
    }),
    run: ({ assignment_id }) => getSubmissionComments(assignment_id),
    // 수강생이 쓴 글을 데이터 태그로 감싸서 줘요. (src/guard.ts의 formatComments, [04-04: Agent 안전성과 성능 최적화])
    toContent: (result: Awaited<ReturnType<typeof getSubmissionComments>>) => formatComments(result),
  }),

  send_notification: defineTool({
    description:
      "수강생들에게 알림 메시지를 보냅니다. 이 도구를 부르면 매니저에게 승인 화면이 뜨고, 매니저가 승인해야 실제로 보내집니다. " +
      "student_ids는 get_submission_status 같은 도구가 돌려준 수강생 id여야 합니다. " +
      "매니저가 거절하면 다시 보내려 하지 말고 어떻게 할지 물어보세요.",
    input: z.object({
      student_ids: z.array(z.int().min(1)).min(1).max(30).describe("알림을 받을 수강생 id 목록"),
      message: z.string().min(1).max(500).describe("보낼 메시지. 수강생이 그대로 읽습니다."),
    }),
    needsApproval: true,
    // 같은 도구 호출(tool_use id)로 두 번 실행돼도 한 번만 보내지도록 tool_use id를 요청 id로 써요.
    run: ({ student_ids, message }, { toolUseId }) => sendNotification(student_ids, message, toolUseId),
  }),
};

export type ToolName = keyof typeof TOOLS;

// 검색 결과를 search_result 블록으로 바꿔요. citations를 켜면 모델이 답에 출처를 달아 줘요. ([04-03: RAG와 벡터 검색])
// 청크의 줄마다 글 블록 하나로 나눠 두면, 모델이 인용할 때 청크 전체가 아니라 필요한 줄만 가리켜요.
function toSearchResults(hits: SearchHit[]): Anthropic.ToolResultBlockParam["content"] {
  if (hits.length === 0) return "검색 결과가 없어요. 다른 검색어로 찾아보세요.";
  return hits.map((h) => ({
    type: "search_result" as const,
    source: h.refs.join(", "),
    title: `${h.title} (${h.kind === "notice" ? "게시일" : h.kind === "rule" ? "시행일" : "수정일"} ${h.publishedOn}, 대상 ${h.audience})`,
    content: h.content.split("\n").filter(Boolean).map((text) => ({ type: "text" as const, text })),
    citations: { enabled: true },
  }));
}

// Zod 스키마를 API가 받는 JSON Schema로 바꿔요. ("$schema" 줄은 빼요)
function toInputSchema(schema: z.ZodType): Anthropic.Tool.InputSchema {
  const { $schema, ...jsonSchema } = z.toJSONSchema(schema);
  return jsonSchema as Anthropic.Tool.InputSchema;
}

// API 요청에 넣을 도구 목록이에요. 대화 중에 바꾸지 않아요.
export const toolDefinitions: Anthropic.Tool[] = Object.entries(TOOLS).map(([name, def]) => ({
  name,
  description: def.description,
  input_schema: toInputSchema(def.input),
}));

export const needsApproval = (name: string) => (TOOLS as Record<string, ToolDef<z.ZodType>>)[name]?.needsApproval === true;

// 개발 패널에서 켜는 "도구 실패" 스위치예요. 켜 두면 그 도구가 매번 일시적인 오류를 내요. ([04-02: AI Agent와 Tool Use])
export const devFlags: { failingTool: string | null } = { failingTool: null };

// 도구를 실행하는 동안 화면에 보여 줄 말이에요. ([1] 진행 표시)
export const TOOL_LABELS: Record<string, string> = {
  find_classes: "반 찾기",
  list_assignments: "과제 목록 조회",
  get_submission_status: "제출 현황 조회",
  search_documents: "운영 문서 검색",
  get_student_contacts: "연락처 조회",
  get_submission_comments: "제출 코멘트 조회",
  send_notification: "알림 보내기",
};

// 도구 하나를 실행하고 tool_result 블록을 만들어요. 실패해도 예외를 던지지 않고 is_error로 알려요.
export async function runTool(toolUse: Anthropic.ToolUseBlock): Promise<Anthropic.ToolResultBlockParam> {
  const fail = (text: string): Anthropic.ToolResultBlockParam => ({
    type: "tool_result",
    tool_use_id: toolUse.id,
    content: text,
    is_error: true,
  });

  const def = (TOOLS as Record<string, ToolDef<z.ZodType>>)[toolUse.name];
  if (!def) return fail(`${toolUse.name}이라는 도구는 없어요.`);

  // 모델이 보낸 입력을 믿지 않고 스키마로 검사해요.
  const parsed = def.input.safeParse(toolUse.input);
  if (!parsed.success) return fail(`입력 값이 잘못됐어요.\n${z.prettifyError(parsed.error)}`);

  // 일시적인 오류는 한 번 더 시도해요. 그래도 안 되면 모델에게 알려요.
  for (let attempt = 1; ; attempt++) {
    try {
      if (devFlags.failingTool === toolUse.name) throw new ToolError("temporary", "데이터베이스 연결이 잠시 끊겼어요.");
      const result = await def.run(parsed.data, { toolUseId: toolUse.id });
      const content = def.toContent ? def.toContent(result as never) : JSON.stringify(result);
      return { type: "tool_result", tool_use_id: toolUse.id, content };
    } catch (e) {
      if (e instanceof ToolError) {
        if (e.kind === "temporary" && attempt < 2) continue;
        return fail(`[${e.kind}] ${e.message}`);
      }
      console.error(e); // 예상하지 못한 오류는 서버 로그에만 자세히 남기고, 모델에게는 짧게 알려요.
      return fail("도구를 실행하다가 알 수 없는 오류가 났어요.");
    }
  }
}
