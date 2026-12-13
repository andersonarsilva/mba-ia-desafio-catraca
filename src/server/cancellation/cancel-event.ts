import type { Event, EventStatus, PrismaClient } from "@prisma/client";
import { getDb } from "@/server/db";
import { isEventId } from "@/server/events/event-id";
import { transitionPendingTickets } from "@/server/tickets/transitions";

export type CancelEventResult =
  | { outcome: "cancelled"; event: Event; refunded: number; cancelled: number }
  | { outcome: "not-found" }
  | { outcome: "not-published"; status: Exclude<EventStatus, "published"> };

type LockedTicket = { id: string; status: string };

const TRANSACTION_OPTIONS = { maxWait: 15_000, timeout: 15_000 };

function logCancellation(eventId: string, refunded: number, cancelled: number): void {
  console.log(JSON.stringify({ level: "info", component: "cancellation", msg: "event cancelled", eventId, refunded, cancelled }));
}

export async function cancelEvent(organizerId: string, eventId: string, db: PrismaClient = getDb()): Promise<CancelEventResult> {
  if (!isEventId(eventId)) return { outcome: "not-found" };

  const result = await db.$transaction(async (tx): Promise<CancelEventResult> => {
    const [locked] = await tx.$queryRaw<{ status: EventStatus }[]>`
      SELECT status FROM events WHERE id = ${eventId} AND organizer_id = ${organizerId} FOR UPDATE`;
    if (!locked) return { outcome: "not-found" };
    if (locked.status !== "published") return { outcome: "not-published", status: locked.status };

    // Locking the tickets serializes with the gateway worker: a confirmation committed first is read as confirmed and refunded.
    const tickets = await tx.$queryRaw<LockedTicket[]>`
      SELECT id, status::text AS status FROM tickets WHERE event_id = ${eventId} FOR UPDATE`;
    const pendingIds = tickets.filter((ticket) => ticket.status === "pending").map((ticket) => ticket.id);

    const cancelled = await transitionPendingTickets(tx, pendingIds, "cancelled");
    const { count: refunded } = await tx.ticket.updateMany({ where: { eventId, status: "confirmed" }, data: { status: "refunded" } });
    const event = await tx.event.update({ where: { id: eventId }, data: { status: "cancelled", cancelledAt: new Date() } });
    return { outcome: "cancelled", event, refunded, cancelled };
  }, TRANSACTION_OPTIONS);

  if (result.outcome === "cancelled") logCancellation(eventId, result.refunded, result.cancelled);
  return result;
}
