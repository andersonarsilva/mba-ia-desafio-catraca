import type { PaymentOutcome, TicketStatus } from "@prisma/client";
import type { TicketTransaction } from "./seats";

const STATUS_BY_OUTCOME: Record<PaymentOutcome, TicketStatus> = { approved: "confirmed", declined: "declined" };

export async function applyGatewayResult(tx: TicketTransaction, ticketId: string, outcome: PaymentOutcome): Promise<boolean> {
  const changed = await transitionPendingTickets(tx, [ticketId], STATUS_BY_OUTCOME[outcome]);
  return changed === 1;
}

export async function transitionPendingTickets(tx: TicketTransaction, ticketIds: string[], to: TicketStatus): Promise<number> {
  if (ticketIds.length === 0) return 0;
  const { count } = await tx.ticket.updateMany({ where: { id: { in: ticketIds }, status: "pending" }, data: { status: to } });
  return count;
}
