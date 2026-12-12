import type { NextRequest } from "next/server";
import { forbidden, formField, isSecureRequest, readForm, rejectsCrossOrigin } from "@/server/auth/http";
import { authorizeRoute } from "@/server/auth/route-guard";
import { findOwnedEvent, updateEvent } from "@/server/events/repository";
import { eventNotFound, eventPagePath, seeOtherWithFlash } from "@/server/events/responses";
import { EVENT_MESSAGES, readEventFormValues, validateEventForm } from "@/server/events/validation";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (rejectsCrossOrigin(request)) return forbidden();
  const { id } = await params;
  const pagePath = eventPagePath(id);
  const { user, denied } = await authorizeRoute(request, "organizer", pagePath);
  if (denied) return denied;
  const event = await findOwnedEvent(user.id, id);
  if (!event) return eventNotFound();

  const secure = isSecureRequest(request);
  if (event.status === "cancelled") return seeOtherWithFlash(pagePath, { errors: { form: EVENT_MESSAGES.cancelledNotEditable } }, secure);
  const form = await readForm(request);
  const values = readEventFormValues((field) => formField(form, field));
  const parsed = validateEventForm(values);
  if (!parsed.success) return seeOtherWithFlash(pagePath, { errors: parsed.errors, values }, secure);

  const result = await updateEvent(user.id, id, parsed.data);
  switch (result.outcome) {
    case "not-found":
      return eventNotFound();
    case "cancelled":
      return seeOtherWithFlash(pagePath, { errors: { form: EVENT_MESSAGES.cancelledNotEditable }, values }, secure);
    case "capacity-below-occupied":
      return seeOtherWithFlash(pagePath, { errors: { capacity: EVENT_MESSAGES.capacityBelowOccupied(result.occupied) }, values }, secure);
    case "updated":
      return seeOtherWithFlash(pagePath, { notice: EVENT_MESSAGES.saved }, secure);
  }
}
