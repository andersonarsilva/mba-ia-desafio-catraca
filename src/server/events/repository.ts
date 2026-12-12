import type { Event, EventStatus, PrismaClient } from "@prisma/client";
import { getDb } from "@/server/db";
import { generateEventId, isEventId } from "./event-id";
import { countOccupiedSeats } from "./occupancy";
import type { EventData } from "./validation";

export type UpdateEventResult =
  | { outcome: "updated"; event: Event }
  | { outcome: "not-found" }
  | { outcome: "cancelled" }
  | { outcome: "capacity-below-occupied"; occupied: number };

export type PublishEventResult =
  | { outcome: "published"; event: Event }
  | { outcome: "not-found" }
  | { outcome: "not-draft" }
  | { outcome: "cancelled" };

export async function listEventsByOrganizer(organizerId: string, db: PrismaClient = getDb()): Promise<Event[]> {
  return db.event.findMany({ where: { organizerId }, orderBy: [{ startsAt: "asc" }, { createdAt: "asc" }] });
}

export async function findOwnedEvent(organizerId: string, eventId: string, db: PrismaClient = getDb()): Promise<Event | null> {
  if (!isEventId(eventId)) return null;
  return db.event.findFirst({ where: { id: eventId, organizerId } });
}

export async function createEvent(organizerId: string, data: EventData, db: PrismaClient = getDb()): Promise<Event> {
  return db.event.create({ data: { id: generateEventId(), organizerId, ...data, status: "draft" } });
}

export async function updateEvent(
  organizerId: string,
  eventId: string,
  data: EventData,
  db: PrismaClient = getDb(),
): Promise<UpdateEventResult> {
  if (!isEventId(eventId)) return { outcome: "not-found" };
  return db.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<{ status: EventStatus }[]>`
      SELECT status FROM events WHERE id = ${eventId} AND organizer_id = ${organizerId} FOR UPDATE`;
    if (!locked) return { outcome: "not-found" };
    if (locked.status === "cancelled") return { outcome: "cancelled" };

    const occupied = await countOccupiedSeats(tx, eventId);
    if (data.capacity < occupied) return { outcome: "capacity-below-occupied", occupied };

    const event = await tx.event.update({ where: { id: eventId }, data });
    return { outcome: "updated", event };
  });
}

export async function publishEvent(organizerId: string, eventId: string, db: PrismaClient = getDb()): Promise<PublishEventResult> {
  if (!isEventId(eventId)) return { outcome: "not-found" };
  const { count } = await db.event.updateMany({
    where: { id: eventId, organizerId, status: "draft" },
    data: { status: "published", publishedAt: new Date() },
  });
  const event = await findOwnedEvent(organizerId, eventId, db);
  if (!event) return { outcome: "not-found" };
  if (count === 1) return { outcome: "published", event };
  return event.status === "cancelled" ? { outcome: "cancelled" } : { outcome: "not-draft" };
}
