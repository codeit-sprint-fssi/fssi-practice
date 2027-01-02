// [3] ⌨️ 함께 실습 ②: 운영 도우미의 조회 도구를 MCP 서버로 내놓기
//
// 운영 도우미 안에서만 쓰던 도구를 MCP(Model Context Protocol) 서버로 감싸면,
// MCP를 지원하는 다른 AI 앱(Claude Code, Claude 데스크톱 앱 등)도 같은 도구를 쓸 수 있어요.
//
//   AI 앱(MCP 클라이언트) ──JSON-RPC──▶ 이 MCP 서버 ──▶ runTool() ──▶ PostgreSQL
//
// 연결 방식은 stdio예요. AI 앱이 이 파일을 자식 프로세스로 실행하고, 표준 입력과 표준 출력으로 메시지를 주고받아요.
// 그래서 표준 출력(console.log)에 다른 글을 쓰면 메시지가 깨져요. 기록은 표준 오류(console.error)에 남겨요.
//
// 내놓는 도구: 승인이 필요 없는 조회 도구만 (send_notification은 빼요)
//   MCP 서버에는 운영 도우미의 승인 화면이 없어요. 알림처럼 되돌릴 수 없는 도구는 승인 흐름이 있는 곳에서만 실행해요.
// 로그인한 매니저는 운영 도우미와 같이 김운영으로 고정돼 있어요. (src/data.ts의 CURRENT_MANAGER)
//
// 직접 실행하지 않고, MCP Inspector로 확인하세요.
//   npx @modelcontextprotocol/inspector@2.22.0 npx tsx playground/03-mcp-server.ts                          (화면)
//   npx @modelcontextprotocol/inspector@2.22.0 --cli npx tsx playground/03-mcp-server.ts --method tools/list (터미널)
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { CURRENT_MANAGER } from "../src/data.js";
import { needsApproval, runTool, TOOLS } from "../src/tools.js";

const server = new McpServer({ name: "bootcamp-ops", version: "1.0.0" });

for (const [name, def] of Object.entries(TOOLS) as [string, { description: string; input: z.ZodObject }][]) {
  if (needsApproval(name)) continue; // 승인이 필요한 도구는 내놓지 않아요.
  server.registerTool(
    name,
    { description: def.description, inputSchema: def.input }, // 운영 도우미와 같은 설명과 Zod 스키마를 그대로 써요.
    async (input) => {
      // 운영 도우미의 runTool을 그대로 불러요. 입력 검사, 권한 확인, 재시도가 모두 같아요.
      const result = await runTool({ type: "tool_use", id: `mcp_${Date.now()}`, name, input, caller: { type: "direct" } } as Anthropic.ToolUseBlock);
      console.error(`[MCP] ${name} ${JSON.stringify(input)} → ${result.is_error ? "실패" : "성공"}`);
      return { content: [{ type: "text" as const, text: toText(result.content) }], isError: result.is_error === true };
    },
  );
}

// tool_result의 content를 MCP의 글(text)로 바꿔요. 문서 검색 결과(search_result 블록)는 출처와 제목을 붙여 글로 만들어요.
function toText(content: Anthropic.ToolResultBlockParam["content"]): string {
  if (typeof content === "string") return content;
  return (content ?? [])
    .map((b) => (b.type === "search_result" ? `[${b.source}] ${b.title}\n${b.content.map((c) => c.text).join("\n")}` : b.type === "text" ? b.text : ""))
    .join("\n\n");
}

await server.connect(new StdioServerTransport());
console.error(`운영 도우미 MCP 서버가 켜졌어요. (매니저 ${CURRENT_MANAGER.name}, stdio)`);
