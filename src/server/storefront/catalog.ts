import type { PrismaClient } from "@prisma/client";
import { getDb } from "@/server/db";
import { isEventId } from "@/server/events/event-id";
import { isEventOnSale } from "@/server/events/on-sale";
import { getSeatAvailability } from "@/server/tickets/seats";

export type OnSaleEvent = {
  id: string;
  name: string;
  startsAt: Date;
  venue: string;
  priceCents: number;
  capacity: number;
  available: number;
};

const ON_SALE_SELECT = { id: true, name: true, startsAt: true, venue: true, priceCents: true, capacity: true } as const;

type OnSaleEventRow = Omit<OnSaleEvent, "available">;

async function withAvailability(event: OnSaleEventRow, db: PrismaClient): Promise<OnSaleEvent> {
  const seats = await getSeatAvailability(event.id, db);
  return { ...event, available: seats?.available ?? 0 };
}

export async function listOnSaleEvents(db: PrismaClient = getDb()): Promise<OnSaleEvent[]> {
  const events = await db.event.findMany({
    where: { status: "published" },
    orderBy: [{ startsAt: "asc" }, { createdAt: "asc" }],
    select: ON_SALE_SELECT,
  });
  return Promise.all(events.map((event) => withAvailability(event, db)));
}

export async function findOnSaleEvent(eventId: string, db: PrismaClient = getDb()): Promise<OnSaleEvent | null> {
  if (!isEventId(eventId)) return null;
  const event = await db.event.findUnique({ where: { id: eventId }, select: { ...ON_SALE_SELECT, status: true } });
  if (!event || !isEventOnSale(event)) return null;
  const { id, name, startsAt, venue, priceCents, capacity } = event;
  return withAvailability({ id, name, startsAt, venue, priceCents, capacity }, db);
}

export function storefrontEventPath(eventId: string): string {
  return `/events/${encodeURIComponent(eventId)}`;
}
