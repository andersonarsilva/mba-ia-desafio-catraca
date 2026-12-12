import { NextResponse, type NextRequest } from "next/server";
import { isSameOrigin } from "./same-origin";

export function seeOther(location: string): NextResponse {
  return new NextResponse(null, { status: 303, headers: { Location: location } });
}

export function forbidden(): NextResponse {
  return new NextResponse(null, { status: 403 });
}

export function rejectsCrossOrigin(request: NextRequest): boolean {
  return !isSameOrigin(request.headers, request.url);
}

export function isSecureRequest(request: NextRequest): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  const forwardedProto = request.headers.get("x-forwarded-proto");
  return (forwardedProto ?? request.nextUrl.protocol.replace(":", "")) === "https";
}

export function formField(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export async function readForm(request: NextRequest): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    return new FormData();
  }
}
