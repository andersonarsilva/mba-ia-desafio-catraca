import { POST } from "@/app/api/organizer/events/[id]/cancel/route";
import { getDb } from "@/server/db";
import { decodeFlash } from "@/server/auth/form-flash";
import * as cancellation from "@/server/cancellation/cancel-event";
import { cookieValue, formPost } from "../../../../../../support/requests";
import { resetToSeed } from "../../../../../../support/database";
import { seedEvent, sessionFor } from "../../../../../../support/events";
import { seedTicket } from "../../../../../../support/tickets";

const CONFIRMED = { confirm: "yes" };

function cancel(id: string, fields: Record<string, string>, sessionToken?: string, origin?: string) {
  return POST(formPost(`/api/organizer/events/${id}/cancel`, fields, { sessionToken, origin }), { params: Promise.resolve({ id }) });
}

function flashOf(response: Response) {
  return decodeFlash(cookieValue(response, "catraca_flash"));
}

describe("POST /api/organizer/events/[id]/cancel", () => {
  const db = getDb();
  let orgA: string;
  let logSpy: jest.SpyInstance;

  async function expectUnchanged(eventId: string, ticketId: string, ticketStatus: string) {
    await expect(db.event.findUniqueOrThrow({ where: { id: eventId } })).resolves.toMatchObject({ status: "published", cancelledAt: null });
    await expect(db.ticket.findUniqueOrThrow({ where: { id: ticketId } })).resolves.toMatchObject({ status: ticketStatus });
  }

  beforeEach(async () => {
    await resetToSeed();
    orgA = await sessionFor("org.a@catraca.dev");
    logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    logSpy.mockRestore();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("cancels with notice", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const confirmed = await seedTicket(event.id, "confirmed");
    const pending = await seedTicket(event.id, "pending");

    const response = await cancel(event.id, CONFIRMED, orgA);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`/organizer/events/${event.id}`);
    expect(flashOf(response)).toEqual({ errors: {}, values: {}, notice: "Cancelamento concluído. Estornados: 1. Cancelados: 1." });
    const stored = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(stored.status).toBe("cancelled");
    expect(stored.cancelledAt).toBeInstanceOf(Date);
    await expect(db.ticket.findUniqueOrThrow({ where: { id: confirmed.id } })).resolves.toMatchObject({ status: "refunded" });
    await expect(db.ticket.findUniqueOrThrow({ where: { id: pending.id } })).resolves.toMatchObject({ status: "cancelled" });
  });

  it("requires confirmation", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "pending");

    for (const fields of [{}, { confirm: "no" }] as Record<string, string>[]) {
      const response = await cancel(event.id, fields, orgA);

      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(`/organizer/events/${event.id}?cancelar=1`);
      expect(cookieValue(response, "catraca_flash")).toBeUndefined();
    }
    await expectUnchanged(event.id, ticket.id, "pending");
  });

  it.each(["draft", "cancelled"] as const)("rejects %s with flash", async (status) => {
    const event = await seedEvent("org.a@catraca.dev", status);

    const response = await cancel(event.id, CONFIRMED, orgA);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`/organizer/events/${event.id}`);
    expect(flashOf(response)?.errors).toEqual({ cancel: "Só é possível cancelar um evento publicado" });
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toEqual(event);
  });

  it("returns not found for other organizer", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");

    const response = await cancel(event.id, CONFIRMED, await sessionFor("org.b@catraca.dev"));

    expect(response.status).toBe(404);
    await expect(response.text()).resolves.toBe("Evento não encontrado");
    await expectUnchanged(event.id, ticket.id, "confirmed");
  });

  it("returns not found for malformed id or a vanished event", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    jest.spyOn(cancellation, "cancelEvent").mockResolvedValueOnce({ outcome: "not-found" });

    expect((await cancel("nada", CONFIRMED, orgA)).status).toBe(404);
    expect((await cancel(event.id, CONFIRMED, orgA)).status).toBe(404);
  });

  it("redirects visitor and participant", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");

    const visitor = await cancel(event.id, CONFIRMED);
    const participant = await cancel(event.id, CONFIRMED, await sessionFor("participante@catraca.dev"));

    expect(visitor.status).toBe(303);
    expect(visitor.headers.get("location")).toBe(`/login?next=${encodeURIComponent(`/organizer/events/${event.id}`)}`);
    expect(participant.status).toBe(303);
    expect(participant.headers.get("location")).toBe("/");
    await expectUnchanged(event.id, ticket.id, "confirmed");
  });

  it("rejects cross origin", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const ticket = await seedTicket(event.id, "confirmed");

    const response = await cancel(event.id, CONFIRMED, orgA, "https://evil.example");

    expect(response.status).toBe(403);
    await expectUnchanged(event.id, ticket.id, "confirmed");
  });
});
