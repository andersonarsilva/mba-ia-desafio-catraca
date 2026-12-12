import { POST } from "@/app/api/organizer/events/[id]/route";
import { getDb } from "@/server/db";
import { decodeFlash } from "@/server/auth/form-flash";
import * as occupancy from "@/server/events/occupancy";
import * as repository from "@/server/events/repository";
import { cookieValue, formPost } from "../../../../../support/requests";
import { resetToSeed } from "../../../../../support/database";
import { localInput, seedEvent, sessionFor, validEventFields } from "../../../../../support/events";

function edit(id: string, fields: Record<string, string>, sessionToken?: string, origin?: string) {
  return POST(formPost(`/api/organizer/events/${id}`, fields, { sessionToken, origin }), { params: Promise.resolve({ id }) });
}

describe("POST /api/organizer/events/[id]", () => {
  const db = getDb();
  let orgA: string;

  beforeEach(async () => {
    await resetToSeed();
    orgA = await sessionFor("org.a@catraca.dev");
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("edits the price of a published event", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");

    const response = await edit(event.id, validEventFields({ price: "150,00" }), orgA);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`/organizer/events/${event.id}`);
    expect(decodeFlash(cookieValue(response, "catraca_flash"))?.notice).toBe("Evento salvo");
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toMatchObject({
      priceCents: 15000,
      status: "published",
    });
  });

  it.each([
    [{ startsAt: localInput(-1) }, { startsAt: "A data de início precisa estar no futuro" }],
    [{ capacity: "0" }, { capacity: "A lotação deve ser um número inteiro maior ou igual a 1" }],
    [{ price: "0,00" }, { price: "O preço deve ser maior que zero" }],
  ])("rejects invalid fields without changing the event (%#)", async (overrides, errors) => {
    const event = await seedEvent("org.a@catraca.dev");
    const fields = validEventFields(overrides);

    const response = await edit(event.id, fields, orgA);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`/organizer/events/${event.id}`);
    expect(decodeFlash(cookieValue(response, "catraca_flash"))).toEqual({ errors, values: fields });
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toEqual(event);
  });

  it("rejects editing a cancelled event", async () => {
    const event = await seedEvent("org.a@catraca.dev", "cancelled");

    const response = await edit(event.id, validEventFields({ name: "Outro" }), orgA);

    expect(response.headers.get("location")).toBe(`/organizer/events/${event.id}`);
    expect(decodeFlash(cookieValue(response, "catraca_flash"))?.errors).toEqual({ form: "Evento cancelado não pode ser alterado" });
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toEqual(event);
  });

  it("rejects editing a cancelled event before validating the fields", async () => {
    const event = await seedEvent("org.a@catraca.dev", "cancelled");

    const response = await edit(event.id, validEventFields({ capacity: "0", price: "0" }), orgA);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`/organizer/events/${event.id}`);
    expect(decodeFlash(cookieValue(response, "catraca_flash"))?.errors).toEqual({ form: "Evento cancelado não pode ser alterado" });
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toEqual(event);
  });

  it("rejects capacity below occupied seats", async () => {
    const event = await seedEvent("org.a@catraca.dev");
    jest.spyOn(occupancy, "countOccupiedSeats").mockResolvedValue(5);

    const response = await edit(event.id, validEventFields({ capacity: "4" }), orgA);

    expect(decodeFlash(cookieValue(response, "catraca_flash"))?.errors).toEqual({
      capacity: "A lotação não pode ser menor que as vagas ocupadas (5)",
    });
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toEqual(event);
  });

  it("answers 404 when the event disappears between the ownership check and the update", async () => {
    const event = await seedEvent("org.a@catraca.dev");
    jest.spyOn(repository, "updateEvent").mockResolvedValueOnce({ outcome: "not-found" });

    const response = await edit(event.id, validEventFields(), orgA);

    expect(response.status).toBe(404);
  });

  it.each(["evt_inexistenteaaaaaaaaa", "malformado"])("answers 404 for a missing or malformed id (%s)", async (id) => {
    const response = await edit(id, validEventFields(), orgA);

    expect(response.status).toBe(404);
    await expect(response.text()).resolves.toBe("Evento não encontrado");
  });

  it("answers 404 to another organizer without changing the event", async () => {
    const event = await seedEvent("org.a@catraca.dev");
    const orgB = await sessionFor("org.b@catraca.dev");

    const response = await edit(event.id, validEventFields({ name: "Invadido", price: "1" }), orgB);

    expect(response.status).toBe(404);
    await expect(response.text()).resolves.toBe("Evento não encontrado");
    expect(cookieValue(response, "catraca_flash")).toBeUndefined();
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toEqual(event);
  });

  it("redirects visitors and participants", async () => {
    const event = await seedEvent("org.a@catraca.dev");
    const participant = await sessionFor("participante@catraca.dev");

    const visitor = await edit(event.id, validEventFields());
    const asParticipant = await edit(event.id, validEventFields(), participant);

    expect(visitor.headers.get("location")).toBe(`/login?next=${encodeURIComponent(`/organizer/events/${event.id}`)}`);
    expect(asParticipant.headers.get("location")).toBe("/");
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toEqual(event);
  });

  it("rejects cross-origin posts", async () => {
    const event = await seedEvent("org.a@catraca.dev");

    const response = await edit(event.id, validEventFields({ name: "X" }), orgA, "https://evil.example");

    expect(response.status).toBe(403);
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toEqual(event);
  });
});
