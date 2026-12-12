import { PrismaClient } from "@prisma/client";
import { getEnv } from "@/config/env";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export function getDb(): PrismaClient {
  globalForPrisma.prisma ??= new PrismaClient({ datasourceUrl: getEnv().DATABASE_URL });
  return globalForPrisma.prisma;
}
