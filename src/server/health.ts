import type { Env } from "@/config/env";

export const DB_PING_TIMEOUT_MS = 2_000;

export interface PingableDatabase {
  $queryRaw(query: TemplateStringsArray): Promise<unknown>;
}

export type HealthReport =
  | { status: "ok"; db: "ok"; gateway: Env["GATEWAY_MODE"] }
  | { status: "error"; db: "unreachable"; gateway: Env["GATEWAY_MODE"] };

async function pingWithin(db: PingableDatabase, timeoutMs: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  const ping = db.$queryRaw`SELECT 1`.then(
    () => true,
    () => false,
  );
  try {
    return await Promise.race([ping, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function checkHealth(
  db: PingableDatabase,
  gateway: Env["GATEWAY_MODE"],
  timeoutMs: number = DB_PING_TIMEOUT_MS,
): Promise<HealthReport> {
  const reachable = await pingWithin(db, timeoutMs);
  return reachable ? { status: "ok", db: "ok", gateway } : { status: "error", db: "unreachable", gateway };
}
