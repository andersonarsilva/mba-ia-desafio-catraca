import type { Prisma, PrismaClient } from "@prisma/client";
import { getDb } from "@/server/db";

export type TicketTransaction = Prisma.TransactionClient;

export type SeatAvailability = { capacity: number; occupied: number; available: number };

export async function countOccupiedSeats(tx: TicketTransaction | PrismaClient, eventId: string): Promise<number> {
  return tx.ticket.count({ where: { eventId, status: { in: ["pending", "confirmed"] } } });
}

export async function getSeatAvailability(eventId: string, db: PrismaClient = getDb()): Promise<SeatAvailability | null> {
  const event = await db.event.findUnique({ where: { id: eventId }, select: { capacity: true, status: true } });
  if (!event) return null;
  const occupied = await countOccupiedSeats(db, eventId);
  const available = event.status === "cancelled" ? 0 : Math.max(event.capacity - occupied, 0);
  return { capacity: event.capacity, occupied, available };
}
