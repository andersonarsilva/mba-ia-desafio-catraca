import { getDb } from "@/server/db";
import * as occupancy from "@/server/events/occupancy";
import { createEvent, findOwnedEvent, listEventsByOrganizer, publishEvent, updateEvent } from "@/server/events/repository";
import type { EventData } from "@/server/events/validation";
import { resetToSeed, seedUserId } from "../../support/database";
import { seedTicket } from "../../support/tickets";

const DAY_MS = 24 * 60 * 60 * 1000;

function eventData(overrides: Partial<EventData> = {}): EventData {
  return { name: "Show", startsAt: new Date(Date.now() + 30 * DAY_MS), venue: "Teatro", capacity: 50, priceCents: 10000, ...overrides };
}

describe("event repository", () => {
  const db = getDb();
  let orgA: string;
  let orgB: string;

  beforeEach(async () => {
    await resetToSeed();
    orgA = await seedUserId("org.a@catraca.dev");
    orgB = await seedUserId("org.b@catraca.dev");
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("creates draft owned by organizer", async () => {
    const event = await createEvent(orgA, eventData());

    expect(event.id).toMatch(/^evt_[a-z2-7]{20}$/);
    expect(event).toMatchObject({ status: "draft", organizerId: orgA, priceCents: 10000, capacity: 50, publishedAt: null });
  });

  it("scopes reads by owner", async () => {
    const event = await createEvent(orgA, eventData());

    await expect(findOwnedEvent(orgA, event.id)).resolves.toMatchObject({ id: event.id });
    await expect(findOwnedEvent(orgB, event.id)).resolves.toBeNull();
    await expect(findOwnedEvent(orgA, "evt_inexistenteaaaaaaaaa")).resolves.toBeNull();
    await expect(findOwnedEvent(orgA, "not-an-id")).resolves.toBeNull();
  });

  it("lists only own events ordered by start", async () => {
    const later = await createEvent(orgA, eventData({ name: "Depois", startsAt: new Date(Date.now() + 60 * DAY_MS) }));
    const sooner = await createEvent(orgA, eventData({ name: "Antes", startsAt: new Date(Date.now() + 10 * DAY_MS) }));
    await createEvent(orgB, eventData({ name: "De B" }));

    const events = await listEventsByOrganizer(orgA);

    expect(events.map((event) => event.id)).toEqual([sooner.id, later.id]);
  });

  it("publishes only drafts", async () => {
    const event = await createEvent(orgA, eventData());

    const first = await publishEvent(orgA, event.id);
    expect(first).toMatchObject({ outcome: "published", event: { status: "published" } });
    const publishedAt = first.outcome === "published" ? first.event.publishedAt : null;
    expect(publishedAt).toBeInstanceOf(Date);

    await expect(publishEvent(orgA, event.id)).resolves.toEqual({ outcome: "not-draft" });
    const stored = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(stored.publishedAt).toEqual(publishedAt);
  });

  it("reports a cancelled event as cancelled when publishing", async () => {
    const event = await createEvent(orgA, eventData());
    await db.event.update({ where: { id: event.id }, data: { status: "cancelled", cancelledAt: new Date() } });

    await expect(publishEvent(orgA, event.id)).resolves.toEqual({ outcome: "cancelled" });
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toMatchObject({ status: "cancelled", publishedAt: null });
  });

  it("does not publish a foreign, missing or malformed event", async () => {
    const event = await createEvent(orgA, eventData());

    await expect(publishEvent(orgB, event.id)).resolves.toEqual({ outcome: "not-found" });
    await expect(publishEvent(orgA, "evt_inexistenteaaaaaaaaa")).resolves.toEqual({ outcome: "not-found" });
    await expect(publishEvent(orgA, "x")).resolves.toEqual({ outcome: "not-found" });
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toMatchObject({ status: "draft" });
  });

  it("updates an owned event, including the price of a published one", async () => {
    const event = await createEvent(orgA, eventData());
    await publishEvent(orgA, event.id);

    const result = await updateEvent(orgA, event.id, eventData({ name: "Novo", priceCents: 15000 }));

    expect(result).toMatchObject({ outcome: "updated", event: { name: "Novo", priceCents: 15000, status: "published" } });
  });

  it("locks the event row and asks for occupied seats inside the transaction", async () => {
    const event = await createEvent(orgA, eventData());
    const count = jest.spyOn(occupancy, "countOccupiedSeats");

    await updateEvent(orgA, event.id, eventData({ capacity: 10 }));

    expect(count).toHaveBeenCalledWith(expect.anything(), event.id);
    expect(count.mock.calls[0][0]).not.toBe(db);
  });

  it("rejects capacity below occupied seats", async () => {
    const event = await createEvent(orgA, eventData());
    jest.spyOn(occupancy, "countOccupiedSeats").mockResolvedValue(5);

    await expect(updateEvent(orgA, event.id, eventData({ capacity: 4 }))).resolves.toEqual({
      outcome: "capacity-below-occupied",
      occupied: 5,
    });
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toMatchObject({ capacity: 50 });
    await expect(updateEvent(orgA, event.id, eventData({ capacity: 5 }))).resolves.toMatchObject({ outcome: "updated" });
  });

  it("rejects editing a cancelled event", async () => {
    const event = await createEvent(orgA, eventData());
    await db.event.update({ where: { id: event.id }, data: { status: "cancelled", cancelledAt: new Date() } });

    await expect(updateEvent(orgA, event.id, eventData({ name: "Outro" }))).resolves.toEqual({ outcome: "cancelled" });
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toMatchObject({ name: "Show" });
  });

  it("rejects foreign update", async () => {
    const event = await createEvent(orgA, eventData());

    await expect(updateEvent(orgB, event.id, eventData({ name: "Invadido" }))).resolves.toEqual({ outcome: "not-found" });
    await expect(updateEvent(orgA, "malformed", eventData())).resolves.toEqual({ outcome: "not-found" });
    const stored = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(stored).toMatchObject({ name: "Show", updatedAt: event.updatedAt });
  });

  it("enforces the database checks", async () => {
    await expect(createEvent(orgA, eventData({ capacity: 0 }))).rejects.toThrow();
    await expect(createEvent(orgA, eventData({ priceCents: 0 }))).rejects.toThrow();
  });

  it("rejects capacity below real occupied seats and accepts equal", async () => {
    const event = await createEvent(orgA, eventData({ capacity: 5 }));
    await publishEvent(orgA, event.id);
    await seedTicket(event.id, "pending");
    await seedTicket(event.id, "pending");
    await seedTicket(event.id, "confirmed");
    await seedTicket(event.id, "declined");

    await expect(updateEvent(orgA, event.id, eventData({ capacity: 2 }))).resolves.toEqual({
      outcome: "capacity-below-occupied",
      occupied: 3,
    });
    await expect(db.event.findUniqueOrThrow({ where: { id: event.id } })).resolves.toMatchObject({ capacity: 5 });
    await expect(updateEvent(orgA, event.id, eventData({ capacity: 3 }))).resolves.toMatchObject({ outcome: "updated", event: { capacity: 3 } });
    await expect(updateEvent(orgA, event.id, eventData({ capacity: 8 }))).resolves.toMatchObject({ outcome: "updated", event: { capacity: 8 } });
  });
});
