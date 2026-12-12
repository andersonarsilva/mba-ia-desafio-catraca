import { POST } from "@/app/api/organizer/events/route";
import { getDb } from "@/server/db";
import { decodeFlash } from "@/server/auth/form-flash";
import { cookieValue, formPost, setCookieHeader } from "../../../../support/requests";
import { resetToSeed, seedUserId } from "../../../../support/database";
import { localInput, sessionFor, validEventFields } from "../../../../support/events";

describe("POST /api/organizer/events", () => {
  const db = getDb();
  let orgA: string;

  beforeEach(async () => {
    await resetToSeed();
    orgA = await sessionFor("org.a@catraca.dev");
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("creates a draft and redirects to the management page", async () => {
    const startsAt = "2099-03-10T20:00";
    const response = await POST(formPost("/api/organizer/events", validEventFields({ startsAt }), { sessionToken: orgA }));

    expect(response.status).toBe(303);
    const location = response.headers.get("location");
    expect(location).toMatch(/^\/organizer\/events\/evt_[a-z2-7]{20}$/);
    const event = await db.event.findUniqueOrThrow({ where: { id: location!.split("/").pop() } });
    expect(event).toMatchObject({
      status: "draft",
      organizerId: await seedUserId("org.a@catraca.dev"),
      priceCents: 10000,
      capacity: 50,
      startsAt: new Date("2099-03-10T23:00:00Z"),
    });
    expect(decodeFlash(cookieValue(response, "catraca_flash"))).toEqual({ errors: {}, values: {}, notice: "Evento salvo" });
    expect(setCookieHeader(response)).toContain(`Path=${location}`);
  });

  it.each([
    [{ startsAt: localInput(-1) }, { startsAt: "A data de início precisa estar no futuro" }],
    [{ capacity: "0" }, { capacity: "A lotação deve ser um número inteiro maior ou igual a 1" }],
    [{ capacity: "1.5" }, { capacity: "A lotação deve ser um número inteiro maior ou igual a 1" }],
    [{ price: "0" }, { price: "O preço deve ser maior que zero" }],
    [{ price: "-10" }, { price: "O preço deve ser maior que zero" }],
  ])("rejects invalid fields without saving (%#)", async (overrides, errors) => {
    const fields = validEventFields(overrides);

    const response = await POST(formPost("/api/organizer/events", fields, { sessionToken: orgA }));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/organizer/events/new");
    expect(setCookieHeader(response)).toContain("Path=/organizer/events/new");
    expect(decodeFlash(cookieValue(response, "catraca_flash"))).toEqual({ errors, values: fields });
    await expect(db.event.count()).resolves.toBe(0);
  });

  it("redirects visitors to login", async () => {
    const response = await POST(formPost("/api/organizer/events", validEventFields()));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/login?next=%2Forganizer%2Fevents%2Fnew");
    await expect(db.event.count()).resolves.toBe(0);
  });

  it("redirects participants home", async () => {
    const participant = await sessionFor("participante@catraca.dev");

    const response = await POST(formPost("/api/organizer/events", validEventFields(), { sessionToken: participant }));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/");
    await expect(db.event.count()).resolves.toBe(0);
  });

  it("rejects cross-origin posts", async () => {
    const response = await POST(
      formPost("/api/organizer/events", validEventFields(), { sessionToken: orgA, origin: "https://evil.example" }),
    );

    expect(response.status).toBe(403);
    await expect(db.event.count()).resolves.toBe(0);
  });
});
