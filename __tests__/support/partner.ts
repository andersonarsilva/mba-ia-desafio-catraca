import { NextRequest } from "next/server";
import { APP_ORIGIN } from "./requests";

export const PARTNER_KEY = "catraca-partner-dev-key";
export const WRONG_PARTNER_KEY = "chave-errada-000000000";

type PartnerRequestOptions = { key?: string | null; body?: string };

export function partnerRequest(method: "GET" | "POST", path: string, options: PartnerRequestOptions = {}): NextRequest {
  const headers = new Headers();
  const key = options.key === undefined ? PARTNER_KEY : options.key;
  if (key !== null) headers.set("x-api-key", key);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new NextRequest(`${APP_ORIGIN}${path}`, { method, headers, body: options.body });
}

export function purchaseBody(buyerEmail = "ana@example.com", cardNumber = "4000000000000001"): string {
  return JSON.stringify({ buyerEmail, cardNumber });
}
