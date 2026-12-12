export interface OriginHeaders {
  get(name: string): string | null;
}

function hostOf(origin: string): string | null {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}

export function isSameOrigin(headers: OriginHeaders, requestUrl: string): boolean {
  const origin = headers.get("origin");
  if (!origin) return false;
  const expectedHost = headers.get("x-forwarded-host") ?? headers.get("host") ?? new URL(requestUrl).host;
  return hostOf(origin) === expectedHost;
}
