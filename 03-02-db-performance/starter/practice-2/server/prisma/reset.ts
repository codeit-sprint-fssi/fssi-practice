// 실습용 데이터베이스(DATABASE_URL의 데이터베이스)를 처음 상태로 되돌려요.
// 실행: npm run db:setup (이 파일 → 마이그레이션 → 시드 순서로 실행돼요)
//
// 1. 데이터베이스가 없으면 만들어요. ([03-01: Redis와 캐싱 전략] 단원의 bootcamp 데이터베이스는 건드리지 않아요.)
// 2. 표와 인덱스를 모두 지워요. 실습에서 만든 인덱스도 함께 사라져요.
import pg from "pg";
import { DATABASE_URL } from "../prisma.config.js";

const url = new URL(DATABASE_URL);
const dbName = url.pathname.slice(1);

// 같은 서버의 기본 데이터베이스(postgres)에 접속해서 실습용 데이터베이스가 있는지 봐요.
const adminUrl = new URL(DATABASE_URL);
adminUrl.pathname = "/postgres";
const admin = new pg.Client({ connectionString: adminUrl.toString() });
await admin.connect();
const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
if (exists.rowCount === 0) {
  await admin.query(`CREATE DATABASE "${dbName}"`);
  console.log(`데이터베이스 ${dbName}을(를) 만들었어요.`);
}
await admin.end();

const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();
await client.query("DROP SCHEMA IF EXISTS public CASCADE");
await client.query("CREATE SCHEMA public");
await client.end();
console.log(`데이터베이스 ${dbName}의 표와 인덱스를 모두 지웠어요. 마이그레이션과 시드를 다시 실행해요.`);
