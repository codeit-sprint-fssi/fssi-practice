import { defineConfig } from "prisma/config";

// docker-compose.yml의 PostgreSQL 접속 정보예요. 다른 DB를 쓰려면 DATABASE_URL 환경 변수로 바꿔요.
export const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://bootcamp:bootcamp@localhost:5432/bootcamp_stream";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: DATABASE_URL,
  },
});
