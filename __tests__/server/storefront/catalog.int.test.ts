import { getDb } from "@/server/db";
import { findOnSaleEvent, listOnSaleEvents } from "@/server/storefront/catalog";
import { resetToSeed } from "../../support/database";
import { seedEvent } from "../../support/events";
import { generateEventId } from "@/server/events/event-id";
import { seedTicket } from "../../support/tickets";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("storefront catalog", () => {
  const db = getDb();

  beforeEach(async () => {
    await resetToSeed();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("lists only published events ordered by start", async () => {
    await seedEvent("org.a@catraca.dev", "draft");
    await seedEvent("org.a@catraca.dev", "cancelled");
    const later = await seedEvent("org.a@catraca.dev", "published");
    const sooner = await seedEvent("org.b@catraca.dev", "published");
    await db.event.update({ where: { id: later.id }, data: { startsAt: new Date(Date.now() + 40 * DAY_MS) } });

    const events = await listOnSaleEvents();

    expect(events.map((event) => event.id)).toEqual([sooner.id, later.id]);
    expect(events[0]).toEqual({
      id: sooner.id,
      name: sooner.name,
      startsAt: sooner.startsAt,
      venue: sooner.venue,
      priceCents: sooner.priceCents,
      capacity: sooner.capacity,
      available: sooner.capacity,
    });
  });

  it("includes available seats", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    for (const status of ["pending", "confirmed", "declined"] as const) await seedTicket(event.id, status);

    const [listed] = await listOnSaleEvents();

    expect(listed.available).toBe(event.capacity - 2);
  });

  it("reports zero when full", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    await db.event.update({ where: { id: event.id }, data: { capacity: 1 } });
    await seedTicket(event.id, "pending");

    const [listed] = await listOnSaleEvents();
    const found = await findOnSaleEvent(event.id);

    expect(listed.available).toBe(0);
    expect(found?.available).toBe(0);
  });

  it("finds on-sale event", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    await seedTicket(event.id, "confirmed");

    await expect(findOnSaleEvent(event.id)).resolves.toEqual({
      id: event.id,
      name: event.name,
      startsAt: event.startsAt,
      venue: event.venue,
      priceCents: event.priceCents,
      capacity: event.capacity,
      available: event.capacity - 1,
    });
  });

  it("returns null for unavailable", async () => {
    const draft = await seedEvent("org.a@catraca.dev", "draft");
    const cancelled = await seedEvent("org.a@catraca.dev", "cancelled");

    await expect(findOnSaleEvent(draft.id)).resolves.toBeNull();
    await expect(findOnSaleEvent(cancelled.id)).resolves.toBeNull();
    await expect(findOnSaleEvent(generateEventId())).resolves.toBeNull();
    await expect(findOnSaleEvent("nada")).resolves.toBeNull();
  });
});
