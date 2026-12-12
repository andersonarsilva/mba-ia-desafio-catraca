import type { Prisma } from "@prisma/client";
import { countOccupiedSeats as countTicketSeats } from "@/server/tickets/seats";

export type EventTransaction = Prisma.TransactionClient;

export async function countOccupiedSeats(tx: EventTransaction, eventId: string): Promise<number> {
  return countTicketSeats(tx, eventId);
}
