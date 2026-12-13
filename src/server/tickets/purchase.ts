import type { PrismaClient, SalesChannel, Ticket } from "@prisma/client";
import { getEnv } from "@/config/env";
import { getDb } from "@/server/db";
import { isEventOnSale } from "@/server/events/on-sale";
import { simulateGateway } from "@/server/gateway/simulated";
import { generateTicketCode, generateTicketId } from "./ids";
import { countOccupiedSeats, type TicketTransaction } from "./seats";
import { cardLast4, isValidCardNumber, parseBuyerEmail } from "./validation";

export type PurchaseBuyer = { userId?: string; email: string };

export type PurchaseInput = {
  eventId: string;
  channel: SalesChannel;
  buyer: PurchaseBuyer;
  cardNumber: string;
};

export type PurchaseError = "invalid_request" | "event_not_available" | "sold_out";

export type PurchaseResult = { ok: true; ticket: Ticket } | { ok: false; error: PurchaseError };

type LockedEvent = { id: string; status: "draft" | "published" | "cancelled"; capacity: number; price_cents: number };

const MAX_CODE_ATTEMPTS = 5;
const TRANSACTION_OPTIONS = { maxWait: 15_000, timeout: 15_000 };

export class TicketCodeExhaustedError extends Error {
  constructor() {
    super(`could not generate a unique ticket code after ${MAX_CODE_ATTEMPTS} attempts`);
    this.name = "TicketCodeExhaustedError";
  }
}

type ValidatedPurchase = { eventId: string; channel: SalesChannel; buyerUserId: string | null; buyerEmail: string; cardNumber: string };

function validate(input: PurchaseInput): ValidatedPurchase | null {
  if (!isValidCardNumber(input.cardNumber)) return null;
  const buyerEmail = parseBuyerEmail(input.buyer?.email);
  if (!buyerEmail) return null;
  const buyerUserId = input.buyer.userId ?? null;
  if (input.channel === "storefront" && !buyerUserId) return null;
  if (typeof input.eventId !== "string") return null;
  return { eventId: input.eventId, channel: input.channel, buyerUserId, buyerEmail, cardNumber: input.cardNumber };
}

async function insertTicketWithUniqueCode(tx: TicketTransaction, purchase: ValidatedPurchase, priceCents: number): Promise<string> {
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const id = generateTicketId();
    const inserted = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO tickets (id, code, event_id, status, price_cents, channel, buyer_user_id, buyer_email)
      VALUES (${id}, ${generateTicketCode()}, ${purchase.eventId}, 'pending', ${priceCents},
              ${purchase.channel}::sales_channel, ${purchase.buyerUserId}, ${purchase.buyerEmail})
      ON CONFLICT (code) DO NOTHING
      RETURNING id`;
    if (inserted.length === 1) return id;
  }
  throw new TicketCodeExhaustedError();
}

export async function purchaseTicket(input: PurchaseInput, db: PrismaClient = getDb()): Promise<PurchaseResult> {
  const purchase = validate(input);
  if (!purchase) return { ok: false, error: "invalid_request" };

  return db.$transaction(async (tx): Promise<PurchaseResult> => {
    const [event] = await tx.$queryRaw<LockedEvent[]>`
      SELECT id, status::text AS status, capacity, price_cents FROM events WHERE id = ${purchase.eventId} FOR UPDATE`;
    if (!event || !isEventOnSale(event)) return { ok: false, error: "event_not_available" };

    const occupied = await countOccupiedSeats(tx, event.id);
    if (occupied >= event.capacity) return { ok: false, error: "sold_out" };

    const ticketId = await insertTicketWithUniqueCode(tx, purchase, event.price_cents);
    const gateway = simulateGateway(purchase.cardNumber, new Date(), getEnv().GATEWAY_DELAY_SCALE);
    await tx.paymentAttempt.create({
      data: { ticketId, cardLast4: cardLast4(purchase.cardNumber), outcome: gateway.outcome, respondAt: gateway.respondAt },
    });
    const ticket = await tx.ticket.findUniqueOrThrow({ where: { id: ticketId } });
    return { ok: true, ticket };
  }, TRANSACTION_OPTIONS);
}
