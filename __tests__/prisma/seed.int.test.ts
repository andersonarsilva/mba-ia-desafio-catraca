import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { SEED_PASSWORD, seedUsers } from "../../prisma/seed";

describe("seedUsers", () => {
  const prisma = new PrismaClient();

  beforeEach(async () => {
    await prisma.$executeRaw`TRUNCATE TABLE users CASCADE`;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const listUsers = () =>
    prisma.user.findMany({ orderBy: { email: "asc" }, select: { id: true, email: true, role: true, name: true } });

  it("creates the three seed accounts", async () => {
    await seedUsers(prisma);

    const users = await listUsers();
    expect(users.map(({ email, role, name }) => ({ email, role, name }))).toEqual([
      { email: "org.a@catraca.dev", role: "organizer", name: "Organizador A" },
      { email: "org.b@catraca.dev", role: "organizer", name: "Organizador B" },
      { email: "participante@catraca.dev", role: "participant", name: "Participante Seed" },
    ]);
  });

  it("is idempotent", async () => {
    await seedUsers(prisma);
    const before = await listUsers();

    await expect(seedUsers(prisma)).resolves.toBe(3);

    const after = await listUsers();
    expect(after).toHaveLength(3);
    expect(after.map((user) => user.id)).toEqual(before.map((user) => user.id));
  });

  it("restores a tampered account without changing its id", async () => {
    await seedUsers(prisma);
    const [orgA] = await listUsers();
    await prisma.user.update({ where: { id: orgA.id }, data: { name: "Outro", role: "participant" } });

    await seedUsers(prisma);

    await expect(prisma.user.findUniqueOrThrow({ where: { id: orgA.id } })).resolves.toMatchObject({
      name: "Organizador A",
      role: "organizer",
    });
  });

  it("stores verifiable password hashes", async () => {
    await seedUsers(prisma);

    const users = await prisma.user.findMany({ select: { passwordHash: true } });
    expect(users).toHaveLength(3);
    for (const { passwordHash } of users) {
      await expect(bcrypt.compare(SEED_PASSWORD, passwordHash)).resolves.toBe(true);
    }
  });
});
