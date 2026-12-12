import type { PrismaClient } from "@prisma/client";
import { checkInTicket } from "@/server/checkin/check-in";
import { getDb } from "@/server/db";
import { resetToSeed, seedUserId } from "../../support/database";
import { seedEvent } from "../../support/events";
import { seedTicket } from "../../support/tickets";

function withUpdateHook(db: PrismaClient, beforeUpdate: () => Promise<void>): PrismaClient {
  const ticket = new Proxy(db.ticket, {
    get(target, prop, receiver) {
      if (prop === "updateMany") {
        return async (args: Parameters<PrismaClient["ticket"]["updateMany"]>[0]) => {
          await beforeUpdate();
          return target.updateMany(args);
        };
      }
      const value: unknown = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop === "ticket") return ticket;
      const value: unknown = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

describe("checkInTicket", () => {
  const db = getDb();
  let orgA: string;
  let logSpy: jest.SpyInstance;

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

  it("admits confirmed ticket once", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");

    const result = await checkInTicket(orgA, event.id, ticket.code);

    expect(result).toEqual({ outcome: "admitted", message: "Entrada liberada", code: ticket.code, ticketId: ticket.id });
    const stored = await db.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
    expect(stored.checkedInAt).toBeInstanceOf(Date);
    expect(stored.status).toBe("confirmed");
  });

  it("reports already used", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");
    await checkInTicket(orgA, event.id, ticket.code);
    const first = await db.ticket.findUniqueOrThrow({ where: { id: ticket.id } });

    const result = await checkInTicket(orgA, event.id, ticket.code);

    expect(result).toMatchObject({ outcome: "already_used", message: "Ingresso já utilizado" });
    const stored = await db.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
    expect(stored.checkedInAt).toEqual(first.checkedInAt);
    expect(stored.status).toBe("confirmed");
  });

  it.each(["pending", "declined"] as const)("reports not confirmed for %s", async (status) => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, status);

    const result = await checkInTicket(orgA, event.id, ticket.code);

    expect(result).toMatchObject({ outcome: "not_confirmed", message: "Ingresso não confirmado" });
    await expect(db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).resolves.toMatchObject({ status, checkedInAt: null });
  });

  it("reports invalid for unknown and foreign-event codes", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const other = await seedEvent("org.a@catraca.dev", "published");
    const foreign = await seedTicket(other.id, "confirmed");

    for (const code of ["ZZZZZZZZ", foreign.code, "K7Q2-9XA"]) {
      await expect(checkInTicket(orgA, event.id, code)).resolves.toMatchObject({
        outcome: "invalid_ticket",
        message: "Ingresso inválido para este evento",
      });
    }
    await expect(db.ticket.findUniqueOrThrow({ where: { id: foreign.id } })).resolves.toMatchObject({ checkedInAt: null });
  });

  it("reports cancelled before ticket state", async () => {
    const event = await seedEvent("org.a@catraca.dev", "cancelled");
    const tickets = [
      await seedTicket(event.id, "refunded"),
      await seedTicket(event.id, "cancelled"),
      await seedTicket(event.id, "confirmed", 10000, { checkedInAt: new Date() }),
    ];

    for (const ticket of tickets) {
      await expect(checkInTicket(orgA, event.id, ticket.code)).resolves.toMatchObject({ outcome: "event_cancelled", message: "Evento cancelado" });
    }
  });

  it("invalid wins over cancelled", async () => {
    const event = await seedEvent("org.a@catraca.dev", "cancelled");

    await expect(checkInTicket(orgA, event.id, "ZZZZZZZZ")).resolves.toMatchObject({ outcome: "invalid_ticket" });
  });

  it("normalizes input", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");

    await expect(checkInTicket(orgA, event.id, ` ${ticket.code.toLowerCase()} `)).resolves.toMatchObject({
      outcome: "admitted",
      code: ticket.code,
    });
  });

  it("rejects empty code without querying", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const findFirst = jest.spyOn(db.ticket, "findFirst");

    await expect(checkInTicket(orgA, event.id, "   ")).resolves.toEqual({
      outcome: "missing_code",
      message: "Informe o código do ingresso",
      code: "",
    });
    expect(findFirst).not.toHaveBeenCalled();
    findFirst.mockRestore();
  });

  it("scopes by organizer", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");
    const orgB = await seedUserId("org.b@catraca.dev");

    await expect(checkInTicket(orgB, event.id, ticket.code)).resolves.toEqual({ outcome: "event_not_found" });
    await expect(checkInTicket(orgA, "nada", ticket.code)).resolves.toEqual({ outcome: "event_not_found" });
    await expect(db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).resolves.toMatchObject({ checkedInAt: null });
  });

  it("admits exactly once under concurrency", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    for (let round = 0; round < 5; round++) {
      const ticket = await seedTicket(event.id, "confirmed");

      const results = await Promise.all(Array.from({ length: 10 }, () => checkInTicket(orgA, event.id, ticket.code)));

      const outcomes = results.map((result) => result.outcome);
      expect(outcomes.filter((outcome) => outcome === "admitted")).toHaveLength(1);
      expect(outcomes.filter((outcome) => outcome === "already_used")).toHaveLength(9);
    }
  });

  it("re-evaluates when status changed before update", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");
    const racing = withUpdateHook(db, async () => {
      await db.ticket.update({ where: { id: ticket.id }, data: { status: "refunded" } });
      await db.event.update({ where: { id: event.id }, data: { status: "cancelled", cancelledAt: new Date() } });
    });

    await expect(checkInTicket(orgA, event.id, ticket.code, racing)).resolves.toMatchObject({ outcome: "event_cancelled" });
    await expect(db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).resolves.toMatchObject({ checkedInAt: null, status: "refunded" });
  });

  it("re-evaluates as already used when another check-in won", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");
    const racing = withUpdateHook(db, async () => {
      await db.ticket.update({ where: { id: ticket.id }, data: { checkedInAt: new Date() } });
    });

    await expect(checkInTicket(orgA, event.id, ticket.code, racing)).resolves.toMatchObject({ outcome: "already_used" });
  });

  it("logs the outcome without the code", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");

    await checkInTicket(orgA, event.id, ticket.code);

    const line = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0])) as Record<string, unknown>;
    expect(line).toEqual({ level: "info", component: "checkin", msg: "check-in", eventId: event.id, ticketId: ticket.id, outcome: "admitted" });
    expect(String(logSpy.mock.calls.at(-1)?.[0])).not.toContain(ticket.code);
  });
});
