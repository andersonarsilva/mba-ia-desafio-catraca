import { MESSAGES, validateLogin, validateSignup } from "@/server/auth/validation";

const validSignup = { name: "  Ana Souza ", email: " Ana@Exemplo.TEST ", password: "senha-segura" };

describe("validateSignup", () => {
  it("accepts a valid signup", () => {
    expect(validateSignup(validSignup)).toEqual({
      success: true,
      data: { name: "Ana Souza", email: "ana@exemplo.test", password: "senha-segura" },
    });
  });

  it("rejects short password", () => {
    expect(validateSignup({ ...validSignup, password: "1234567" })).toEqual({
      success: false,
      errors: { password: "A senha deve ter pelo menos 8 caracteres" },
    });
  });

  it("rejects long password", () => {
    expect(validateSignup({ ...validSignup, password: "a".repeat(73) })).toEqual({
      success: false,
      errors: { password: "A senha deve ter no máximo 72 caracteres" },
    });
  });

  it("rejects malformed email", () => {
    expect(validateSignup({ ...validSignup, email: "ana@" })).toEqual({
      success: false,
      errors: { email: "Informe um e-mail válido" },
    });
  });

  it("rejects an email longer than 254 characters", () => {
    const result = validateSignup({ ...validSignup, email: `${"a".repeat(250)}@exemplo.test` });
    expect(result).toEqual({ success: false, errors: { email: MESSAGES.email } });
  });

  it.each(["", "   ", "a".repeat(101)])("rejects empty or long name (%#)", (name) => {
    expect(validateSignup({ ...validSignup, name })).toEqual({
      success: false,
      errors: { name: "Informe seu nome (até 100 caracteres)" },
    });
  });

  it("reports one message per field", () => {
    const result = validateSignup({ name: "", email: "x", password: "" });
    expect(result).toEqual({
      success: false,
      errors: { name: MESSAGES.name, email: MESSAGES.email, password: MESSAGES.passwordTooShort },
    });
  });

  it("rejects a non-object payload under the form key", () => {
    expect(validateSignup(null)).toMatchObject({ success: false, errors: { form: expect.any(String) } });
  });
});

describe("validateLogin", () => {
  it("normalizes the email", () => {
    expect(validateLogin({ email: " PARTICIPANTE@catraca.dev ", password: "catraca123" })).toEqual({
      success: true,
      data: { email: "participante@catraca.dev", password: "catraca123" },
    });
  });

  it("uses the generic message for empty fields", () => {
    expect(validateLogin({ email: " ", password: "" })).toEqual({
      success: false,
      errors: { email: MESSAGES.invalidCredentials, password: MESSAGES.invalidCredentials },
    });
  });
});
