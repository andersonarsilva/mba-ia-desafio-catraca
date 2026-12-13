import { getDb } from "@/server/db";
import { runGatewayCycle, startGatewayWorker, stopGatewayWorker } from "@/server/gateway/worker";
import * as transitions from "@/server/tickets/transitions";
import { transitionPendingTickets } from "@/server/tickets/transitions";
import { resetToSeed } from "../../support/database";
import { seedEvent } from "../../support/events";
import { seedTicket } from "../../support/tickets";

describe("gateway worker", () => {
  const db = getDb();
  let eventId: string;

  async function ticketWithAttempt(
    outcome: "approved" | "declined",
    respondAt: Date,
    status: "pending" | "cancelled" | "refunded" = "pending",
  ) {
    const ticket = await seedTicket(eventId, status);
    const attempt = await db.paymentAttempt.create({ data: { ticketId: ticket.id, cardLast4: "0001", outcome, respondAt } });
    return { ticket, attempt };
  }

  async function statusOf(ticketId: string) {
    return (await db.ticket.findUniqueOrThrow({ where: { id: ticketId } })).status;
  }

  beforeEach(async () => {
    await resetToSeed();
    eventId = (await seedEvent("org.a@catraca.dev", "published")).id;
    jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(async () => {
    await stopGatewayWorker();
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("confirms approved and declines declined", async () => {
    const past = new Date(Date.now() - 1_000);
    const approved = await ticketWithAttempt("approved", past);
    const declined = await ticketWithAttempt("declined", past);

    await expect(runGatewayCycle(db)).resolves.toEqual({ processed: 2, failed: 0 });

    await expect(statusOf(approved.ticket.id)).resolves.toBe("confirmed");
    await expect(statusOf(declined.ticket.id)).resolves.toBe("declined");
    const attempts = await db.paymentAttempt.findMany();
    expect(attempts.every((attempt) => attempt.processedAt !== null)).toBe(true);
    await expect(runGatewayCycle(db)).resolves.toEqual({ processed: 0, failed: 0 });
  });

  it("ignores attempts not yet due", async () => {
    const future = await ticketWithAttempt("approved", new Date(Date.now() + 60_000));

    await expect(runGatewayCycle(db)).resolves.toEqual({ processed: 0, failed: 0 });

    await expect(statusOf(future.ticket.id)).resolves.toBe("pending");
    await expect(db.paymentAttempt.findUniqueOrThrow({ where: { id: future.attempt.id } })).resolves.toMatchObject({ processedAt: null });
  });

  it("never changes non-pending tickets", async () => {
    const past = new Date(Date.now() - 1_000);
    const cancelled = await ticketWithAttempt("approved", past, "cancelled");
    const refunded = await ticketWithAttempt("declined", past, "refunded");

    await expect(runGatewayCycle(db)).resolves.toEqual({ processed: 2, failed: 0 });

    await expect(statusOf(cancelled.ticket.id)).resolves.toBe("cancelled");
    await expect(statusOf(refunded.ticket.id)).resolves.toBe("refunded");
    const attempts = await db.paymentAttempt.findMany();
    expect(attempts.every((attempt) => attempt.processedAt !== null)).toBe(true);
  });

  it("skips attempts locked by another worker", async () => {
    const { ticket, attempt } = await ticketWithAttempt("approved", new Date(Date.now() - 1_000));
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const lockTaken = new Promise<void>((resolve) => (locked = resolve));
    const otherWorker = db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM payment_attempts WHERE id = ${attempt.id} FOR UPDATE`;
      locked();
      await held;
    });
    await lockTaken;

    await expect(runGatewayCycle(db)).resolves.toEqual({ processed: 0, failed: 0 });
    release();
    await otherWorker;

    await expect(statusOf(ticket.id)).resolves.toBe("pending");
  });

  it("retries after failure", async () => {
    const { ticket, attempt } = await ticketWithAttempt("approved", new Date(Date.now() - 1_000));
    jest.spyOn(transitions, "applyGatewayResult").mockRejectedValueOnce(new Error("database hiccup"));

    await expect(runGatewayCycle(db)).resolves.toEqual({ processed: 0, failed: 1 });
    await expect(db.paymentAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).resolves.toMatchObject({
      attempts: 1,
      lastError: "database hiccup",
      processedAt: null,
    });
    await expect(statusOf(ticket.id)).resolves.toBe("pending");

    await expect(runGatewayCycle(db)).resolves.toEqual({ processed: 1, failed: 0 });
    await expect(statusOf(ticket.id)).resolves.toBe("confirmed");
  });

  it("logs when the failure cannot be recorded", async () => {
    await ticketWithAttempt("approved", new Date(Date.now() - 1_000));
    jest.spyOn(transitions, "applyGatewayResult").mockRejectedValueOnce("boom");
    jest.spyOn(db.paymentAttempt, "update").mockRejectedValueOnce(new Error("still down"));

    await expect(runGatewayCycle(db)).resolves.toEqual({ processed: 0, failed: 1 });
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining("could not record payment attempt failure"));
  });

  it("processes overdue attempts after restart", async () => {
    const overdue = await ticketWithAttempt("approved", new Date(Date.now() - 45_000));

    expect(startGatewayWorker()).toBe(true);
    expect(startGatewayWorker()).toBe(false);

    await waitFor(async () => (await statusOf(overdue.ticket.id)) === "confirmed");
    const attempt = await db.paymentAttempt.findUniqueOrThrow({ where: { id: overdue.attempt.id } });
    expect(attempt.processedAt!.getTime()).toBeGreaterThan(attempt.respondAt.getTime());
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('"component":"gateway"'));
  });

  it("keeps running when a cycle fails", async () => {
    jest.spyOn(db, "$queryRaw").mockRejectedValue(new Error("connection lost"));

    startGatewayWorker();

    await waitFor(async () => jest.mocked(console.log).mock.calls.some(([line]) => String(line).includes("gateway cycle failed")));
  });

  it("transitions only pending tickets in batch", async () => {
    const pending = await seedTicket(eventId, "pending");
    const confirmed = await seedTicket(eventId, "confirmed");

    await expect(db.$transaction((tx) => transitionPendingTickets(tx, [pending.id, confirmed.id], "cancelled"))).resolves.toBe(1);
    await expect(db.$transaction((tx) => transitionPendingTickets(tx, [], "cancelled"))).resolves.toBe(0);
    await expect(statusOf(pending.id)).resolves.toBe("cancelled");
    await expect(statusOf(confirmed.id)).resolves.toBe("confirmed");
  });
});

async function waitFor(condition: () => Promise<boolean>, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("condition not met in time");
}
