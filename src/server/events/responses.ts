import { NextResponse } from "next/server";
import { FLASH_COOKIE, encodeFlash, flashCookieOptions, type FormFlash } from "@/server/auth/form-flash";
import { seeOther } from "@/server/auth/http";
import { EVENT_MESSAGES } from "./validation";

export const NEW_EVENT_PATH = "/organizer/events/new";

export function eventPagePath(eventId: string): string {
  return `/organizer/events/${encodeURIComponent(eventId)}`;
}

export function eventNotFound(): NextResponse {
  return new NextResponse(EVENT_MESSAGES.notFound, { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export function seeOtherWithFlash(path: string, flash: Partial<FormFlash>, secure: boolean): NextResponse {
  const response = seeOther(path);
  response.cookies.set(FLASH_COOKIE, encodeFlash({ errors: {}, ...flash }), flashCookieOptions(path, secure));
  return response;
}
