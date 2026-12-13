import type { Prisma, PrismaClient } from "@prisma/client";
import { cancelEvent } from "@/server/cancellation/cancel-event";
import { getDb } from "@/server/db";
import { runGatewayCycle } from "@/server/gateway/worker";
import { purchaseTicket } from "@/server/tickets/purchase";
import { getSeatAvailability } from "@/server/tickets/seats";
import { resetToSeed, seedUserId } from "../../support/database";
import { seedEvent } from "../../support/events";
import { seedTicket } from "../../support/tickets";

const RACE_ROUNDS = 10;

function failingOnRefund(db: PrismaClient): PrismaClient {
  const wrapTx = (tx: Prisma.TransactionClient): Prisma.TransactionClient => {
    const ticket = new Proxy(tx.ticket, {
      get(target, prop, receiver) {
        if (prop === "updateMany") {
          return async (args: Prisma.TicketUpdateManyArgs) => {
            if (args.where?.status === "confirmed") throw new Error("refund failed");
            return target.updateMany(args);
          };
        }
        const value: unknown = Reflect.get(target, prop, receiver);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    return new Proxy(tx, {
      get(target, prop, receiver) {
        if (prop === "ticket") return ticket;
        const value: unknown = Reflect.get(target, prop, receiver);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  };
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop === "$transaction") {
        return (callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: object) =>
          target.$transaction((tx) => callback(wrapTx(tx)), options);
      }
      const value: unknown = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

describe("cancelEvent", () => {
  const db = getDb();
  let orgA: string;
  let logSpy: jest.SpyInstance;

  async function statusOf(ticketId: string) {
    return (await db.ticket.findUniqueOrThrow({ where: { id: ticketId } })).status;
  }

  async function overdueAttempt(ticketId: string) {
    return db.paymentAttempt.create({ data: { ticketId, cardLast4: "0003", outcome: "approved", respondAt: new Date(Date.now() - 1_000) } });
  }

  beforeEach(async () => {
    await resetToSeed();
    orgA = await seedUserId("org.a@catraca.dev");
    logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("cancels published event and its tickets", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const confirmed = await seedTicket(event.id, "confirmed");
    const pending = await seedTicket(event.id, "pending");
    const declined = await seedTicket(event.id, "declined");

    const result = await cancelEvent(orgA, event.id);

    expect(result).toMatchObject({ outcome: "cancelled", refunded: 1, cancelled: 1 });
    const stored = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(stored.status).toBe("cancelled");
    expect(stored.cancelledAt).toBeInstanceOf(Date);
    await expect(statusOf(confirmed.id)).resolves.toBe("refunded");
    await expect(statusOf(pending.id)).resolves.toBe("cancelled");
    await expect(statusOf(declined.id)).resolves.toBe("declined");
    const logged = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0]));
    expect(logged).toEqual({ level: "info", component: "cancellation", msg: "event cancelled", eventId: event.id, refunded: 1, cancelled: 1 });
  });

  it("cancels published event without tickets", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");

    await expect(cancelEvent(orgA, event.id)).resolves.toMatchObject({ outcome: "cancelled", refunded: 0, cancelled: 0 });
  });

  it("rejects draft", async () => {
    const event = await seedEvent("org.a@catraca.dev", "draft");

    await expect(cancelEvent(orgA, event.id)).resolves.toEqual({ outcome: "not-published", status: "draft" });

    const stored = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(stored.status).toBe("draft");
    expect(stored.cancelledAt).toBeNull();
  });

  it("rejects already cancelled", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");
    await cancelEvent(orgA, event.id);
    const first = await db.event.findUniqueOrThrow({ where: { id: event.id } });

    await expect(cancelEvent(orgA, event.id)).resolves.toEqual({ outcome: "not-published", status: "cancelled" });

    const stored = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(stored.cancelledAt).toEqual(first.cancelledAt);
    await expect(statusOf(ticket.id)).resolves.toBe("refunded");
  });

  it("hides other organizers events", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");
    const orgB = await seedUserId("org.b@catraca.dev");

    await expect(cancelEvent(orgB, event.id)).resolves.toEqual({ outcome: "not-found" });
    await expect(cancelEvent(orgA, "evt_invalido")).resolves.toEqual({ outcome: "not-found" });

    const stored = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(stored.status).toBe("published");
    expect(stored.cancelledAt).toBeNull();
    await expect(statusOf(ticket.id)).resolves.toBe("confirmed");
  });

  it("rolls back on failure", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const confirmed = await seedTicket(event.id, "confirmed");
    const pending = await seedTicket(event.id, "pending");

    await expect(cancelEvent(orgA, event.id, failingOnRefund(db))).rejects.toThrow("refund failed");

    const stored = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(stored.status).toBe("published");
    expect(stored.cancelledAt).toBeNull();
    await expect(statusOf(confirmed.id)).resolves.toBe("confirmed");
    await expect(statusOf(pending.id)).resolves.toBe("pending");
  });

  it("late gateway response keeps cancelled", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "pending");
    const attempt = await db.paymentAttempt.create({
      data: { ticketId: ticket.id, cardLast4: "0003", outcome: "approved", respondAt: new Date(Date.now() + 60_000) },
    });
    await cancelEvent(orgA, event.id);

    await runGatewayCycle(db, new Date(Date.now() + 120_000));

    await expect(statusOf(ticket.id)).resolves.toBe("cancelled");
    const processed = await db.paymentAttempt.findUniqueOrThrow({ where: { id: attempt.id } });
    expect(processed.processedAt).toBeInstanceOf(Date);
  });

  it("never leaves confirmed ticket on cancelled event", async () => {
    for (let round = 1; round <= RACE_ROUNDS; round++) {
      const event = await seedEvent("org.a@catraca.dev", "published");
      const ticket = await seedTicket(event.id, "pending");
      await overdueAttempt(ticket.id);

      await Promise.all([runGatewayCycle(db), cancelEvent(orgA, event.id)]);

      const statuses = (await db.ticket.findMany({ where: { eventId: event.id } })).map((stored) => stored.status);
      expect(statuses).toHaveLength(1);
      expect(["refunded", "cancelled"]).toContain(statuses[0]);
      await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toMatchObject({ status: "cancelled" });
    }
  });

  it("purchase after cancel is not available", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    await cancelEvent(orgA, event.id);

    const result = await purchaseTicket({ eventId: event.id, channel: "partner", buyer: { email: "ana@example.com" }, cardNumber: "4000000000000001" });

    expect(result).toEqual({ ok: false, error: "event_not_available" });
    await expect(db.ticket.count({ where: { eventId: event.id } })).resolves.toBe(0);
  });

  it("seats are zero after cancel", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    await seedTicket(event.id, "confirmed");
    await seedTicket(event.id, "pending");
    await cancelEvent(orgA, event.id);

    await expect(getSeatAvailability(event.id)).resolves.toEqual({ capacity: 50, occupied: 0, available: 0 });
  });
});
