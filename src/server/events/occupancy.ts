import type { Prisma } from "@prisma/client";

export type EventTransaction = Prisma.TransactionClient;

/** Placeholder until F04 introduces tickets; F04 replaces it with the real count of pending and confirmed seats. */
export async function countOccupiedSeats(tx: EventTransaction, eventId: string): Promise<number> {
  void tx;
  void eventId;
  return 0;
}
