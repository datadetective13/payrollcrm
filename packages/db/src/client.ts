import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

// One shared client per process. Cached on globalThis so Next.js dev
// hot-reloads don't open a new connection pool on every change.
const globalForPrisma = globalThis as unknown as { __payrollPrisma?: PrismaClient };

export function getDb(): PrismaClient {
  if (!globalForPrisma.__payrollPrisma) {
    const url = process.env["DATABASE_URL"];
    if (!url) throw new Error("DATABASE_URL is not set");
    globalForPrisma.__payrollPrisma = createPrismaClient(url);
  }
  return globalForPrisma.__payrollPrisma;
}
