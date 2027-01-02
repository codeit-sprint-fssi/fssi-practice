// Redis 연결
// docker-compose.yml의 Redis(localhost:6379)에 연결해요. 다른 Redis를 쓰려면 REDIS_URL 환경 변수로 바꿔요.
import { createClient } from "redis";

export const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

export const redis = createClient({
  url: REDIS_URL,
  // Redis가 끊겨 있을 때 명령을 쌓아 두고 기다리지 않고 바로 실패하게 해요.
  // (기본값이면 다시 연결될 때까지 요청이 끝나지 않아요. [03-01: Redis와 캐싱 전략] 참고)
  disableOfflineQueue: true,
});

// error 이벤트를 듣지 않으면 연결 오류 때 서버 프로세스가 종료돼요.
// 다시 연결을 시도할 때마다 오류가 나므로, 로그는 5초에 한 번만 찍어요.
let lastErrorLog = 0;
redis.on("error", (err: Error & { code?: string }) => {
  const now = Date.now();
  if (now - lastErrorLog < 5000) return;
  lastErrorLog = now;
  const reason = err.code ?? (err instanceof AggregateError ? err.errors[0]?.code : err.message);
  console.warn(`⚠️  Redis 연결 오류(${reason}). docker compose ps로 Redis가 켜져 있는지 확인하세요.`);
});
redis.on("ready", () => console.log(`Redis에 연결했어요: ${REDIS_URL}`));

/** Redis 연결을 시작해요. 연결될 때까지 기다리지 않아서, Redis가 꺼져 있어도 서버는 켜져요. */
export function connectRedis() {
  redis.connect().catch(() => {
    // 연결 실패는 위의 error 이벤트에서 알려 줘요. 연결은 뒤에서 계속 다시 시도해요.
  });
}
