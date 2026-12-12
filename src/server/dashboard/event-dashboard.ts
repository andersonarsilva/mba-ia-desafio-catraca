import type { EventStatus, PrismaClient } from "@prisma/client";
import { getDb } from "@/server/db";
import { isEventId } from "@/server/events/event-id";
import { computeAvailableSeats } from "@/server/tickets/seats";

export interface EventDashboard {
  confirmed: number;
  pending: number;
  checkedIn: number;
  availableSeats: number;
  revenueCents: number;
  refunded: number;
}

interface DashboardRow {
  capacity: number;
  status: EventStatus;
  confirmed: bigint;
  pending: bigint;
  checked_in: bigint;
  refunded: bigint;
  revenue_cents: bigint;
}

export async function getEventDashboard(organizerId: string, eventId: string, db: PrismaClient = getDb()): Promise<EventDashboard | null> {
  if (!isEventId(eventId)) return null;

  const [row] = await db.$queryRaw<DashboardRow[]>`
    SELECT e.capacity,
           e.status,
           COUNT(t.id) FILTER (WHERE t.status = 'confirmed') AS confirmed,
           COUNT(t.id) FILTER (WHERE t.status = 'pending') AS pending,
           COUNT(t.id) FILTER (WHERE t.status = 'confirmed' AND t.checked_in_at IS NOT NULL) AS checked_in,
           COUNT(t.id) FILTER (WHERE t.status = 'refunded') AS refunded,
           COALESCE(SUM(t.price_cents) FILTER (WHERE t.status = 'confirmed'), 0)::bigint AS revenue_cents
    FROM events e
    LEFT JOIN tickets t ON t.event_id = e.id
    WHERE e.id = ${eventId} AND e.organizer_id = ${organizerId}
    GROUP BY e.id`;
  if (!row) return null;

  const confirmed = Number(row.confirmed);
  const pending = Number(row.pending);
  return {
    confirmed,
    pending,
    checkedIn: Number(row.checked_in),
    availableSeats: computeAvailableSeats(row, pending + confirmed),
    revenueCents: Number(row.revenue_cents),
    refunded: Number(row.refunded),
  };
}
