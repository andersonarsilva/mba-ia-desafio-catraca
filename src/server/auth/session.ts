import { createHash, randomBytes } from "node:crypto";
import type { PrismaClient, UserRole } from "@prisma/client";
import { getDb } from "@/server/db";

export const SESSION_COOKIE = "catraca_session";
export const SESSION_TTL_DAYS = 7;
export const SESSION_TTL_SECONDS = SESSION_TTL_DAYS * 24 * 60 * 60;

const TOKEN_BYTES = 32;

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface ActiveSession {
  id: string;
  expiresAt: Date;
  user: SessionUser;
}

export interface CookieOptions {
  httpOnly: true;
  sameSite: "lax";
  path: string;
  maxAge: number;
  secure: boolean;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string, db: PrismaClient = getDb()): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await db.session.create({ data: { userId, tokenHash: hashToken(token), expiresAt } });
  return { token, expiresAt };
}

export async function readSession(token: string | undefined, db: PrismaClient = getDb()): Promise<ActiveSession | null> {
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, expiresAt: true, user: { select: { id: true, name: true, email: true, role: true } } },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await db.session.deleteMany({ where: { id: session.id } });
    return null;
  }
  return session;
}

export async function deleteSession(token: string | undefined, db: PrismaClient = getDb()): Promise<boolean> {
  if (!token) return false;
  const { count } = await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  return count > 0;
}

export function sessionCookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, sameSite: "lax", path: "/", maxAge: SESSION_TTL_SECONDS, secure };
}

export function expiredSessionCookieOptions(secure: boolean): CookieOptions {
  return { ...sessionCookieOptions(secure), maxAge: 0 };
}
