import { getDb } from "@/server/db";
import { purchaseTicket, TicketCodeExhaustedError, type PurchaseInput } from "@/server/tickets/purchase";
import * as ids from "@/server/tickets/ids";
import { resetToSeed, seedUserId } from "../../support/database";
import { seedEvent } from "../../support/events";

function partner(eventId: string, cardNumber = "4000000000000001"): PurchaseInput {
  return { eventId, channel: "partner", buyer: { email: "Ana@Example.com" }, cardNumber };
}

describe("purchaseTicket", () => {
  const db = getDb();

  beforeEach(async () => {
    await resetToSeed();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("creates pending ticket with price snapshot", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const before = Date.now();

    const result = await purchaseTicket(partner(event.id, "4000000000000003"));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ticket).toMatchObject({
      eventId: event.id,
      status: "pending",
      priceCents: 10000,
      channel: "partner",
      buyerEmail: "ana@example.com",
      buyerUserId: null,
      checkedInAt: null,
    });
    expect(result.ticket.id).toMatch(/^tkt_[a-z2-7]{20}$/);
    expect(result.ticket.code).toMatch(/^[A-Z0-9]{8}$/);
    const attempt = await db.paymentAttempt.findUniqueOrThrow({ where: { ticketId: result.ticket.id } });
    expect(attempt).toMatchObject({ cardLast4: "0003", outcome: "approved", processedAt: null, attempts: 0 });
    expect(attempt.respondAt.getTime() - before).toBeGreaterThanOrEqual(30_000);
  });

  it("records the participant on the storefront channel", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const userId = await seedUserId("participante@catraca.dev");

    const result = await purchaseTicket({
      eventId: event.id,
      channel: "storefront",
      buyer: { userId, email: "participante@catraca.dev" },
      cardNumber: "4000000000000002",
    });

    expect(result).toMatchObject({ ok: true, ticket: { channel: "storefront", buyerUserId: userId } });
  });

  it.each(["400000000000001", "40000000000000011", "4000abcd00000001"])("rejects invalid card %s before creating", async (card) => {
    const event = await seedEvent("org.a@catraca.dev", "published");

    await expect(purchaseTicket(partner(event.id, card))).resolves.toEqual({ ok: false, error: "invalid_request" });
    await expect(db.ticket.count()).resolves.toBe(0);
    await expect(db.paymentAttempt.count()).resolves.toBe(0);
  });

  it("rejects an invalid buyer before checking the event", async () => {
    await expect(purchaseTicket({ ...partner("evt_naoexiste00000000000"), buyer: { email: "x" } })).resolves.toEqual({
      ok: false,
      error: "invalid_request",
    });
    await expect(
      purchaseTicket({ ...partner("evt_naoexiste00000000000"), channel: "storefront", buyer: { email: "ana@example.com" } }),
    ).resolves.toEqual({ ok: false, error: "invalid_request" });
    await expect(purchaseTicket({ ...partner("evt_x"), eventId: 42 as unknown as string })).resolves.toEqual({
      ok: false,
      error: "invalid_request",
    });
  });

  it("rejects unavailable events", async () => {
    const draft = await seedEvent("org.a@catraca.dev", "draft");
    const cancelled = await seedEvent("org.a@catraca.dev", "cancelled");

    for (const eventId of ["evt_naoexiste00000000000", draft.id, cancelled.id]) {
      await expect(purchaseTicket(partner(eventId))).resolves.toEqual({ ok: false, error: "event_not_available" });
    }
    await expect(db.ticket.count()).resolves.toBe(0);
  });

  it("returns sold_out when full", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    await db.event.update({ where: { id: event.id }, data: { capacity: 1 } });
    await purchaseTicket(partner(event.id, "4000000000000003"));

    await expect(purchaseTicket(partner(event.id))).resolves.toEqual({ ok: false, error: "sold_out" });
    await expect(db.ticket.count({ where: { eventId: event.id } })).resolves.toBe(1);
  });

  it("frees the seat once the ticket is declined", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    await db.event.update({ where: { id: event.id }, data: { capacity: 1 } });
    const first = await purchaseTicket(partner(event.id, "4000000000000002"));
    if (!first.ok) throw new Error("expected purchase");
    await db.ticket.update({ where: { id: first.ticket.id }, data: { status: "declined" } });

    await expect(purchaseTicket(partner(event.id))).resolves.toMatchObject({ ok: true });
  });

  it("keeps old price after price change", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const first = await purchaseTicket(partner(event.id));
    await db.event.update({ where: { id: event.id }, data: { priceCents: 15000 } });
    const second = await purchaseTicket(partner(event.id));

    expect(first).toMatchObject({ ok: true, ticket: { priceCents: 10000 } });
    expect(second).toMatchObject({ ok: true, ticket: { priceCents: 15000 } });
    if (!first.ok) return;
    await expect(db.ticket.findUniqueOrThrow({ where: { id: first.ticket.id } })).resolves.toMatchObject({ priceCents: 10000 });
  });

  it("retries a colliding code and gives up after five attempts", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const code = jest.spyOn(ids, "generateTicketCode").mockReturnValue("AAAAAAAA");
    await purchaseTicket(partner(event.id));

    code.mockReturnValueOnce("AAAAAAAA").mockReturnValueOnce("BBBBBBBB");
    await expect(purchaseTicket(partner(event.id))).resolves.toMatchObject({ ok: true, ticket: { code: "BBBBBBBB" } });

    code.mockReturnValue("AAAAAAAA");
    await expect(purchaseTicket(partner(event.id))).rejects.toBeInstanceOf(TicketCodeExhaustedError);
    await expect(db.ticket.count()).resolves.toBe(2);
  });
});
