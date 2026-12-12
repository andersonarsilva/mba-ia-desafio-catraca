import { z } from "zod";
import { normalizeEmail } from "./email";

export const MESSAGES = {
  name: "Informe seu nome (até 100 caracteres)",
  email: "Informe um e-mail válido",
  passwordTooShort: "A senha deve ter pelo menos 8 caracteres",
  passwordTooLong: "A senha deve ter no máximo 72 caracteres",
  duplicateEmail: "Já existe uma conta com este e-mail",
  invalidCredentials: "E-mail ou senha inválidos",
} as const;

const normalizedEmail = z.string().transform(normalizeEmail);

export const signupSchema = z.object({
  name: z.string().trim().min(1, MESSAGES.name).max(100, MESSAGES.name),
  email: normalizedEmail.pipe(z.email(MESSAGES.email).max(254, MESSAGES.email)),
  password: z.string().min(8, MESSAGES.passwordTooShort).max(72, MESSAGES.passwordTooLong),
});

export const loginSchema = z.object({
  email: normalizedEmail.pipe(z.string().min(1, MESSAGES.invalidCredentials)),
  password: z.string().min(1, MESSAGES.invalidCredentials),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type FieldErrors = Record<string, string>;

export type ValidationResult<T> = { success: true; data: T } | { success: false; errors: FieldErrors };

function firstErrorPerField(issues: z.core.$ZodIssue[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const field = String(issue.path[0] ?? "form");
    if (!(field in errors)) errors[field] = issue.message;
  }
  return errors;
}

function validate<T>(schema: z.ZodType<T>, input: unknown): ValidationResult<T> {
  const result = schema.safeParse(input);
  return result.success ? { success: true, data: result.data } : { success: false, errors: firstErrorPerField(result.error.issues) };
}

export function validateSignup(input: unknown): ValidationResult<SignupInput> {
  return validate(signupSchema, input);
}

export function validateLogin(input: unknown): ValidationResult<LoginInput> {
  return validate(loginSchema, input);
}
