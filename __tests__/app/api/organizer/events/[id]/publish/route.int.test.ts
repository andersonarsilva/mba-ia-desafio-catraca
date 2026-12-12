import { POST } from "@/app/api/organizer/events/[id]/publish/route";
import { getDb } from "@/server/db";
import { decodeFlash } from "@/server/auth/form-flash";
import { cookieValue, formPost } from "../../../../../../support/requests";
import { resetToSeed } from "../../../../../../support/database";
import { seedEvent, sessionFor } from "../../../../../../support/events";

function publish(id: string, sessionToken?: string, origin?: string) {
  return POST(formPost(`/api/organizer/events/${id}/publish`, {}, { sessionToken, origin }), { params: Promise.resolve({ id }) });
}

describe("POST /api/organizer/events/[id]/publish", () => {
  const db = getDb();
  let orgA: string;

  beforeEach(async () => {
    await resetToSeed();
    orgA = await sessionFor("org.a@catraca.dev");
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("publishes a draft", async () => {
    const event = await seedEvent("org.a@catraca.dev");

    const response = await publish(event.id, orgA);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`/organizer/events/${event.id}`);
    expect(decodeFlash(cookieValue(response, "catraca_flash"))?.notice).toBe("Evento publicado");
    const stored = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(stored.status).toBe("published");
    expect(stored.publishedAt).toBeInstanceOf(Date);
  });

  it.each([
    ["published", "Só é possível publicar um rascunho"],
    ["cancelled", "Evento cancelado não pode ser alterado"],
  ] as const)("does not publish a %s event again", async (status, message) => {
    const event = await seedEvent("org.a@catraca.dev", status);

    const response = await publish(event.id, orgA);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`/organizer/events/${event.id}`);
    expect(decodeFlash(cookieValue(response, "catraca_flash"))?.errors).toEqual({ form: message });
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toEqual(event);
  });

  it("answers 404 to another organizer without changing the event", async () => {
    const event = await seedEvent("org.a@catraca.dev");

    const response = await publish(event.id, await sessionFor("org.b@catraca.dev"));

    expect(response.status).toBe(404);
    await expect(response.text()).resolves.toBe("Evento não encontrado");
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toEqual(event);
  });

  it("answers 404 for a malformed id", async () => {
    const response = await publish("nada", orgA);
    expect(response.status).toBe(404);
  });

  it("redirects visitors and participants", async () => {
    const event = await seedEvent("org.a@catraca.dev");

    const visitor = await publish(event.id);
    const participant = await publish(event.id, await sessionFor("participante@catraca.dev"));

    expect(visitor.status).toBe(303);
    expect(visitor.headers.get("location")).toMatch(/^\/login\?next=/);
    expect(participant.headers.get("location")).toBe("/");
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toMatchObject({ status: "draft" });
  });

  it("rejects cross-origin posts", async () => {
    const event = await seedEvent("org.a@catraca.dev");

    const response = await publish(event.id, orgA, "https://evil.example");

    expect(response.status).toBe(403);
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toMatchObject({ status: "draft" });
  });
});
