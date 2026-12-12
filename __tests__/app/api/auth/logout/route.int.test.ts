import { POST } from "@/app/api/auth/logout/route";
import { getDb } from "@/server/db";
import { createSession } from "@/server/auth/session";
import { formPost, setCookieHeader } from "../../../../support/requests";
import { resetToSeed, seedUserId } from "../../../../support/database";

describe("POST /api/auth/logout", () => {
  const db = getDb();
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(async () => {
    await resetToSeed();
    jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.assign(process.env, { NODE_ENV: originalNodeEnv });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("logout deletes the session", async () => {
    const { token } = await createSession(await seedUserId("participante@catraca.dev"));

    const response = await POST(formPost("/api/auth/logout", {}, { sessionToken: token }));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/");
    expect(setCookieHeader(response)).toMatch(/catraca_session=; Path=\/; Max-Age=0/);
    await expect(db.session.count()).resolves.toBe(0);
  });

  it("logout without a session still clears the cookie", async () => {
    const response = await POST(formPost("/api/auth/logout"));

    expect(response.status).toBe(303);
    expect(setCookieHeader(response)).toContain("Max-Age=0");
  });

  it("marks cookies secure only for https in production", async () => {
    Object.assign(process.env, { NODE_ENV: "production" });
    const https = formPost("/api/auth/logout");
    https.headers.set("x-forwarded-proto", "https");

    expect(setCookieHeader(await POST(https))).toContain("Secure");
    expect(setCookieHeader(await POST(formPost("/api/auth/logout")))).not.toContain("Secure");
  });

  it("rejects cross-origin posts", async () => {
    const { token } = await createSession(await seedUserId("participante@catraca.dev"));

    const response = await POST(formPost("/api/auth/logout", {}, { origin: "https://evil.example", sessionToken: token }));

    expect(response.status).toBe(403);
    await expect(db.session.count()).resolves.toBe(1);
  });
});
