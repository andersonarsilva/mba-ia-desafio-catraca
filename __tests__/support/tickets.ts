import type { SalesChannel, TicketStatus } from "@prisma/client";
import { getDb } from "@/server/db";
import { generateTicketCode, generateTicketId } from "@/server/tickets/ids";

interface SeedTicketOptions {
  checkedInAt?: Date;
  channel?: SalesChannel;
  buyerUserId?: string;
}

export async function seedTicket(eventId: string, status: TicketStatus = "pending", priceCents = 10000, options: SeedTicketOptions = {}) {
  return getDb().ticket.create({
    data: {
      id: generateTicketId(),
      code: generateTicketCode(),
      eventId,
      status,
      priceCents,
      channel: options.channel ?? "partner",
      buyerUserId: options.buyerUserId ?? null,
      buyerEmail: "ana@example.com",
      checkedInAt: options.checkedInAt ?? null,
    },
  });
}
