import type { PrismaClient } from "@prisma/client";
import { getEnv } from "@/config/env";
import { getDb } from "@/server/db";
import { utcToOffsetIso } from "@/server/events/local-datetime";
import { listSeatAvailability } from "@/server/tickets/seats";

export type PartnerEvent = { id: string; name: string; startsAt: string; priceCents: number; availableSeats: number };

export async function listEventsOnSale(db: PrismaClient = getDb()): Promise<PartnerEvent[]> {
  const events = await db.event.findMany({
    where: { status: "published" },
    orderBy: [{ startsAt: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, startsAt: true, priceCents: true },
  });
  const seats = await listSeatAvailability(
    events.map((event) => event.id),
    db,
  );
  const timeZone = getEnv().APP_TIMEZONE;
  return events.map((event) => ({
    id: event.id,
    name: event.name,
    startsAt: utcToOffsetIso(event.startsAt, timeZone),
    priceCents: event.priceCents,
    availableSeats: seats.get(event.id)?.available ?? 0,
  }));
}
