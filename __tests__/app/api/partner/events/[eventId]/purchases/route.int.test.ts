import { POST } from "@/app/api/partner/events/[eventId]/purchases/route";
import { getDb } from "@/server/db";
import { resetToSeed } from "../../../../../../support/database";
import { seedEvent } from "../../../../../../support/events";
import { WRONG_PARTNER_KEY, partnerRequest, purchaseBody } from "../../../../../../support/partner";

const MISSING_EVENT = "evt_naoexistenaoexistena";

function purchase(eventId: string, body: string, key?: string | null) {
  return POST(partnerRequest("POST", `/api/partner/events/${eventId}/purchases`, { body, key }), {
    params: Promise.resolve({ eventId }),
  });
}

const INVALID_BODIES = [
  '{"cardNumber":"4000000000000001"}',
  '{"buyerEmail":"ana@example.com"}',
  '{"buyerEmail":"ana-example.com","cardNumber":"4000000000000001"}',
  '{"buyerEmail":"ana@example.com","cardNumber":"123"}',
  '{"buyerEmail":"ana@example.com","cardNumber":4000000000000001}',
  '{"buyerEmail":',
  "",
];

describe("POST /api/partner/events/[eventId]/purchases", () => {
  const db = getDb();
  let log: jest.SpyInstance;

  beforeEach(async () => {
    await resetToSeed();
    log = jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    log.mockRestore();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  async function publishedEvent(capacity = 3) {
    const event = await seedEvent("org.a@catraca.dev", "published");
    return db.event.update({ where: { id: event.id }, data: { capacity } });
  }

  it("creates pending partner ticket", async () => {
    const event = await publishedEvent();

    const response = await purchase(event.id, purchaseBody("Ana@Example.com ", "4000000000000003"));

    expect(response.status).toBe(202);
    expect(response.headers.get("content-type")).toBe("application/json");
    const body = await response.json();
    expect(Object.keys(body).sort()).toEqual(["code", "status", "ticketId"]);
    expect(body.ticketId).toMatch(/^tkt_/);
    expect(body.code).toMatch(/^[A-Z0-9]{8}$/);
    expect(body.status).toBe("pending");
    const stored = await db.ticket.findUniqueOrThrow({ where: { id: body.ticketId } });
    expect(stored).toMatchObject({ eventId: event.id, status: "pending", channel: "partner", buyerUserId: null, buyerEmail: "ana@example.com" });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/4000000000000003|ana@example\.com/i);
  });

  it.each([null, "", WRONG_PARTNER_KEY])("checks key before body (%p)", async (key) => {
    const draft = await seedEvent("org.a@catraca.dev", "draft");

    for (const eventId of [draft.id, MISSING_EVENT]) {
      const response = await purchase(eventId, '{"cardNumber":"123"}', key);
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ error: "unauthorized" });
    }
  });

  it.each(INVALID_BODIES)("rejects invalid body %p", async (body) => {
    const event = await publishedEvent(5);

    const response = await purchase(event.id, body);

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toEqual({ error: "invalid_request" });
    await expect(db.ticket.count({ where: { eventId: event.id } })).resolves.toBe(0);
  });

  it("rejects invalid bodies even for missing, draft or sold out events", async () => {
    const draft = await seedEvent("org.a@catraca.dev", "draft");
    const full = await publishedEvent(1);
    await purchase(full.id, purchaseBody("ana@example.com", "4000000000000003"));

    for (const eventId of [MISSING_EVENT, "id-malformado", draft.id, full.id]) {
      const response = await purchase(eventId, purchaseBody("ana@example.com", "123"));
      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toEqual({ error: "invalid_request" });
    }
    await expect(db.ticket.count()).resolves.toBe(1);
  });

  it("rejects unavailable events", async () => {
    const draft = await seedEvent("org.a@catraca.dev", "draft");
    const cancelled = await publishedEvent();
    await db.event.update({ where: { id: cancelled.id }, data: { status: "cancelled", cancelledAt: new Date() } });

    for (const eventId of [MISSING_EVENT, "id-malformado", draft.id, cancelled.id]) {
      const response = await purchase(eventId, purchaseBody("caio@example.com"));
      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toEqual({ error: "event_not_available" });
    }
    await expect(db.ticket.count()).resolves.toBe(0);
  });

  it("prefers not available over sold out", async () => {
    const event = await publishedEvent(1);
    await purchase(event.id, purchaseBody("ana@example.com", "4000000000000003"));
    await db.event.update({ where: { id: event.id }, data: { status: "cancelled", cancelledAt: new Date() } });

    const response = await purchase(event.id, purchaseBody("bia@example.com"));

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "event_not_available" });
    await expect(db.ticket.count({ where: { eventId: event.id } })).resolves.toBe(1);
  });

  it("returns sold_out when full", async () => {
    const event = await publishedEvent(1);
    await purchase(event.id, purchaseBody("ana@example.com", "4000000000000003"));

    const response = await purchase(event.id, purchaseBody("dani@example.com"));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ error: "sold_out" });
    await expect(db.ticket.count({ where: { eventId: event.id } })).resolves.toBe(1);
  });
});
