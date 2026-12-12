import type { NextRequest } from "next/server";
import { forbidden, formField, isSecureRequest, readForm, rejectsCrossOrigin } from "@/server/auth/http";
import { authorizeRoute } from "@/server/auth/route-guard";
import { seeOtherWithFlash } from "@/server/events/responses";
import { STOREFRONT_MESSAGES, purchaseErrorFlash } from "@/server/storefront/messages";
import { storefrontEventPath } from "@/server/storefront/catalog";
import { purchaseTicket, type PurchaseError } from "@/server/tickets/purchase";

const MY_TICKETS_PATH = "/my-tickets";

function logPurchase(eventId: string, outcome: PurchaseError | "purchased"): void {
  console.log(JSON.stringify({ level: "info", component: "storefront", msg: "purchase", eventId, outcome }));
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (rejectsCrossOrigin(request)) return forbidden();
  const { id } = await params;
  const eventPath = storefrontEventPath(id);
  const { user, denied } = await authorizeRoute(request, "participant", eventPath);
  if (denied) return denied;

  const form = await readForm(request);
  const result = await purchaseTicket({
    eventId: id,
    channel: "storefront",
    buyer: { userId: user.id, email: user.email },
    cardNumber: formField(form, "cardNumber"),
  });

  const secure = isSecureRequest(request);
  if (!result.ok) {
    logPurchase(id, result.error);
    return seeOtherWithFlash(eventPath, purchaseErrorFlash(result.error), secure);
  }
  logPurchase(id, "purchased");
  return seeOtherWithFlash(MY_TICKETS_PATH, { notice: STOREFRONT_MESSAGES.purchased }, secure);
}
