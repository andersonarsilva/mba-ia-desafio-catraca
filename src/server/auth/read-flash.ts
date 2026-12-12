import { headers } from "next/headers";
import { FLASH_HEADER, decodeFlash, type FormFlash } from "./form-flash";

const EMPTY_FLASH: FormFlash = { errors: {}, values: {} };

export async function readFormFlash(): Promise<FormFlash> {
  return decodeFlash((await headers()).get(FLASH_HEADER) ?? undefined) ?? EMPTY_FLASH;
}
