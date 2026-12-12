import { getDb } from "@/server/db";
import { countOccupiedSeats, getSeatAvailability } from "@/server/tickets/seats";
import { resetToSeed } from "../../support/database";
import { seedEvent } from "../../support/events";
import { seedTicket } from "../../support/tickets";

describe("seats", () => {
  const db = getDb();

  beforeEach(async () => {
    await resetToSeed();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("counts pending and confirmed tickets only", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    for (const status of ["pending", "confirmed", "declined", "cancelled", "refunded"] as const) {
      await seedTicket(event.id, status);
    }

    await expect(db.$transaction((tx) => countOccupiedSeats(tx, event.id))).resolves.toBe(2);
    await expect(getSeatAvailability(event.id)).resolves.toEqual({ capacity: 50, occupied: 2, available: 48 });
  });

  it("reports zero available seats on a cancelled event", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    await seedTicket(event.id, "confirmed");
    await db.event.update({ where: { id: event.id }, data: { status: "cancelled", cancelledAt: new Date() } });

    await expect(getSeatAvailability(event.id)).resolves.toEqual({ capacity: 50, occupied: 1, available: 0 });
  });

  it("never reports negative availability", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    await seedTicket(event.id, "confirmed");
    await seedTicket(event.id, "pending");
    await db.event.update({ where: { id: event.id }, data: { capacity: 1 } });

    await expect(getSeatAvailability(event.id)).resolves.toEqual({ capacity: 1, occupied: 2, available: 0 });
  });

  it("returns null for an unknown event", async () => {
    await expect(getSeatAvailability("evt_naoexiste00000000000")).resolves.toBeNull();
  });
});
