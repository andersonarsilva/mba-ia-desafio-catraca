import bcrypt from "bcryptjs";

export const BCRYPT_COST = 10;

let timingDecoyHash: Promise<string> | undefined;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

/** Spends the same bcrypt work as a real comparison so unknown e-mails are not revealed by response time. */
export async function burnPasswordCheck(password: string): Promise<false> {
  timingDecoyHash ??= hashPassword("catraca-timing-decoy");
  await bcrypt.compare(password, await timingDecoyHash);
  return false;
}
