// 운영 도우미의 도구 정의와 실행
//
// [04-02: AI Agent와 Tool Use]의 조회·알림 도구 4개에 문서 검색 도구(search_documents)를 더해요. (TODO 4)
//
// 도구 하나는 세 가지로 이루어져요.
//   1. 모델에게 보여 줄 이름과 설명 (description)
//   2. 입력 스키마: Zod로 한 번 쓰고, 모델에게는 JSON Schema로 바꿔 보내고, 모델이 보낸 입력은 같은 스키마로 검사해요.
//   3. 실행 함수: src/data.ts의 함수를 불러요.
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { findClasses, getSubmissionStatus, listAssignments, sendNotification, ToolError } from "./data.js";
import { rerankSearch, type SearchHit } from "./search.js"; // TODO 4에서 써요.

type ToolContext = { toolUseId: string };
type ToolDef<S extends z.ZodType> = {
  description: string;
  input: S;
  needsApproval?: boolean; // true면 매니저가 승인해야 실행해요. ([6])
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

  // TODO 4 (1): 문서 검색 도구 search_documents를 정의하세요. ([8] 실습 2 안내 참고)
  //   - description: 어떤 문서를 찾는지, 언제 부르는지(규정·FAQ·공지 질문), 언제 부르지 않는지(반·과제·제출 현황),
  //     검색어(query)를 어떻게 쓰는지(짧은 검색어, 반 이름·과제 번호는 그대로)를 적어요.
  //   - input: query(문자열, 꼭 넣어야 해요). (도전 과제: track을 선택 항목으로 더해 트랙 필터 넣기)
  //   - run: rerankSearch(query, 5)를 불러요.
  //   - toContent: 아래 toSearchResults를 써요.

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

// TODO 4 (2): 검색 결과를 search_result 블록 배열로 바꾸세요. ([7])
//   - 결과가 없으면 "검색 결과가 없어요. 다른 검색어로 찾아보세요." 같은 글자를 돌려줘요.
//   - 결과마다 { type: "search_result", source, title, content, citations: { enabled: true } } 블록 하나예요.
//     source: 출처. h.refs.join(", ") (예: "규정 제9조")
//     title: 문서 제목과 날짜. 예) `${h.title} (${h.publishedOn}, 대상 ${h.audience})` — 모델이 최신 문서를 고르려면 날짜가 필요해요.
//     content: 글 블록 배열. 청크를 줄마다 { type: "text", text } 하나로 나누면 모델이 필요한 줄만 인용해요.
//   - type 값은 "search_result" as const처럼 적어야 타입 검사를 통과해요.
function toSearchResults(hits: SearchHit[]): Anthropic.ToolResultBlockParam["content"] {
  throw new Error("TODO 4: toSearchResults를 작성하세요.");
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

// 개발 패널에서 켜는 "도구 실패" 스위치예요. 켜 두면 그 도구가 매번 일시적인 오류를 내요. ([6])
export const devFlags: { failingTool: string | null } = { failingTool: null };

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
