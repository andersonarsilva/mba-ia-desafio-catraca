import type { EventStatus } from "@prisma/client";

export function isEventOnSale(event: { status: EventStatus }): boolean {
  return event.status === "published";
}
