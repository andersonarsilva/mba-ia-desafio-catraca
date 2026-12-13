import { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/server/auth/session";

export const APP_ORIGIN = "http://localhost:3020";

interface FormPostOptions {
  origin?: string | null;
  sessionToken?: string;
}

export function formPost(path: string, fields: Record<string, string> = {}, options: FormPostOptions = {}): NextRequest {
  const headers = new Headers({ "content-type": "application/x-www-form-urlencoded" });
  const origin = options.origin === undefined ? APP_ORIGIN : options.origin;
  if (origin) headers.set("origin", origin);
  if (options.sessionToken) headers.set("cookie", `${SESSION_COOKIE}=${options.sessionToken}`);
  return new NextRequest(`${APP_ORIGIN}${path}`, { method: "POST", headers, body: new URLSearchParams(fields).toString() });
}

export function setCookieHeader(response: Response): string {
  return response.headers.getSetCookie().join("\n");
}

export function cookieValue(response: Response, name: string): string | undefined {
  const line = response.headers.getSetCookie().find((cookie) => cookie.startsWith(`${name}=`));
  return line?.slice(name.length + 1).split(";")[0];
}
