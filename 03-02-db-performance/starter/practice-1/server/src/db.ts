// PostgreSQL 연결 (Prisma)과 쿼리 로그
//
// 서버를 켜면 Prisma가 보내는 SQL이 하나씩 터미널에 찍혀요.
//   쿼리 3 · 18.4ms · SELECT ... · 값 [12,"0"]
// 요청이 끝나면 그 요청에서 보낸 쿼리 수와 데이터베이스 시간을 한 줄로 정리해요. (query-log.ts)
//
// 실행 옵션 (npm run dev -- --옵션 형태로 붙여요)
//   --db-latency=2   쿼리마다 2ms를 기다렸다 보내요. 데이터베이스가 다른 컴퓨터에 있는 상황을 흉내 내요.
//   --quiet          SQL을 한 줄씩 찍지 않고, 요청마다 정리한 한 줄만 남겨요.
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { DATABASE_URL } from "../prisma.config.js";
import { PrismaClient } from "./generated/prisma/client.js";
import { recordQuery } from "./query-log.js";

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}`))?.split("=")[1];
export const DB_LATENCY_MS = Number(arg("db-latency") ?? 0);
const QUIET = process.argv.includes("--quiet");

// 쿼리를 보내기 전에 DB_LATENCY_MS만큼 기다리는 pg 클라이언트예요.
// 쿼리 결과는 그대로이고, 데이터베이스까지 오가는 시간만 늘어나요.
class DelayedClient extends pg.Client {
  // pg.Client.query의 여러 호출 방식(Promise, 콜백)을 그대로 넘겨요.
  override query(...args: any[]) {
    const send = () => (super.query as (...a: any[]) => any)(...args);
    if (DB_LATENCY_MS <= 0 || typeof args[0]?.submit === "function") return send();
    if (typeof args[args.length - 1] === "function") {
      setTimeout(send, DB_LATENCY_MS); // 콜백으로 결과를 받는 호출
      return undefined;
    }
    return new Promise((resolve) => setTimeout(resolve, DB_LATENCY_MS)).then(send);
  }
}

const pool = new pg.Pool({ connectionString: DATABASE_URL, Client: DelayedClient });

export const prisma = new PrismaClient({
  adapter: new PrismaPg(pool),
  // 쿼리 로그 켜기: Prisma가 SQL을 보낼 때마다 "query" 이벤트를 받아요.
  log: [{ emit: "event", level: "query" }],
});

prisma.$on("query", (e) => {
  const n = recordQuery(e.query, e.params, e.duration);
  if (!QUIET) console.log(`  쿼리 ${n} · ${e.duration.toFixed(1)}ms · ${e.query} · 값 ${e.params}`);
});
