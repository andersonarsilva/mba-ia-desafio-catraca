import { POST } from "@/app/api/organizer/events/[id]/checkin/route";
import { getDb } from "@/server/db";
import { decodeFlash } from "@/server/auth/form-flash";
import { cookieValue, formPost } from "../../../../../../support/requests";
import { resetToSeed } from "../../../../../../support/database";
import { seedEvent, sessionFor } from "../../../../../../support/events";
import { seedTicket } from "../../../../../../support/tickets";

function checkIn(id: string, code: string, sessionToken?: string, origin?: string) {
  return POST(formPost(`/api/organizer/events/${id}/checkin`, { code }, { sessionToken, origin }), { params: Promise.resolve({ id }) });
}

function checkinFlash(response: Response) {
  return decodeFlash(cookieValue(response, "catraca_flash"))?.checkin;
}

describe("POST /api/organizer/events/[id]/checkin", () => {
  const db = getDb();
  let orgA: string;
  let logSpy: jest.SpyInstance;

  beforeEach(async () => {
    await resetToSeed();
    orgA = await sessionFor("org.a@catraca.dev");
    logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("admits a confirmed ticket and redirects to the event page with the result", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");

    const response = await checkIn(event.id, ` ${ticket.code.toLowerCase()} `, orgA);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`/organizer/events/${event.id}`);
    expect(response.headers.getSetCookie().join("\n")).toContain(`Path=/organizer/events/${event.id}`);
    expect(checkinFlash(response)).toEqual({ outcome: "admitted", message: "Entrada liberada", code: ticket.code });
    await expect(db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).resolves.toMatchObject({ status: "confirmed" });
    expect((await db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).checkedInAt).toBeInstanceOf(Date);
  });

  it.each([
    ["already used", "confirmed", true, "Ingresso já utilizado"],
    ["pending", "pending", false, "Ingresso não confirmado"],
    ["declined", "declined", false, "Ingresso não confirmado"],
  ] as const)("reports %s tickets", async (_label, status, checkedIn, message) => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, status, 10000, checkedIn ? { checkedInAt: new Date() } : {});

    const response = await checkIn(event.id, ticket.code, orgA);

    expect(response.status).toBe(303);
    expect(checkinFlash(response)?.message).toBe(message);
  });

  it("reports invalid, cancelled and missing codes", async () => {
    const event = await seedEvent("org.a@catraca.dev", "cancelled");
    const ticket = await seedTicket(event.id, "refunded");

    expect(checkinFlash(await checkIn(event.id, "ZZZZZZZZ", orgA))?.message).toBe("Ingresso inválido para este evento");
    expect(checkinFlash(await checkIn(event.id, ticket.code, orgA))?.message).toBe("Evento cancelado");
    expect(checkinFlash(await checkIn(event.id, "  ", orgA))).toEqual({ outcome: "missing_code", message: "Informe o código do ingresso", code: "" });
  });

  it("truncates the echoed code", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");

    const flash = checkinFlash(await checkIn(event.id, "x".repeat(40), orgA));

    expect(flash).toEqual({ outcome: "invalid_ticket", message: "Ingresso inválido para este evento", code: "X".repeat(16) });
  });

  it("answers 404 to another organizer, unknown and malformed ids without changing the ticket", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");
    const orgB = await sessionFor("org.b@catraca.dev");

    for (const [id, session] of [
      [event.id, orgB],
      ["evt_aaaaaaaaaaaaaaaaaaaa", orgA],
      ["nada", orgA],
    ] as const) {
      const response = await checkIn(id, ticket.code, session);
      expect(response.status).toBe(404);
      await expect(response.text()).resolves.toBe("Evento não encontrado");
    }
    await expect(db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).resolves.toMatchObject({ checkedInAt: null });
  });

  it("redirects visitors and participants", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");

    const visitor = await checkIn(event.id, ticket.code);
    const participant = await checkIn(event.id, ticket.code, await sessionFor("participante@catraca.dev"));

    expect(visitor.status).toBe(303);
    expect(visitor.headers.get("location")).toBe(`/login?next=${encodeURIComponent(`/organizer/events/${event.id}`)}`);
    expect(participant.status).toBe(303);
    expect(participant.headers.get("location")).toBe("/");
    await expect(db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).resolves.toMatchObject({ checkedInAt: null });
  });

  it("rejects cross-origin posts", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");

    const response = await checkIn(event.id, ticket.code, orgA, "https://evil.example");

    expect(response.status).toBe(403);
    await expect(db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).resolves.toMatchObject({ checkedInAt: null });
  });
});
