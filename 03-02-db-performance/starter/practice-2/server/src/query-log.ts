// 요청 하나에서 보낸 쿼리 수와 데이터베이스 시간을 세는 도구
//
// AsyncLocalStorage는 요청마다 따로 쓰는 저장 공간이에요.
// 요청이 동시에 여러 개 들어와도 쿼리가 어느 요청의 것인지 섞이지 않아요.
import { AsyncLocalStorage } from "node:async_hooks";
import type { RequestHandler } from "express";

export type LoggedQuery = { sql: string; params: string; durationMs: number };
type Stats = { queries: number; dbMs: number; log: LoggedQuery[] };
const storage = new AsyncLocalStorage<Stats>();

/** 쿼리 하나를 기록하고, 이 요청에서 몇 번째 쿼리인지 돌려줘요. */
export function recordQuery(sql: string, params: string, durationMs: number): number {
  const stats = storage.getStore();
  if (!stats) return 0; // 요청 밖에서 보낸 쿼리
  stats.queries++;
  stats.dbMs += durationMs;
  stats.log.push({ sql, params, durationMs });
  return stats.queries;
}

/** fn을 실행하는 동안 보낸 쿼리 수와 시간을 세어 돌려줘요. (스크립트와 자동 확인에서 써요) */
export async function measure<T>(fn: () => Promise<T>) {
  const stats: Stats = { queries: 0, dbMs: 0, log: [] };
  const started = performance.now();
  // Prisma 쿼리는 await할 때 실행돼요. 그래서 await까지 저장 공간 안에서 해야 쿼리가 기록돼요.
  const result = await storage.run(stats, async () => await fn());
  return { result, queries: stats.log, dbMs: stats.dbMs, totalMs: performance.now() - started };
}

/**
 * Express 미들웨어: 요청이 끝나면 아래처럼 한 줄로 정리해요.
 *   GET /api/classes/frontend-1/dashboard 200 · 쿼리 83번 · DB 1012ms · 전체 1063ms
 * 응답 헤더에도 X-Query-Count, X-DB-Time, X-Total-Time으로 같은 값을 실어 보내요.
 */
export const queryLog: RequestHandler = (req, res, next) => {
  const stats: Stats = { queries: 0, dbMs: 0, log: [] };
  const started = performance.now();
  const writeHead = res.writeHead;
  // 응답 헤더를 보내기 직전에 지금까지 센 값을 헤더로 붙여요.
  res.writeHead = function (this: typeof res, ...args: any[]) {
    if (!res.headersSent) {
      res.setHeader("X-Query-Count", String(stats.queries));
      res.setHeader("X-DB-Time", stats.dbMs.toFixed(1));
      res.setHeader("X-Total-Time", (performance.now() - started).toFixed(1));
    }
    return (writeHead as (...a: any[]) => any).apply(this, args);
  } as typeof res.writeHead;
  res.on("finish", () => {
    if (!req.path.startsWith("/api/")) return;
    const total = Math.round(performance.now() - started);
    console.log(
      `${req.method} ${req.originalUrl} ${res.statusCode} · 쿼리 ${stats.queries}번 · DB ${Math.round(stats.dbMs)}ms · 전체 ${total}ms\n`,
    );
  });
  storage.run(stats, next);
};
