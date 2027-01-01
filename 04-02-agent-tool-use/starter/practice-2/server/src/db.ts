// PostgreSQL 연결 (Prisma)
import { PrismaPg } from "@prisma/adapter-pg";
import { DATABASE_URL } from "../prisma.config.js";
import { PrismaClient } from "./generated/prisma/client.js";

export const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
