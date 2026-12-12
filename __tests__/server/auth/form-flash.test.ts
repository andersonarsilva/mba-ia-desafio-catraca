import { clearedFlashCookieOptions, decodeFlash, encodeFlash, flashCookieOptions } from "@/server/auth/form-flash";

describe("form flash", () => {
  it("round-trips errors and values", () => {
    const flash = { errors: { email: "Já existe uma conta com este e-mail" }, values: { name: "Ana", email: "ana@exemplo.test" } };
    expect(decodeFlash(encodeFlash(flash))).toEqual(flash);
  });

  it("round-trips a notice", () => {
    expect(decodeFlash(encodeFlash({ errors: {}, notice: "Evento salvo" }))).toEqual({ errors: {}, values: {}, notice: "Evento salvo" });
  });

  it("round-trips a check-in result", () => {
    const checkin = { outcome: "admitted" as const, message: "Entrada liberada", code: "K7Q2M9XA" };
    expect(decodeFlash(encodeFlash({ errors: {}, checkin }))).toEqual({ errors: {}, values: {}, checkin });
  });

  it("rejects an unknown check-in outcome", () => {
    const raw = Buffer.from(JSON.stringify({ errors: {}, checkin: { outcome: "x", message: "y", code: "z" } })).toString("base64url");
    expect(decodeFlash(raw)).toBeNull();
  });

  it("defaults missing values", () => {
    const raw = Buffer.from(JSON.stringify({ errors: { form: "x" } })).toString("base64url");
    expect(decodeFlash(raw)).toEqual({ errors: { form: "x" }, values: {} });
  });

  it.each([undefined, "", "not-json", Buffer.from(JSON.stringify({ errors: 1 })).toString("base64url")])(
    "ignores missing or malformed cookies (%#)",
    (raw) => {
      expect(decodeFlash(raw)).toBeNull();
    },
  );

  it("scopes the cookie to the form page with a short life", () => {
    expect(flashCookieOptions("/signup", false)).toEqual({ httpOnly: true, sameSite: "lax", path: "/signup", maxAge: 60, secure: false });
    expect(clearedFlashCookieOptions("/login", true)).toMatchObject({ path: "/login", maxAge: 0, secure: true });
  });
});
