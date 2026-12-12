import { NextResponse } from "next/server";

export type PartnerErrorCode = "unauthorized" | "invalid_request" | "event_not_available" | "sold_out" | "ticket_not_found" | "internal_error";

export const PARTNER_ERROR_STATUS: Record<PartnerErrorCode, number> = {
  unauthorized: 401,
  invalid_request: 422,
  event_not_available: 404,
  sold_out: 409,
  ticket_not_found: 404,
  internal_error: 500,
};

const PARTNER_HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };

export function partnerJson(body: unknown, status: number): NextResponse {
  return new NextResponse(JSON.stringify(body), { status, headers: PARTNER_HEADERS });
}

export function partnerError(code: PartnerErrorCode): NextResponse {
  return partnerJson({ error: code }, PARTNER_ERROR_STATUS[code]);
}
