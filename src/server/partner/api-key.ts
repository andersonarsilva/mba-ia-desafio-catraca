import { createHash, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/config/env";

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function isValidPartnerKey(header: string | null, expected: string = getEnv().PARTNER_API_KEY): boolean {
  if (!header) return false;
  return timingSafeEqual(sha256(header), sha256(expected));
}
