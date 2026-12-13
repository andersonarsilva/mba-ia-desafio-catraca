import { randomBytes } from "node:crypto";

const PREFIX = "evt_";
const SUFFIX_LENGTH = 20;
const BASE32_ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
const EVENT_ID_PATTERN = new RegExp(`^${PREFIX}[${BASE32_ALPHABET}]{${SUFFIX_LENGTH}}$`);

export function generateEventId(): string {
  const suffix = Array.from(randomBytes(SUFFIX_LENGTH), (byte) => BASE32_ALPHABET[byte % BASE32_ALPHABET.length]).join("");
  return `${PREFIX}${suffix}`;
}

export function isEventId(value: string): boolean {
  return EVENT_ID_PATTERN.test(value);
}
