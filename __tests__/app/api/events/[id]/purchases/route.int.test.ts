import { POST } from "@/app/api/events/[id]/purchases/route";
import { getDb } from "@/server/db";
import { decodeFlash } from "@/server/auth/form-flash";
import { cookieValue, formPost } from "../../../../../support/requests";
import { resetToSeed, seedUserId } from "../../../../../support/database";
import { seedEvent, sessionFor } from "../../../../../support/events";
import { seedTicket } from "../../../../../support/tickets";

function purchase(id: string, cardNumber: string, sessionToken?: string, origin?: string) {
  return POST(formPost(`/api/events/${id}/purchases`, { cardNumber }, { sessionToken, origin }), { params: Promise.resolve({ id }) });
}

describe("POST /api/events/[id]/purchases", () => {
  const db = getDb();
  let participant: string;
  let logSpy: jest.SpyInstance;

  beforeEach(async () => {
    await resetToSeed();
    participant = await sessionFor("participante@catraca.dev");
    logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("creates storefront ticket and redirects to my tickets", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");

    const response = await purchase(event.id, "4000000000000001", participant);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/my-tickets");
    expect(decodeFlash(cookieValue(response, "catraca_flash"))?.notice).toBe(
      "Compra registrada. Recarregue a página para acompanhar o pagamento.",
    );
    const tickets = await db.ticket.findMany({ where: { eventId: event.id } });
    expect(tickets).toHaveLength(1);
    expect(tickets[0]).toMatchObject({
      status: "pending",
      channel: "storefront",
      buyerUserId: await seedUserId("participante@catraca.dev"),
      buyerEmail: "participante@catraca.dev",
    });
    const logged = logSpy.mock.calls.map(([line]) => String(line)).join("\n");
    expect(logged).toContain('"component":"storefront"');
    expect(logged).not.toContain("4000000000000001");
  });

  it.each(["123", "400000000000001"])("rejects invalid card without ticket (%s)", async (cardNumber) => {
    const event = await seedEvent("org.a@catraca.dev", "published");

    const response = await purchase(event.id, cardNumber, participant);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`/events/${event.id}`);
    expect(decodeFlash(cookieValue(response, "catraca_flash"))).toEqual({
      errors: { cardNumber: "Informe um número de cartão com 16 dígitos" },
      values: {},
    });
    await expect(db.ticket.count({ where: { eventId: event.id } })).resolves.toBe(0);
  });

  it("reports sold out", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    await db.event.update({ where: { id: event.id }, data: { capacity: 1 } });
    await seedTicket(event.id, "pending");

    const response = await purchase(event.id, "4000000000000001", participant);

    expect(response.headers.get("location")).toBe(`/events/${event.id}`);
    expect(decodeFlash(cookieValue(response, "catraca_flash"))?.errors).toEqual({ form: "Ingressos esgotados" });
    await expect(db.ticket.count({ where: { eventId: event.id } })).resolves.toBe(1);
  });

  it("reports unavailable event", async () => {
    const event = await seedEvent("org.a@catraca.dev", "cancelled");

    const response = await purchase(event.id, "4000000000000001", participant);

    expect(response.headers.get("location")).toBe(`/events/${event.id}`);
    expect(decodeFlash(cookieValue(response, "catraca_flash"))?.errors).toEqual({ form: "Este evento não está mais à venda" });
    await expect(db.ticket.count({ where: { eventId: event.id } })).resolves.toBe(0);
  });

  it("redirects visitor to login with next", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");

    const response = await purchase(event.id, "4000000000000001");

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`/login?next=%2Fevents%2F${event.id}`);
    await expect(db.ticket.count({ where: { eventId: event.id } })).resolves.toBe(0);
  });

  it("redirects organizer", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");

    const response = await purchase(event.id, "4000000000000001", await sessionFor("org.a@catraca.dev"));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/organizer");
    await expect(db.ticket.count({ where: { eventId: event.id } })).resolves.toBe(0);
  });

  it("rejects cross origin", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");

    const response = await purchase(event.id, "4000000000000001", participant, "https://evil.example");

    expect(response.status).toBe(403);
    await expect(db.ticket.count({ where: { eventId: event.id } })).resolves.toBe(0);
  });
});
