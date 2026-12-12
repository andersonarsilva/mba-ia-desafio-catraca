import type { NextRequest } from "next/server";
import { forbidden, formField, isSecureRequest, readForm, rejectsCrossOrigin } from "@/server/auth/http";
import { authorizeRoute } from "@/server/auth/route-guard";
import { createEvent } from "@/server/events/repository";
import { NEW_EVENT_PATH, eventPagePath, seeOtherWithFlash } from "@/server/events/responses";
import { EVENT_MESSAGES, readEventFormValues, validateEventForm } from "@/server/events/validation";

export async function POST(request: NextRequest) {
  if (rejectsCrossOrigin(request)) return forbidden();
  const { user, denied } = await authorizeRoute(request, "organizer", NEW_EVENT_PATH);
  if (denied) return denied;

  const secure = isSecureRequest(request);
  const form = await readForm(request);
  const values = readEventFormValues((field) => formField(form, field));
  const parsed = validateEventForm(values);
  if (!parsed.success) return seeOtherWithFlash(NEW_EVENT_PATH, { errors: parsed.errors, values }, secure);

  const event = await createEvent(user.id, parsed.data);
  return seeOtherWithFlash(eventPagePath(event.id), { notice: EVENT_MESSAGES.saved }, secure);
}
