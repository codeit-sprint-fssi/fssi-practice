// Claude API 클라이언트
//
// API 키는 코드에 쓰지 않고 .env 파일에 둬요. (.env.example을 복사해서 만들어요.)
//   ANTHROPIC_API_KEY=sk-ant-...
//   CLAUDE_MODEL=claude-opus-5-6     # 다른 모델을 쓰려면 이 줄만 바꿔요.
// .env는 .gitignore에 들어 있어서 커밋되지 않아요. 이 파일은 서버에서만 실행돼요.
import Anthropic from "@anthropic-ai/sdk";

try {
  process.loadEnvFile(".env"); // .env를 읽어 process.env에 넣어요. (Node.js 20.12 이상)
} catch {
  // .env가 없으면 이미 설정된 환경 변수를 그대로 써요.
}

export const MODEL = process.env.CLAUDE_MODEL ?? "claude-opus-5-6";

// 키를 따로 넘기지 않으면 SDK가 ANTHROPIC_API_KEY 환경 변수를 읽어요.
// 실패한 요청은 SDK가 알아서 두 번까지 다시 보내요. (429, 5xx, 연결 끊김)
export const client = new Anthropic();

// 개발 패널에서 바꾸는 설정이에요. ([5])
//   promptCache: 요청에 cache_control을 붙여 도구 정의와 시스템 프롬프트, 대화 이력을 캐시에 저장하고 다시 써요.
export const llmSettings = { promptCache: true };
