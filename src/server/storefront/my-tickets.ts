import type { PrismaClient, TicketStatus } from "@prisma/client";
import { getDb } from "@/server/db";

export type BuyerTicket = {
  id: string;
  code: string;
  status: TicketStatus;
  createdAt: Date;
  event: { id: string; name: string; startsAt: Date };
};

export async function listTicketsForBuyer(userId: string, db: PrismaClient = getDb()): Promise<BuyerTicket[]> {
  return db.ticket.findMany({
    where: { buyerUserId: userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, code: true, status: true, createdAt: true, event: { select: { id: true, name: true, startsAt: true } } },
  });
}
