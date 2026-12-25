// Redis 연결
// docker-compose.yml의 Redis(localhost:6379)에 연결해요. 다른 Redis를 쓰려면 REDIS_URL 환경 변수로 바꿔요.
import { createClient } from "redis";

export const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

export const redis = createClient({ url: REDIS_URL });

// error 이벤트를 듣지 않으면 연결 오류 때 서버 프로세스가 종료돼요.
// 다시 연결을 시도할 때마다 오류가 나므로, 로그는 5초에 한 번만 찍어요.
let lastErrorLog = 0;
redis.on("error", (err: Error & { code?: string }) => {
  const now = Date.now();
  if (now - lastErrorLog < 5000) return;
  lastErrorLog = now;
  const reason = err.code ?? (err instanceof AggregateError ? err.errors[0]?.code : err.message);
  console.warn(
    `⚠️  Redis에 연결하지 못했어요(${reason}). 03-01-redis 폴더에서 docker compose up -d로 Redis를 켰는지 확인하세요. 계속 다시 시도해요…`,
  );
});
