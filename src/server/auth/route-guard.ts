import type { UserRole } from "@prisma/client";
import type { NextRequest, NextResponse } from "next/server";
import { loginPath } from "./current-user";
import { seeOther } from "./http";
import { ROLE_HOME } from "./roles";
import { SESSION_COOKIE, readSession, type SessionUser } from "./session";

export type RouteAuthorization = { user: SessionUser; denied?: undefined } | { user?: undefined; denied: NextResponse };

export async function authorizeRoute(request: NextRequest, role: UserRole, next: string): Promise<RouteAuthorization> {
  const session = await readSession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!session) return { denied: seeOther(loginPath(next)) };
  if (session.user.role !== role) return { denied: seeOther(ROLE_HOME[session.user.role]) };
  return { user: session.user };
}
