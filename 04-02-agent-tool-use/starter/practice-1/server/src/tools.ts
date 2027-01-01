// 운영 도우미의 도구 정의와 실행 (실습 1)
//
// 도구 하나는 세 가지로 이루어져요.
//   1. 모델에게 보여 줄 이름과 설명 (description)
//   2. 입력 스키마: Zod로 한 번 쓰고, 모델에게는 JSON Schema로 바꿔 보내고, 모델이 보낸 입력은 같은 스키마로 검사해요.
//   3. 실행 함수: src/data.ts의 함수를 불러요.
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { findClasses, getSubmissionStatus, listAssignments, ToolError } from "./data.js"; // TODO 1, 2에서 써요.

type ToolContext = { toolUseId: string };
type ToolDef<S extends z.ZodType> = {
  description: string;
  input: S;
  run: (input: z.infer<S>, ctx: ToolContext) => Promise<unknown>;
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

  // TODO 1: list_assignments 도구를 정의하세요. ([4] 실습 1 안내 참고)
  //   반 하나의 과제 목록을 돌려줘요. 실행은 listAssignments(class_id, due_from, due_to)를 부르면 돼요.
  //   - class_id: 정수, 꼭 넣어야 해요. find_classes로 얻은 id라는 것을 설명에 쓰세요.
  //   - due_from, due_to: "YYYY-MM-DD" 문자열, 넣지 않아도 돼요. (위의 date를 쓰고 .optional()을 붙여요)

  // TODO 2: get_submission_status 도구를 정의하세요.
  //   과제 하나의 제출 현황을 돌려줘요. 실행은 getSubmissionStatus(assignment_id)를 부르면 돼요.
  //   - assignment_id: 정수, 꼭 넣어야 해요. list_assignments로 얻은 id라는 것을 설명에 쓰세요.
};

export type ToolName = keyof typeof TOOLS;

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

// 개발 패널에서 켜는 "도구 실패" 스위치예요. 켜 두면 그 도구가 매번 일시적인 오류를 내요. ([6])
export const devFlags: { failingTool: string | null } = { failingTool: null };

// 도구 하나를 실행하고 tool_result 블록을 만들어요. 실패해도 예외를 던지지 않고 is_error로 알려요.
// 도구 하나를 실행하고 tool_result 블록을 만들어요.
//
// TODO 3: 지금은 입력을 검사하지 않고, 오류가 나면 예외가 그대로 던져져서 서버가 500으로 멈춰요.
//   예외를 던지지 말고 is_error: true인 tool_result를 돌려주세요. 모델이 읽고 다음 행동을 정할 수 있게 이유를 담아요.
//   - 없는 도구 이름이면 is_error
//   - def.input.safeParse(toolUse.input)가 실패하면 is_error (z.prettifyError(parsed.error)로 이유를 담아요)
//   - def.run이 ToolError를 던지면 is_error (e.kind와 e.message를 담아요)
//   - 그 밖의 오류는 console.error로 서버 로그에 남기고, 모델에게는 짧게 알려요.
export async function runTool(toolUse: Anthropic.ToolUseBlock): Promise<Anthropic.ToolResultBlockParam> {
  const def = (TOOLS as Record<string, ToolDef<z.ZodType>>)[toolUse.name];
  if (devFlags.failingTool === toolUse.name) throw new ToolError("temporary", "데이터베이스 연결이 잠시 끊겼어요.");
  const result = await def.run(toolUse.input, { toolUseId: toolUse.id });
  return { type: "tool_result", tool_use_id: toolUse.id, content: JSON.stringify(result) };
}
