import { getDb } from "@/server/db";
import { computeAvailableSeats, countOccupiedSeats, getSeatAvailability, listSeatAvailability } from "@/server/tickets/seats";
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

  it("lists availability for several events with the same definition", async () => {
    const open = await seedEvent("org.a@catraca.dev", "published");
    const cancelled = await seedEvent("org.a@catraca.dev", "published");
    const empty = await seedEvent("org.a@catraca.dev", "published");
    for (const status of ["pending", "confirmed", "declined", "cancelled", "refunded"] as const) {
      await seedTicket(open.id, status);
    }
    await seedTicket(cancelled.id, "confirmed");
    await db.event.update({ where: { id: cancelled.id }, data: { status: "cancelled", cancelledAt: new Date() } });

    const seats = await listSeatAvailability([open.id, cancelled.id, empty.id, "evt_naoexistenaoexistena"]);

    expect(seats.get(open.id)).toEqual({ capacity: 50, occupied: 2, available: 48 });
    expect(seats.get(cancelled.id)).toEqual({ capacity: 50, occupied: 1, available: 0 });
    expect(seats.get(empty.id)).toEqual({ capacity: 50, occupied: 0, available: 50 });
    expect(seats.has("evt_naoexistenaoexistena")).toBe(false);
  });

  it("computes available seats from capacity and occupied seats", () => {
    expect(computeAvailableSeats({ capacity: 5, status: "published" }, 2)).toBe(3);
    expect(computeAvailableSeats({ capacity: 5, status: "cancelled" }, 0)).toBe(0);
    expect(computeAvailableSeats({ capacity: 1, status: "published" }, 3)).toBe(0);
  });

  it("returns an empty map for no events", async () => {
    await expect(listSeatAvailability([])).resolves.toEqual(new Map());
  });
});
