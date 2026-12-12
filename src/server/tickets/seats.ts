import type { Prisma, PrismaClient, TicketStatus } from "@prisma/client";
import { getDb } from "@/server/db";

export type TicketTransaction = Prisma.TransactionClient;

export type SeatAvailability = { capacity: number; occupied: number; available: number };

const SEAT_OCCUPYING_STATUSES: TicketStatus[] = ["pending", "confirmed"];

export function computeAvailableSeats(event: { capacity: number; status: string }, occupied: number): number {
  return event.status === "cancelled" ? 0 : Math.max(event.capacity - occupied, 0);
}

export async function countOccupiedSeats(tx: TicketTransaction | PrismaClient, eventId: string): Promise<number> {
  return tx.ticket.count({ where: { eventId, status: { in: SEAT_OCCUPYING_STATUSES } } });
}

export async function getSeatAvailability(eventId: string, db: PrismaClient = getDb()): Promise<SeatAvailability | null> {
  const event = await db.event.findUnique({ where: { id: eventId }, select: { capacity: true, status: true } });
  if (!event) return null;
  const occupied = await countOccupiedSeats(db, eventId);
  return { capacity: event.capacity, occupied, available: computeAvailableSeats(event, occupied) };
}

export async function listSeatAvailability(eventIds: string[], db: PrismaClient = getDb()): Promise<Map<string, SeatAvailability>> {
  if (eventIds.length === 0) return new Map();
  const [events, occupiedByEvent] = await Promise.all([
    db.event.findMany({ where: { id: { in: eventIds } }, select: { id: true, capacity: true, status: true } }),
    db.ticket.groupBy({ by: ["eventId"], where: { eventId: { in: eventIds }, status: { in: SEAT_OCCUPYING_STATUSES } }, _count: { _all: true } }),
  ]);
  const occupiedCounts = new Map(occupiedByEvent.map((row) => [row.eventId, row._count._all]));
  return new Map(
    events.map((event) => {
      const occupied = occupiedCounts.get(event.id) ?? 0;
      return [event.id, { capacity: event.capacity, occupied, available: computeAvailableSeats(event, occupied) }];
    }),
  );
}
