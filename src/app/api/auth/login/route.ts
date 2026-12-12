import type { NextRequest } from "next/server";
import { getDb } from "@/server/db";
import { logAuth } from "@/server/auth/auth-log";
import { ROLE_HOME } from "@/server/auth/roles";
import { FLASH_COOKIE, clearedFlashCookieOptions, encodeFlash, flashCookieOptions } from "@/server/auth/form-flash";
import { forbidden, formField, isSecureRequest, readForm, rejectsCrossOrigin, seeOther } from "@/server/auth/http";
import { burnPasswordCheck, verifyPassword } from "@/server/auth/password";
import { safeNext } from "@/server/auth/safe-next";
import { SESSION_COOKIE, createSession, sessionCookieOptions } from "@/server/auth/session";
import { MESSAGES, validateLogin } from "@/server/auth/validation";

const LOGIN_PATH = "/login";

export async function POST(request: NextRequest) {
  if (rejectsCrossOrigin(request)) return forbidden();
  const secure = isSecureRequest(request);
  const form = await readForm(request);
  const email = formField(form, "email");
  const next = safeNext(formField(form, "next"));

  const parsed = validateLogin({ email, password: formField(form, "password") });
  const user = parsed.success
    ? await getDb().user.findUnique({ where: { email: parsed.data.email }, select: { id: true, role: true, passwordHash: true } })
    : null;
  const password = parsed.success ? parsed.data.password : "";
  const authenticated = user ? await verifyPassword(password, user.passwordHash) : await burnPasswordCheck(password);

  if (!user || !authenticated) {
    logAuth("warn", "login failed");
    const response = seeOther(next ? `${LOGIN_PATH}?next=${encodeURIComponent(next)}` : LOGIN_PATH);
    const flash = encodeFlash({ errors: { form: MESSAGES.invalidCredentials }, values: { email } });
    response.cookies.set(FLASH_COOKIE, flash, flashCookieOptions(LOGIN_PATH, secure));
    return response;
  }

  const { token } = await createSession(user.id);
  logAuth("info", "login succeeded", user.id);
  const destination = user.role === "organizer" ? ROLE_HOME.organizer : (next ?? ROLE_HOME.participant);
  const response = seeOther(destination);
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(secure));
  response.cookies.set(FLASH_COOKIE, "", clearedFlashCookieOptions(LOGIN_PATH, secure));
  return response;
}
