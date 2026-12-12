import { POST } from "@/app/api/auth/login/route";
import { getDb } from "@/server/db";
import { decodeFlash } from "@/server/auth/form-flash";
import { cookieValue, formPost } from "../../../../support/requests";
import { resetToSeed } from "../../../../support/database";

const PASSWORD = "catraca123";

describe("POST /api/auth/login", () => {
  const db = getDb();

  beforeEach(async () => {
    await resetToSeed();
    jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it.each(["org.a@catraca.dev", "org.b@catraca.dev"])("login redirects organizer to /organizer (%s)", async (email) => {
    const response = await POST(formPost("/api/auth/login", { email, password: PASSWORD, next: "/my-tickets" }));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/organizer");
    expect(cookieValue(response, "catraca_session")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    await expect(db.session.count()).resolves.toBe(1);
  });

  it.each([
    ["/my-tickets", "/my-tickets"],
    ["//evil.com", "/"],
    ["", "/"],
  ])("login honors safe next for participant (%s)", async (next, location) => {
    const response = await POST(formPost("/api/auth/login", { email: " Participante@Catraca.dev", password: PASSWORD, next }));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(location);
    expect(response.headers.getSetCookie().join("\n")).toMatch(/catraca_flash=; Path=\/login; Max-Age=0/);
  });

  it("login rejects bad credentials generically", async () => {
    const wrongPassword = await POST(formPost("/api/auth/login", { email: "participante@catraca.dev", password: "errada123" }));
    const unknownEmail = await POST(formPost("/api/auth/login", { email: "ninguem@exemplo.test", password: PASSWORD }));
    const emptyFields = await POST(formPost("/api/auth/login", { email: "", password: "" }));

    for (const response of [wrongPassword, unknownEmail, emptyFields]) {
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("/login");
      expect(cookieValue(response, "catraca_session")).toBeUndefined();
      expect(decodeFlash(cookieValue(response, "catraca_flash"))?.errors).toEqual({ form: "E-mail ou senha inválidos" });
    }
    await expect(db.session.count()).resolves.toBe(0);
  });

  it("keeps a safe next when credentials are rejected", async () => {
    const response = await POST(formPost("/api/auth/login", { email: "participante@catraca.dev", password: "x", next: "/my-tickets" }));

    expect(response.headers.get("location")).toBe("/login?next=%2Fmy-tickets");
  });

  it("logs failures without the email or the password", async () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => undefined);

    await POST(formPost("/api/auth/login", { email: "participante@catraca.dev", password: "errada123" }));

    const lines = log.mock.calls.map(([line]) => String(line)).join("\n");
    expect(lines).toContain('"msg":"login failed"');
    expect(lines).not.toContain("participante@catraca.dev");
    expect(lines).not.toContain("errada123");
  });

  it("rejects cross-origin posts", async () => {
    const response = await POST(
      formPost("/api/auth/login", { email: "participante@catraca.dev", password: PASSWORD }, { origin: "https://evil.example" }),
    );

    expect(response.status).toBe(403);
    expect(cookieValue(response, "catraca_session")).toBeUndefined();
  });
});
