import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { getDb } from "@/server/db";
import { logAuth } from "@/server/auth/auth-log";
import { FLASH_COOKIE, clearedFlashCookieOptions, encodeFlash, flashCookieOptions, type FormFlash } from "@/server/auth/form-flash";
import { forbidden, formField, isSecureRequest, readForm, rejectsCrossOrigin, seeOther } from "@/server/auth/http";
import { hashPassword } from "@/server/auth/password";
import { SESSION_COOKIE, createSession, sessionCookieOptions } from "@/server/auth/session";
import { MESSAGES, validateSignup } from "@/server/auth/validation";

const SIGNUP_PATH = "/signup";

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export async function POST(request: NextRequest) {
  if (rejectsCrossOrigin(request)) return forbidden();
  const secure = isSecureRequest(request);
  const form = await readForm(request);
  const values = { name: formField(form, "name"), email: formField(form, "email") };

  const backToForm = (errors: FormFlash["errors"]) => {
    const response = seeOther(SIGNUP_PATH);
    response.cookies.set(FLASH_COOKIE, encodeFlash({ errors, values }), flashCookieOptions(SIGNUP_PATH, secure));
    return response;
  };

  const parsed = validateSignup({ ...values, password: formField(form, "password") });
  if (!parsed.success) return backToForm(parsed.errors);

  const { name, email, password } = parsed.data;
  const db = getDb();
  const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) return backToForm({ email: MESSAGES.duplicateEmail });

  let userId: string;
  try {
    const user = await db.user.create({
      data: { name, email, passwordHash: await hashPassword(password), role: "participant" },
      select: { id: true },
    });
    userId = user.id;
  } catch (error) {
    if (isUniqueViolation(error)) return backToForm({ email: MESSAGES.duplicateEmail });
    throw error;
  }

  const { token } = await createSession(userId);
  logAuth("info", "signup", userId);
  const response = seeOther("/");
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(secure));
  response.cookies.set(FLASH_COOKIE, "", clearedFlashCookieOptions(SIGNUP_PATH, secure));
  return response;
}
