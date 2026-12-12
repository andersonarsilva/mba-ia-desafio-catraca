const TICKET_CODE_FORMAT = /^[A-Z0-9]{8}$/;

export function normalizeTicketCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isTicketCodeFormat(code: string): boolean {
  return TICKET_CODE_FORMAT.test(code);
}
