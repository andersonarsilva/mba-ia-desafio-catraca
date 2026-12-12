import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { POST } from "@/app/api/auth/signup/route";
import { getDb } from "@/server/db";
import { decodeFlash } from "@/server/auth/form-flash";
import { cookieValue, formPost, setCookieHeader } from "../../../../support/requests";
import { resetToSeed } from "../../../../support/database";

describe("POST /api/auth/signup", () => {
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

  it("signup creates participant and logs in", async () => {
    const response = await POST(
      formPost("/api/auth/signup", { name: " Ana Souza ", email: "Ana+1@Exemplo.test", password: "senha-segura" }),
    );

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/");
    expect(setCookieHeader(response)).toMatch(/catraca_session=[^;]+; Path=\/;.*Max-Age=604800; HttpOnly; SameSite=lax/i);
    const user = await db.user.findUniqueOrThrow({ where: { email: "ana+1@exemplo.test" }, include: { sessions: true } });
    expect(user).toMatchObject({ name: "Ana Souza", role: "participant" });
    await expect(bcrypt.compare("senha-segura", user.passwordHash)).resolves.toBe(true);
    expect(user.sessions).toHaveLength(1);
  });

  it("signup rejects duplicate email ignoring case", async () => {
    const before = await db.user.count();

    const response = await POST(
      formPost("/api/auth/signup", { name: "Outro", email: "PARTICIPANTE@catraca.dev", password: "senha-segura" }),
    );

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/signup");
    expect(cookieValue(response, "catraca_session")).toBeUndefined();
    expect(setCookieHeader(response)).toContain("Path=/signup");
    expect(decodeFlash(cookieValue(response, "catraca_flash"))).toEqual({
      errors: { email: "Já existe uma conta com este e-mail" },
      values: { name: "Outro", email: "PARTICIPANTE@catraca.dev" },
    });
    await expect(db.user.count()).resolves.toBe(before);
  });

  it("signup turns a concurrent duplicate into the duplicate message", async () => {
    const conflict = new Prisma.PrismaClientKnownRequestError("unique", { code: "P2002", clientVersion: "test" });
    jest.spyOn(db.user, "create").mockRejectedValueOnce(conflict);

    const response = await POST(formPost("/api/auth/signup", { name: "Rui", email: "rui@exemplo.test", password: "senha-segura" }));

    expect(response.headers.get("location")).toBe("/signup");
    expect(decodeFlash(cookieValue(response, "catraca_flash"))?.errors).toEqual({ email: "Já existe uma conta com este e-mail" });
  });

  it("signup propagates unexpected database errors", async () => {
    jest.spyOn(db.user, "create").mockRejectedValueOnce(new Error("db down"));

    await expect(
      POST(formPost("/api/auth/signup", { name: "Rui", email: "rui@exemplo.test", password: "senha-segura" })),
    ).rejects.toThrow("db down");
  });

  it.each([
    [{ name: "Bia", email: "bia@", password: "senha-segura" }, { email: "Informe um e-mail válido" }],
    [{ name: "Caio", email: "caio@exemplo.test", password: "1234567" }, { password: "A senha deve ter pelo menos 8 caracteres" }],
  ])("signup rejects invalid input (%#)", async (fields, errors) => {
    const before = await db.user.count();

    const response = await POST(formPost("/api/auth/signup", fields));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/signup");
    const flash = decodeFlash(cookieValue(response, "catraca_flash"));
    expect(flash?.errors).toEqual(errors);
    expect(flash?.values).not.toHaveProperty("password");
    await expect(db.user.count()).resolves.toBe(before);
  });

  it("treats a malformed body as empty fields", async () => {
    const request = formPost("/api/auth/signup");
    jest.spyOn(request, "formData").mockRejectedValueOnce(new TypeError("bad body"));

    const response = await POST(request);

    expect(decodeFlash(cookieValue(response, "catraca_flash"))?.errors).toHaveProperty("name");
  });

  it("rejects cross-origin posts", async () => {
    const response = await POST(
      formPost("/api/auth/signup", { name: "Eva", email: "eva@exemplo.test", password: "senha-segura" }, { origin: "https://evil.example" }),
    );

    expect(response.status).toBe(403);
    expect(cookieValue(response, "catraca_session")).toBeUndefined();
    await expect(db.user.count({ where: { email: "eva@exemplo.test" } })).resolves.toBe(0);
  });

  it("rejects posts without origin", async () => {
    const response = await POST(formPost("/api/auth/signup", {}, { origin: null }));
    expect(response.status).toBe(403);
  });
});
