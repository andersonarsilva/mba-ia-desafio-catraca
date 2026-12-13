import type { Event, PrismaClient, Ticket } from "@prisma/client";
import { getDb } from "@/server/db";
import { findOwnedEvent } from "@/server/events/repository";
import { isTicketCodeFormat, normalizeTicketCode } from "./code";
import { CHECKIN_MESSAGES, type CheckInOutcome } from "./messages";

export type CheckInResult =
  | { outcome: "event_not_found" }
  | { outcome: CheckInOutcome; message: string; code: string; ticketId?: string };

type TicketState = Pick<Ticket, "id" | "status" | "checkedInAt">;
type EventState = Pick<Event, "id" | "status">;

function classify(event: EventState, ticket: TicketState): CheckInOutcome {
  if (event.status === "cancelled") return "event_cancelled";
  if (ticket.status !== "confirmed") return "not_confirmed";
  if (ticket.checkedInAt) return "already_used";
  return "admitted";
}

function findEventTicket(db: PrismaClient, eventId: string, code: string): Promise<TicketState | null> {
  return db.ticket.findFirst({ where: { code, eventId }, select: { id: true, status: true, checkedInAt: true } });
}

async function markCheckedIn(db: PrismaClient, ticketId: string): Promise<boolean> {
  const now = new Date();
  const { count } = await db.ticket.updateMany({
    where: { id: ticketId, status: "confirmed", checkedInAt: null },
    data: { checkedInAt: now, updatedAt: now },
  });
  return count === 1;
}

async function reevaluate(db: PrismaClient, organizerId: string, eventId: string, code: string): Promise<{ outcome: CheckInOutcome; ticketId?: string }> {
  const event = await findOwnedEvent(organizerId, eventId, db);
  const ticket = event ? await findEventTicket(db, eventId, code) : null;
  if (!event || !ticket) return { outcome: "invalid_ticket" };
  const outcome = classify(event, ticket);
  return { outcome: outcome === "admitted" ? "already_used" : outcome, ticketId: ticket.id };
}

async function resolveOutcome(
  db: PrismaClient,
  organizerId: string,
  event: EventState,
  code: string,
): Promise<{ outcome: CheckInOutcome; ticketId?: string }> {
  if (!isTicketCodeFormat(code)) return { outcome: "invalid_ticket" };
  const ticket = await findEventTicket(db, event.id, code);
  if (!ticket) return { outcome: "invalid_ticket" };

  const outcome = classify(event, ticket);
  if (outcome !== "admitted") return { outcome, ticketId: ticket.id };
  if (await markCheckedIn(db, ticket.id)) return { outcome, ticketId: ticket.id };
  return reevaluate(db, organizerId, event.id, code);
}

function logCheckIn(eventId: string, outcome: CheckInOutcome, ticketId?: string): void {
  console.log(JSON.stringify({ level: "info", component: "checkin", msg: "check-in", eventId, ...(ticketId ? { ticketId } : {}), outcome }));
}

export async function checkInTicket(organizerId: string, eventId: string, rawCode: string, db: PrismaClient = getDb()): Promise<CheckInResult> {
  const code = normalizeTicketCode(rawCode);
  if (!code) return { outcome: "missing_code", message: CHECKIN_MESSAGES.missing_code, code };

  const event = await findOwnedEvent(organizerId, eventId, db);
  if (!event) return { outcome: "event_not_found" };

  const { outcome, ticketId } = await resolveOutcome(db, organizerId, event, code);
  logCheckIn(event.id, outcome, ticketId);
  return { outcome, message: CHECKIN_MESSAGES[outcome], code, ...(ticketId ? { ticketId } : {}) };
}
