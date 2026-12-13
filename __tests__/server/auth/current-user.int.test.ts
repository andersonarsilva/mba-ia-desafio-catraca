import { getDb } from "@/server/db";
import { createSession, SESSION_COOKIE } from "@/server/auth/session";
import { resetToSeed, seedUserId } from "../../support/database";

const requestCookies = new Map<string, string>();
const requestHeaders = new Map<string, string>();

class RedirectSignal extends Error {
  constructor(readonly location: string) {
    super(`redirect ${location}`);
  }
}

jest.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (requestCookies.has(name) ? { value: requestCookies.get(name) } : undefined) }),
  headers: async () => ({ get: (name: string) => requestHeaders.get(name) ?? null }),
}));

jest.mock("next/navigation", () => ({
  redirect: (location: string) => {
    throw new RedirectSignal(location);
  },
}));

import { currentRequestPath, getCurrentUser, loginPath, requireRole, requireUser } from "@/server/auth/current-user";

async function loginAs(email: string): Promise<void> {
  const { token } = await createSession(await seedUserId(email));
  requestCookies.set(SESSION_COOKIE, token);
}

async function redirectOf(action: Promise<unknown>): Promise<string> {
  const error = await action.then(
    () => null,
    (reason: unknown) => reason,
  );
  if (!(error instanceof RedirectSignal)) throw new Error("expected a redirect");
  return error.location;
}

describe("current user", () => {
  beforeEach(async () => {
    requestCookies.clear();
    requestHeaders.clear();
    await resetToSeed();
  });

  afterAll(async () => {
    await getDb().$disconnect();
  });

  it("returns null for a visitor", async () => {
    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it("returns null for an invalid cookie", async () => {
    requestCookies.set(SESSION_COOKIE, "forged");
    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it("returns the identity of the logged user", async () => {
    await loginAs("org.a@catraca.dev");
    await expect(getCurrentUser()).resolves.toEqual({
      id: expect.any(String),
      name: "Organizador A",
      email: "org.a@catraca.dev",
      role: "organizer",
    });
  });

  it("sends visitors to the login with next", async () => {
    await expect(redirectOf(requireUser("/my-tickets"))).resolves.toBe("/login?next=%2Fmy-tickets");
    await expect(redirectOf(requireRole("organizer", "/organizer/eventos/x"))).resolves.toBe(
      "/login?next=%2Forganizer%2Feventos%2Fx",
    );
  });

  it("sends a participant away from the organizer area", async () => {
    await loginAs("participante@catraca.dev");
    await expect(redirectOf(requireRole("organizer", "/organizer"))).resolves.toBe("/");
    await expect(requireRole("participant", "/my-tickets")).resolves.toMatchObject({ role: "participant" });
  });

  it("sends an organizer away from my tickets", async () => {
    await loginAs("org.b@catraca.dev");
    await expect(redirectOf(requireRole("participant", "/my-tickets"))).resolves.toBe("/organizer");
    await expect(requireUser("/")).resolves.toMatchObject({ name: "Organizador B" });
  });

  it("drops unsafe next values from the login path", () => {
    expect(loginPath("//evil.com")).toBe("/login");
  });

  it("reads the request path forwarded by the proxy", async () => {
    await expect(currentRequestPath("/organizer")).resolves.toBe("/organizer");
    requestHeaders.set("x-catraca-pathname", "/organizer/eventos/x");
    await expect(currentRequestPath("/organizer")).resolves.toBe("/organizer/eventos/x");
  });
});
