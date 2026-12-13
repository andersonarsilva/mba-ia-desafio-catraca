import { randomBytes, randomInt } from "node:crypto";

const TICKET_ID_PREFIX = "tkt_";
const TICKET_ID_SUFFIX_LENGTH = 20;
const BASE32_ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
const TICKET_ID_PATTERN = new RegExp(`^${TICKET_ID_PREFIX}[${BASE32_ALPHABET}]{${TICKET_ID_SUFFIX_LENGTH}}$`);

const CODE_LENGTH = 8;
const CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export const TICKET_CODE_PATTERN = /^[A-Z0-9]{8}$/;

export function generateTicketId(): string {
  const suffix = Array.from(randomBytes(TICKET_ID_SUFFIX_LENGTH), (byte) => BASE32_ALPHABET[byte % BASE32_ALPHABET.length]).join("");
  return `${TICKET_ID_PREFIX}${suffix}`;
}

export function isTicketId(value: string): boolean {
  return TICKET_ID_PATTERN.test(value);
}

export function generateTicketCode(): string {
  return Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}
