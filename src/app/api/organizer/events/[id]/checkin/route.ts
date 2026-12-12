import type { NextRequest } from "next/server";
import { forbidden, formField, isSecureRequest, readForm, rejectsCrossOrigin } from "@/server/auth/http";
import { authorizeRoute } from "@/server/auth/route-guard";
import { checkInTicket } from "@/server/checkin/check-in";
import { eventNotFound, eventPagePath, seeOtherWithFlash } from "@/server/events/responses";

const MAX_ECHOED_CODE_LENGTH = 16;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (rejectsCrossOrigin(request)) return forbidden();
  const { id } = await params;
  const pagePath = eventPagePath(id);
  const { user, denied } = await authorizeRoute(request, "organizer", pagePath);
  if (denied) return denied;

  const form = await readForm(request);
  const result = await checkInTicket(user.id, id, formField(form, "code"));
  if (result.outcome === "event_not_found") return eventNotFound();

  const checkin = { outcome: result.outcome, message: result.message, code: result.code.slice(0, MAX_ECHOED_CODE_LENGTH) };
  return seeOtherWithFlash(pagePath, { checkin }, isSecureRequest(request));
}
