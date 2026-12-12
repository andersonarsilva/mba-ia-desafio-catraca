import { POST } from "@/app/api/partner/events/[eventId]/purchases/route";
import { GET } from "@/app/api/partner/tickets/[ticketId]/route";
import { getDb } from "@/server/db";
import { purchaseTicket } from "@/server/tickets/purchase";
import { resetToSeed, seedUserId } from "../../../../../support/database";
import { seedEvent } from "../../../../../support/events";
import { WRONG_PARTNER_KEY, partnerRequest, purchaseBody } from "../../../../../support/partner";

function lookup(ticketId: string, key?: string | null) {
  return GET(partnerRequest("GET", `/api/partner/tickets/${ticketId}`, { key }), { params: Promise.resolve({ ticketId }) });
}

async function buyThroughApi(eventId: string, cardNumber = "4000000000000003"): Promise<{ ticketId: string; code: string }> {
  const response = await POST(partnerRequest("POST", `/api/partner/events/${eventId}/purchases`, { body: purchaseBody("ana@example.com", cardNumber) }), {
    params: Promise.resolve({ eventId }),
  });
  return response.json();
}

describe("GET /api/partner/tickets/[ticketId]", () => {
  const db = getDb();
  let log: jest.SpyInstance;
  let eventId: string;

  beforeEach(async () => {
    await resetToSeed();
    log = jest.spyOn(console, "log").mockImplementation(() => undefined);
    eventId = (await seedEvent("org.a@catraca.dev", "published")).id;
  });

  afterEach(() => {
    log.mockRestore();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("returns partner ticket", async () => {
    const { ticketId, code } = await buyThroughApi(eventId);

    const response = await lookup(ticketId);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json");
    const body = await response.json();
    expect(Object.keys(body)).toEqual(["ticketId", "code", "eventId", "status", "checkedIn"]);
    expect(body).toEqual({ ticketId, code, eventId, status: "pending", checkedIn: false });
  });

  it("returns storefront ticket", async () => {
    const userId = await seedUserId("participante@catraca.dev");
    const result = await purchaseTicket({
      eventId,
      channel: "storefront",
      buyer: { userId, email: "participante@catraca.dev" },
      cardNumber: "4000000000000001",
    });
    if (!result.ok) throw new Error(result.error);

    const body = await (await lookup(result.ticket.id)).json();

    expect(body).toEqual({ ticketId: result.ticket.id, code: result.ticket.code, eventId, status: "pending", checkedIn: false });
  });

  it("reflects check-in and final statuses", async () => {
    const checkedIn = await buyThroughApi(eventId, "4000000000000001");
    const refunded = await buyThroughApi(eventId, "4000000000000001");
    await db.ticket.update({ where: { id: checkedIn.ticketId }, data: { status: "confirmed", checkedInAt: new Date() } });
    await db.ticket.update({ where: { id: refunded.ticketId }, data: { status: "refunded" } });

    await expect((await lookup(checkedIn.ticketId)).json()).resolves.toMatchObject({ status: "confirmed", checkedIn: true });
    await expect((await lookup(refunded.ticketId)).json()).resolves.toMatchObject({ status: "refunded", checkedIn: false });
  });

  it.each(["tkt_naoexistenaoexistena", "qualquer-coisa"])("returns ticket_not_found for %p", async (ticketId) => {
    const response = await lookup(ticketId);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "ticket_not_found" });
  });

  it.each([null, "", WRONG_PARTNER_KEY])("requires api key (%p)", async (key) => {
    const { ticketId } = await buyThroughApi(eventId);

    const response = await lookup(ticketId, key);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "unauthorized" });
  });
});
