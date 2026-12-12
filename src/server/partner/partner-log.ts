type PartnerLogEntry = {
  route: string;
  status: number;
  eventId?: string;
  ticketId?: string;
  errorName?: string;
};

export function logPartner(level: "info" | "error", entry: PartnerLogEntry): void {
  console.log(JSON.stringify({ level, component: "partner", ...entry }));
}
