import type { NextRequest } from "next/server";
import { forbidden, formField, isSecureRequest, readForm, rejectsCrossOrigin, seeOther } from "@/server/auth/http";
import { authorizeRoute } from "@/server/auth/route-guard";
import { cancelEvent } from "@/server/cancellation/cancel-event";
import { CANCELLATION_MESSAGES } from "@/server/cancellation/messages";
import { findOwnedEvent } from "@/server/events/repository";
import { eventNotFound, eventPagePath, seeOtherWithFlash } from "@/server/events/responses";

const CONFIRMATION_VALUE = "yes";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (rejectsCrossOrigin(request)) return forbidden();
  const { id } = await params;
  const pagePath = eventPagePath(id);
  const { user, denied } = await authorizeRoute(request, "organizer", pagePath);
  if (denied) return denied;
  if (!(await findOwnedEvent(user.id, id))) return eventNotFound();

  const form = await readForm(request);
  if (formField(form, "confirm") !== CONFIRMATION_VALUE) return seeOther(`${pagePath}?cancelar=1`);

  const secure = isSecureRequest(request);
  const result = await cancelEvent(user.id, id);
  switch (result.outcome) {
    case "not-found":
      return eventNotFound();
    case "not-published":
      return seeOtherWithFlash(pagePath, { errors: { cancel: CANCELLATION_MESSAGES.onlyPublished } }, secure);
    case "cancelled":
      return seeOtherWithFlash(pagePath, { notice: CANCELLATION_MESSAGES.done(result.refunded, result.cancelled) }, secure);
  }
}
