import { NextResponse, type NextRequest } from "next/server";
import { FLASH_COOKIE, FLASH_HEADER } from "@/server/auth/form-flash";
import { REQUEST_PATH_HEADER } from "@/server/auth/request-path";

const FORM_PAGES = new Set(["/login", "/signup", "/my-tickets"]);
const FORM_PAGE_PATTERNS = [/^\/organizer\/events\/[^/]+$/, /^\/events\/[^/]+$/];

function isFormPage(pathname: string): boolean {
  return FORM_PAGES.has(pathname) || FORM_PAGE_PATTERNS.some((pattern) => pattern.test(pathname));
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_PATH_HEADER, pathname);
  requestHeaders.delete(FLASH_HEADER);

  const flash = isFormPage(pathname) ? request.cookies.get(FLASH_COOKIE)?.value : undefined;
  if (flash) requestHeaders.set(FLASH_HEADER, flash);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  // The flash travels to the page in a request header so the cookie can be expired on this same response.
  if (flash) response.headers.append("Set-Cookie", `${FLASH_COOKIE}=; Path=${pathname}; Max-Age=0; HttpOnly; SameSite=Lax`);
  return response;
}

export const config = {
  matcher: ["/organizer/:path*", "/login", "/signup", "/events/:path*", "/my-tickets"],
};
