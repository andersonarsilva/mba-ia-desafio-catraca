import { z } from "zod";
import { normalizeEmail } from "@/server/auth/email";

const CARD_NUMBER_PATTERN = /^\d{16}$/;
const MAX_EMAIL_LENGTH = 254;

const buyerEmailSchema = z.string().transform(normalizeEmail).pipe(z.email().max(MAX_EMAIL_LENGTH));

export function isValidCardNumber(cardNumber: unknown): cardNumber is string {
  return typeof cardNumber === "string" && CARD_NUMBER_PATTERN.test(cardNumber);
}

export function cardLast4(cardNumber: string): string {
  return cardNumber.slice(-4);
}

export function parseBuyerEmail(email: unknown): string | null {
  const result = buyerEmailSchema.safeParse(email);
  return result.success ? result.data : null;
}
