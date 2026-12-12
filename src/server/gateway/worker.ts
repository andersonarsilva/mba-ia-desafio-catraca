import type { PaymentOutcome, PrismaClient } from "@prisma/client";
import { getDb } from "@/server/db";
import { applyGatewayResult } from "@/server/tickets/transitions";

export type GatewayCycleResult = { processed: number; failed: number };

type DueAttempt = { id: string; ticket_id: string; outcome: PaymentOutcome };

const BATCH_SIZE = 50;
const INTERVAL_MS = 500;

function log(level: "info" | "error", msg: string, details: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ level, component: "gateway", msg, ...details }));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function processAttempt(db: PrismaClient, attemptId: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const [attempt] = await tx.$queryRaw<DueAttempt[]>`
      SELECT id, ticket_id, outcome::text AS outcome FROM payment_attempts
      WHERE id = ${attemptId} AND processed_at IS NULL
      FOR UPDATE SKIP LOCKED`;
    if (!attempt) return false;
    await applyGatewayResult(tx, attempt.ticket_id, attempt.outcome);
    await tx.$executeRaw`UPDATE payment_attempts SET processed_at = now() WHERE id = ${attempt.id}`;
    return true;
  });
}

async function recordFailure(db: PrismaClient, attemptId: string, error: unknown): Promise<void> {
  await db.paymentAttempt.update({ where: { id: attemptId }, data: { attempts: { increment: 1 }, lastError: errorMessage(error) } });
}

export async function runGatewayCycle(db: PrismaClient = getDb(), now: Date = new Date()): Promise<GatewayCycleResult> {
  const due = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM payment_attempts
    WHERE processed_at IS NULL AND respond_at <= ${now}
    ORDER BY respond_at
    LIMIT ${BATCH_SIZE}`;

  const result: GatewayCycleResult = { processed: 0, failed: 0 };
  for (const { id } of due) {
    try {
      if (await processAttempt(db, id)) result.processed++;
    } catch (error) {
      result.failed++;
      log("error", "payment attempt failed", { attemptId: id, error: errorMessage(error) });
      await recordFailure(db, id, error).catch((recordError: unknown) =>
        log("error", "could not record payment attempt failure", { attemptId: id, error: errorMessage(recordError) }),
      );
    }
  }
  return result;
}

type WorkerState = { timer?: ReturnType<typeof setInterval>; inFlight?: Promise<void> };

const globalForWorker = globalThis as unknown as { catracaGatewayWorker?: WorkerState };

async function runLoggedCycle(): Promise<void> {
  try {
    const result = await runGatewayCycle();
    if (result.processed > 0 || result.failed > 0) log("info", "gateway cycle", result);
  } catch (error) {
    log("error", "gateway cycle failed", { error: errorMessage(error) });
  }
}

function tick(state: WorkerState): void {
  if (state.inFlight) return;
  state.inFlight = runLoggedCycle().finally(() => {
    state.inFlight = undefined;
  });
}

export function startGatewayWorker(): boolean {
  if (globalForWorker.catracaGatewayWorker) return false;
  const state: WorkerState = {};
  state.timer = setInterval(() => tick(state), INTERVAL_MS);
  globalForWorker.catracaGatewayWorker = state;
  log("info", "gateway worker started", { intervalMs: INTERVAL_MS });
  tick(state);
  return true;
}

export async function stopGatewayWorker(): Promise<void> {
  const state = globalForWorker.catracaGatewayWorker;
  if (!state) return;
  clearInterval(state.timer);
  globalForWorker.catracaGatewayWorker = undefined;
  await state.inFlight;
}
