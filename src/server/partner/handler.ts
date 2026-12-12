import type { NextRequest, NextResponse } from "next/server";
import { isValidPartnerKey } from "./api-key";
import { logPartner } from "./partner-log";
import { partnerError } from "./responses";

export const PARTNER_KEY_HEADER = "x-api-key";

export type PartnerRouteResult = { response: NextResponse; eventId?: string; ticketId?: string };

type PartnerHandler<Context> = (request: NextRequest, context: Context) => Promise<PartnerRouteResult>;

export function withPartnerAuth<Context>(route: string, handler: PartnerHandler<Context>) {
  return async (request: NextRequest, context: Context): Promise<NextResponse> => {
    if (!isValidPartnerKey(request.headers.get(PARTNER_KEY_HEADER))) {
      logPartner("info", { route, status: 401 });
      return partnerError("unauthorized");
    }
    try {
      const { response, eventId, ticketId } = await handler(request, context);
      logPartner("info", { route, status: response.status, eventId, ticketId });
      return response;
    } catch (error) {
      const errorName = error instanceof Error ? error.name : typeof error;
      logPartner("error", { route, status: 500, errorName });
      return partnerError("internal_error");
    }
  };
}
