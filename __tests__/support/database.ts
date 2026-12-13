import { seedUsers } from "../../prisma/seed";
import { getDb } from "@/server/db";

export async function resetToSeed(): Promise<void> {
  const db = getDb();
  await db.$executeRaw`TRUNCATE TABLE users CASCADE`;
  await seedUsers(db);
}

export async function seedUserId(email: string): Promise<string> {
  const user = await getDb().user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return user.id;
}
