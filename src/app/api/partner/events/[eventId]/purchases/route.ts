import { isEventId } from "@/server/events/event-id";
import { withPartnerAuth } from "@/server/partner/handler";
import { parsePurchaseBody } from "@/server/partner/purchase-body";
import { partnerError, partnerJson } from "@/server/partner/responses";
import { purchaseTicket } from "@/server/tickets/purchase";
import { isValidCardNumber, parseBuyerEmail } from "@/server/tickets/validation";

export const dynamic = "force-dynamic";

type PurchaseContext = { params: Promise<{ eventId: string }> };

export const POST = withPartnerAuth<PurchaseContext>("POST /api/partner/events/{eventId}/purchases", async (request, { params }) => {
  const { eventId: rawEventId } = await params;
  const eventId = isEventId(rawEventId) ? rawEventId : undefined;
  const parsed = await parsePurchaseBody(request);
  if (!parsed.ok) return { response: partnerError("invalid_request"), eventId };
  if (!eventId) {
    const wellFormed = isValidCardNumber(parsed.body.cardNumber) && parseBuyerEmail(parsed.body.buyerEmail) !== null;
    return { response: partnerError(wellFormed ? "event_not_available" : "invalid_request") };
  }

  const result = await purchaseTicket({
    eventId,
    channel: "partner",
    buyer: { email: parsed.body.buyerEmail },
    cardNumber: parsed.body.cardNumber,
  });
  if (!result.ok) return { response: partnerError(result.error), eventId };

  const { ticket } = result;
  return { response: partnerJson({ ticketId: ticket.id, code: ticket.code, status: ticket.status }, 202), eventId, ticketId: ticket.id };
});
