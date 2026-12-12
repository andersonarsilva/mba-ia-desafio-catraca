import { getDb } from "@/server/db";
import { createSession } from "@/server/auth/session";
import { generateEventId } from "@/server/events/event-id";
import { utcToLocalDateTime } from "@/server/events/local-datetime";
import { seedUserId } from "./database";

const DAY_MS = 24 * 60 * 60 * 1000;
export const TIME_ZONE = "America/Sao_Paulo";

export function localInput(daysFromNow: number): string {
  return utcToLocalDateTime(new Date(Date.now() + daysFromNow * DAY_MS), TIME_ZONE);
}

export function validEventFields(overrides: Record<string, string> = {}): Record<string, string> {
  return { name: "Show E1", startsAt: localInput(30), venue: "Teatro Central", capacity: "50", price: "100,00", ...overrides };
}

export async function sessionFor(email: string): Promise<string> {
  const { token } = await createSession(await seedUserId(email));
  return token;
}

export async function seedEvent(organizerEmail: string, status: "draft" | "published" | "cancelled" = "draft") {
  return getDb().event.create({
    data: {
      id: generateEventId(),
      organizerId: await seedUserId(organizerEmail),
      name: "Show E1",
      startsAt: new Date(Date.now() + 30 * DAY_MS),
      venue: "Teatro Central",
      capacity: 50,
      priceCents: 10000,
      status,
      publishedAt: status === "published" ? new Date() : null,
    },
  });
}
