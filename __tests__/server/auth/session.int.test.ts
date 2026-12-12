import { getDb } from "@/server/db";
import {
  SESSION_TTL_SECONDS,
  createSession,
  deleteSession,
  expiredSessionCookieOptions,
  hashToken,
  readSession,
  sessionCookieOptions,
} from "@/server/auth/session";
import { resetToSeed, seedUserId } from "../../support/database";

describe("session lifecycle", () => {
  const db = getDb();
  let userId: string;

  beforeEach(async () => {
    await resetToSeed();
    userId = await seedUserId("participante@catraca.dev");
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("creates a session with 7-day expiry", async () => {
    const { token, expiresAt } = await createSession(userId);

    const rows = await db.session.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toHaveLength(64);
    expect(rows[0].tokenHash).toBe(hashToken(token));
    expect(rows[0].tokenHash).not.toContain(token);
    expect(Math.abs(rows[0].expiresAt.getTime() - (Date.now() + SESSION_TTL_SECONDS * 1000))).toBeLessThan(60_000);
    expect(rows[0].expiresAt.getTime()).toBe(expiresAt.getTime());
  });

  it("reads a valid session", async () => {
    const { token } = await createSession(userId);

    await expect(readSession(token)).resolves.toMatchObject({
      user: { id: userId, name: "Participante Seed", email: "participante@catraca.dev", role: "participant" },
    });
  });

  it("returns null for a missing or unknown token", async () => {
    await expect(readSession(undefined)).resolves.toBeNull();
    await expect(readSession("unknown-token")).resolves.toBeNull();
  });

  it("deletes expired session on read", async () => {
    const { token } = await createSession(userId);
    await db.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });

    await expect(readSession(token)).resolves.toBeNull();
    await expect(db.session.count()).resolves.toBe(0);
  });

  it("deletes session", async () => {
    const { token } = await createSession(userId);

    await expect(deleteSession(token)).resolves.toBe(true);
    await expect(db.session.count()).resolves.toBe(0);
    await expect(deleteSession(token)).resolves.toBe(false);
    await expect(deleteSession(undefined)).resolves.toBe(false);
  });

  it("builds the session cookies", () => {
    expect(sessionCookieOptions(false)).toEqual({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 604800, secure: false });
    expect(expiredSessionCookieOptions(true)).toMatchObject({ maxAge: 0, secure: true, path: "/" });
  });
});
