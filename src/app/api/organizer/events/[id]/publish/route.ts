import type { NextRequest } from "next/server";
import { forbidden, isSecureRequest, rejectsCrossOrigin } from "@/server/auth/http";
import { authorizeRoute } from "@/server/auth/route-guard";
import { publishEvent } from "@/server/events/repository";
import { eventNotFound, eventPagePath, seeOtherWithFlash } from "@/server/events/responses";
import { EVENT_MESSAGES } from "@/server/events/validation";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (rejectsCrossOrigin(request)) return forbidden();
  const { id } = await params;
  const pagePath = eventPagePath(id);
  const { user, denied } = await authorizeRoute(request, "organizer", pagePath);
  if (denied) return denied;

  const secure = isSecureRequest(request);
  const result = await publishEvent(user.id, id);
  switch (result.outcome) {
    case "not-found":
      return eventNotFound();
    case "not-draft":
      return seeOtherWithFlash(pagePath, { errors: { form: EVENT_MESSAGES.publishNotDraft } }, secure);
    case "cancelled":
      return seeOtherWithFlash(pagePath, { errors: { form: EVENT_MESSAGES.cancelledNotEditable } }, secure);
    case "published":
      return seeOtherWithFlash(pagePath, { notice: EVENT_MESSAGES.published }, secure);
  }
}
