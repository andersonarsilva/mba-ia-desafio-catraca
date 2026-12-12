import { PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

export const SEED_PASSWORD = "catraca123";
const BCRYPT_COST = 10;

export const SEED_ACCOUNTS = [
  { handle: "org-a", name: "Organizador A", email: "org.a@catraca.dev", role: UserRole.organizer },
  { handle: "org-b", name: "Organizador B", email: "org.b@catraca.dev", role: UserRole.organizer },
  { handle: "participante-seed", name: "Participante Seed", email: "participante@catraca.dev", role: UserRole.participant },
] as const;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function seedUsers(prisma: PrismaClient): Promise<number> {
  for (const account of SEED_ACCOUNTS) {
    const email = normalizeEmail(account.email);
    const passwordHash = await bcrypt.hash(SEED_PASSWORD, BCRYPT_COST);
    const profile = { name: account.name, role: account.role, passwordHash };
    await prisma.user.upsert({
      where: { email },
      create: { email, ...profile },
      update: profile,
    });
  }
  return SEED_ACCOUNTS.length;
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const accounts = await seedUsers(prisma);
    console.log(JSON.stringify({ level: "info", component: "seed", msg: "seed completed", accounts }));
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(JSON.stringify({ level: "error", component: "seed", msg: "seed failed", error: message }));
    process.exit(1);
  });
}
