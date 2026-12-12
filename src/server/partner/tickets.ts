import type { PrismaClient, TicketStatus } from "@prisma/client";
import { getDb } from "@/server/db";
import { isTicketId } from "@/server/tickets/ids";

export type PartnerTicket = { ticketId: string; code: string; eventId: string; status: TicketStatus; checkedIn: boolean };

export async function findPartnerTicket(ticketId: string, db: PrismaClient = getDb()): Promise<PartnerTicket | null> {
  if (!isTicketId(ticketId)) return null;
  const ticket = await db.ticket.findUnique({
    where: { id: ticketId },
    select: { id: true, code: true, eventId: true, status: true, checkedInAt: true },
  });
  if (!ticket) return null;
  return { ticketId: ticket.id, code: ticket.code, eventId: ticket.eventId, status: ticket.status, checkedIn: ticket.checkedInAt !== null };
}
