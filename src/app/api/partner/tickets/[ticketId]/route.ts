import { withPartnerAuth } from "@/server/partner/handler";
import { partnerError, partnerJson } from "@/server/partner/responses";
import { findPartnerTicket } from "@/server/partner/tickets";

export const dynamic = "force-dynamic";

type TicketContext = { params: Promise<{ ticketId: string }> };

export const GET = withPartnerAuth<TicketContext>("GET /api/partner/tickets/{ticketId}", async (_request, { params }) => {
  const { ticketId } = await params;
  const ticket = await findPartnerTicket(ticketId);
  if (!ticket) return { response: partnerError("ticket_not_found") };
  return { response: partnerJson(ticket, 200), ticketId };
});
