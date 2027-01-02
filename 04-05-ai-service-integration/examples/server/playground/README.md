# playground

수업 중에 직접 실행하고 고쳐 보는 파일이에요. `examples/server` 폴더에서 실행해요.

| 파일 | 실행 | 하는 일 | 한 번 요금 | 교재 |
|---|---|---|---|---|
| `01-stream-events.ts` | `npx tsx playground/01-stream-events.ts` | 같은 질문을 `messages.create`(한 번에 받기)와 `messages.stream`(흘려 받기)으로 보내고, 스트림 이벤트마다 도착한 시각 찍기 | 약 $0.02 | [1] 함께 실습 ① |
| `01-stream-events.ts --tool` | `npx tsx playground/01-stream-events.ts --tool` | 도구를 하나 주고, 도구 호출 블록과 입력 조각(`input_json_delta`)이 어떻게 오는지 보기 | 약 $0.003 | [1] 함께 실습 ① |
| `03-mcp-server.ts` | 직접 실행하지 않고 MCP Inspector로 열어요. (아래) | 운영 도우미의 조회 도구 6개를 MCP 서버로 내놓기 | 없음 (모델을 부르지 않아요) | [3] 함께 실습 ② |
| `mcp-config.json` | `claude -p "…" --mcp-config playground/mcp-config.json --strict-mcp-config` | Claude Code에 MCP 서버를 이 한 번만 연결하는 설정 | Claude Code 사용량 | [3] 강사 시연 |

## MCP Inspector

```bash
# 화면으로 보기: 주소가 출력되면 브라우저로 열고, 연결 스위치를 켜세요.
npx @modelcontextprotocol/inspector@2.22.0 npx tsx playground/03-mcp-server.ts

# 터미널에서 보기
npx @modelcontextprotocol/inspector@2.22.0 --cli npx tsx playground/03-mcp-server.ts --method tools/list
npx @modelcontextprotocol/inspector@2.22.0 --cli npx tsx playground/03-mcp-server.ts --method tools/call --tool-name find_classes --tool-arg query=프론트엔드
```

처음 상태로 되돌리려면 `git checkout -- playground`를 실행하세요.
