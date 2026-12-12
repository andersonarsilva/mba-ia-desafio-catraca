import { GET } from "@/app/api/partner/events/route";
import { getDb } from "@/server/db";
import { resetToSeed } from "../../../../support/database";
import { seedEvent } from "../../../../support/events";
import { PARTNER_KEY, WRONG_PARTNER_KEY, partnerRequest } from "../../../../support/partner";
import { seedTicket } from "../../../../support/tickets";

type ListedEvent = { id: string; name: string; startsAt: string; priceCents: number; availableSeats: number };

const NO_CONTEXT = {};

async function list(key: string | null = PARTNER_KEY) {
  return GET(partnerRequest("GET", "/api/partner/events", { key }), NO_CONTEXT);
}

describe("GET /api/partner/events", () => {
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

  it.each([null, "", WRONG_PARTNER_KEY])("requires api key (%p)", async (key) => {
    const response = await list(key);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "unauthorized" });
  });

  it("returns an empty array when nothing is on sale", async () => {
    const response = await list();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual([]);
  });

  it("lists only published events", async () => {
    await seedEvent("org.a@catraca.dev", "draft");
    const published = await seedEvent("org.a@catraca.dev", "published");
    await seedEvent("org.a@catraca.dev", "cancelled");

    const body = (await (await list()).json()) as ListedEvent[];

    expect(body.map((event) => event.id)).toEqual([published.id]);
  });

  it("serializes the fixed shape", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    await db.event.update({ where: { id: event.id }, data: { startsAt: new Date("2026-12-06T00:00:00Z"), capacity: 4, name: "Jazz no Porão" } });

    const response = await list();

    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const [listed] = (await response.json()) as ListedEvent[];
    expect(Object.keys(listed)).toEqual(["id", "name", "startsAt", "priceCents", "availableSeats"]);
    expect(listed).toEqual({ id: event.id, name: "Jazz no Porão", startsAt: "2026-12-05T21:00:00-03:00", priceCents: 10000, availableSeats: 4 });
  });

  it("computes available seats", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    await db.event.update({ where: { id: event.id }, data: { capacity: 5 } });
    for (const status of ["pending", "confirmed", "declined", "cancelled"] as const) {
      await seedTicket(event.id, status);
    }

    const [listed] = (await (await list()).json()) as ListedEvent[];

    expect(listed.availableSeats).toBe(3);
  });

  it("orders events by start date", async () => {
    const later = await seedEvent("org.a@catraca.dev", "published");
    const sooner = await seedEvent("org.a@catraca.dev", "published");
    await db.event.update({ where: { id: sooner.id }, data: { startsAt: new Date(Date.now() + 86_400_000) } });

    const body = (await (await list()).json()) as ListedEvent[];

    expect(body.map((event) => event.id)).toEqual([sooner.id, later.id]);
  });
});
