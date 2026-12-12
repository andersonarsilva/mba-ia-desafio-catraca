import type { NextRequest } from "next/server";
import { logAuth } from "@/server/auth/auth-log";
import { forbidden, isSecureRequest, rejectsCrossOrigin, seeOther } from "@/server/auth/http";
import { SESSION_COOKIE, deleteSession, expiredSessionCookieOptions } from "@/server/auth/session";

export async function POST(request: NextRequest) {
  if (rejectsCrossOrigin(request)) return forbidden();
  const ended = await deleteSession(request.cookies.get(SESSION_COOKIE)?.value);
  if (ended) logAuth("info", "logout");
  const response = seeOther("/");
  response.cookies.set(SESSION_COOKIE, "", expiredSessionCookieOptions(isSecureRequest(request)));
  return response;
}
