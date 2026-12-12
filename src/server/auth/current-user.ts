import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { UserRole } from "@prisma/client";
import { REQUEST_PATH_HEADER } from "./request-path";
import { safeNext } from "./safe-next";
import { SESSION_COOKIE, readSession, type SessionUser } from "./session";

export type CurrentUser = SessionUser;

export const ROLE_HOME: Record<UserRole, string> = {
  participant: "/",
  organizer: "/organizer",
};

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await readSession(token);
  return session?.user ?? null;
});

export function loginPath(next: string): string {
  const target = safeNext(next);
  return target ? `/login?next=${encodeURIComponent(target)}` : "/login";
}

export async function requireUser(next: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(loginPath(next));
  return user;
}

export async function requireRole(role: UserRole, next: string): Promise<CurrentUser> {
  const user = await requireUser(next);
  if (user.role !== role) redirect(ROLE_HOME[user.role]);
  return user;
}

export async function currentRequestPath(fallback: string): Promise<string> {
  return safeNext((await headers()).get(REQUEST_PATH_HEADER)) ?? fallback;
}
