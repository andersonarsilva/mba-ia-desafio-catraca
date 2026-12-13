import { getDb } from "@/server/db";
import { getEventDashboard } from "@/server/dashboard/event-dashboard";
import { resetToSeed, seedUserId } from "../../support/database";
import { seedEvent } from "../../support/events";
import { seedTicket } from "../../support/tickets";

const ORG_A = "org.a@catraca.dev";
const ORG_B = "org.b@catraca.dev";

describe("getEventDashboard", () => {
  const db = getDb();
  let orgA: string;

  beforeEach(async () => {
    await resetToSeed();
    orgA = await seedUserId(ORG_A);
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("returns zeros for event without tickets", async () => {
    const event = await seedEvent(ORG_A, "published");

    await expect(getEventDashboard(orgA, event.id)).resolves.toEqual({
      confirmed: 0,
      pending: 0,
      checkedIn: 0,
      availableSeats: 50,
      revenueCents: 0,
      refunded: 0,
    });
  });

  it("counts each status once", async () => {
    const event = await seedEvent(ORG_A, "published");
    for (const status of ["confirmed", "confirmed", "pending", "declined", "cancelled", "refunded"] as const) {
      await seedTicket(event.id, status);
    }

    await expect(getEventDashboard(orgA, event.id)).resolves.toEqual({
      confirmed: 2,
      pending: 1,
      checkedIn: 0,
      availableSeats: 47,
      revenueCents: 20000,
      refunded: 1,
    });
  });

  it("counts both channels", async () => {
    const event = await seedEvent(ORG_A, "published");
    await seedTicket(event.id, "confirmed", 10000, { channel: "storefront", buyerUserId: await seedUserId("participante@catraca.dev") });
    await seedTicket(event.id, "confirmed", 10000, { channel: "partner" });

    const dashboard = await getEventDashboard(orgA, event.id);

    expect(dashboard?.confirmed).toBe(2);
    expect(dashboard?.revenueCents).toBe(20000);
  });

  it("revenue uses recorded price", async () => {
    const event = await seedEvent(ORG_A, "published");
    await db.event.update({ where: { id: event.id }, data: { priceCents: 15000 } });
    await seedTicket(event.id, "confirmed", 10000);
    await seedTicket(event.id, "confirmed", 15000);

    await expect(getEventDashboard(orgA, event.id)).resolves.toMatchObject({ revenueCents: 25000 });
  });

  it("revenue ignores non confirmed", async () => {
    const event = await seedEvent(ORG_A, "published");
    for (const status of ["refunded", "cancelled", "declined", "pending"] as const) {
      await seedTicket(event.id, status, 10000);
    }

    await expect(getEventDashboard(orgA, event.id)).resolves.toMatchObject({ revenueCents: 0, confirmed: 0 });
  });

  it("checked in counts only confirmed", async () => {
    const event = await seedEvent(ORG_A, "published");
    await seedTicket(event.id, "confirmed", 10000, { checkedInAt: new Date() });
    await seedTicket(event.id, "confirmed");
    await seedTicket(event.id, "refunded", 10000, { checkedInAt: new Date() });

    await expect(getEventDashboard(orgA, event.id)).resolves.toMatchObject({ checkedIn: 1, confirmed: 2, refunded: 1 });
  });

  it("available seats follow R05", async () => {
    const event = await seedEvent(ORG_A, "published");
    await db.event.update({ where: { id: event.id }, data: { capacity: 5 } });
    await seedTicket(event.id, "pending");
    await seedTicket(event.id, "confirmed");
    await seedTicket(event.id, "declined");

    await expect(getEventDashboard(orgA, event.id)).resolves.toMatchObject({ availableSeats: 3 });
  });

  it("cancelled event has zero seats", async () => {
    const event = await seedEvent(ORG_A, "cancelled");
    await seedTicket(event.id, "refunded");
    await seedTicket(event.id, "cancelled");

    await expect(getEventDashboard(orgA, event.id)).resolves.toEqual({
      confirmed: 0,
      pending: 0,
      checkedIn: 0,
      availableSeats: 0,
      revenueCents: 0,
      refunded: 1,
    });
  });

  it("returns null for other organizer", async () => {
    const event = await seedEvent(ORG_A, "published");
    await seedTicket(event.id, "confirmed");

    await expect(getEventDashboard(await seedUserId(ORG_B), event.id)).resolves.toBeNull();
  });

  it("returns null for malformed or missing id", async () => {
    await expect(getEventDashboard(orgA, "x")).resolves.toBeNull();
    await expect(getEventDashboard(orgA, "evt_naoexiste00000000000")).resolves.toBeNull();
  });
});
