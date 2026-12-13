import { z } from "zod";
import { CHECKIN_OUTCOMES } from "@/server/checkin/messages";
import type { CookieOptions } from "./session";

export const FLASH_COOKIE = "catraca_flash";
export const FLASH_TTL_SECONDS = 60;
export const FLASH_HEADER = "x-catraca-flash";

const flashSchema = z.object({
  errors: z.record(z.string(), z.string()),
  values: z.record(z.string(), z.string()).default({}),
  notice: z.string().optional(),
  checkin: z.object({ outcome: z.enum(CHECKIN_OUTCOMES), message: z.string(), code: z.string() }).optional(),
});

export type FormFlash = z.infer<typeof flashSchema>;

export function encodeFlash(flash: z.input<typeof flashSchema>): string {
  return Buffer.from(JSON.stringify(flash), "utf8").toString("base64url");
}

export function decodeFlash(raw: string | undefined): FormFlash | null {
  if (!raw) return null;
  try {
    const parsed = flashSchema.safeParse(JSON.parse(Buffer.from(raw, "base64url").toString("utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function flashCookieOptions(path: string, secure: boolean): CookieOptions {
  return { httpOnly: true, sameSite: "lax", path, maxAge: FLASH_TTL_SECONDS, secure };
}

export function clearedFlashCookieOptions(path: string, secure: boolean): CookieOptions {
  return { ...flashCookieOptions(path, secure), maxAge: 0 };
}
