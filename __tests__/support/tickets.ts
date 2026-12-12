import type { TicketStatus } from "@prisma/client";
import { getDb } from "@/server/db";
import { generateTicketCode, generateTicketId } from "@/server/tickets/ids";

export async function seedTicket(eventId: string, status: TicketStatus = "pending", priceCents = 10000) {
  return getDb().ticket.create({
    data: {
      id: generateTicketId(),
      code: generateTicketCode(),
      eventId,
      status,
      priceCents,
      channel: "partner",
      buyerEmail: "ana@example.com",
    },
  });
}
