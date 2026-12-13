import { getDb } from "@/server/db";
import { listTicketsForBuyer } from "@/server/storefront/my-tickets";
import { generateTicketCode, generateTicketId } from "@/server/tickets/ids";
import { resetToSeed, seedUserId } from "../../support/database";
import { seedEvent } from "../../support/events";
import { seedTicket } from "../../support/tickets";

async function storefrontTicket(eventId: string, buyerUserId: string, createdAt = new Date()) {
  return getDb().ticket.create({
    data: {
      id: generateTicketId(),
      code: generateTicketCode(),
      eventId,
      status: "pending",
      priceCents: 10000,
      channel: "storefront",
      buyerUserId,
      buyerEmail: "participante@catraca.dev",
      createdAt,
    },
  });
}

describe("listTicketsForBuyer", () => {
  const db = getDb();
  let buyerId: string;

  beforeEach(async () => {
    await resetToSeed();
    buyerId = await seedUserId("participante@catraca.dev");
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("lists only buyer tickets", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const other = await db.user.create({
      data: { name: "Outro", email: "outro@exemplo.test", passwordHash: "x", role: "participant" },
    });
    const mine = await storefrontTicket(event.id, buyerId);
    await storefrontTicket(event.id, other.id);
    await seedTicket(event.id);

    const tickets = await listTicketsForBuyer(buyerId);

    expect(tickets.map((ticket) => ticket.id)).toEqual([mine.id]);
  });

  it("includes event name and date", async () => {
    const event = await seedEvent("org.a@catraca.dev", "cancelled");
    const ticket = await storefrontTicket(event.id, buyerId);

    await expect(listTicketsForBuyer(buyerId)).resolves.toEqual([
      {
        id: ticket.id,
        code: ticket.code,
        status: "pending",
        createdAt: ticket.createdAt,
        event: { id: event.id, name: event.name, startsAt: event.startsAt },
      },
    ]);
  });

  it("orders newest first", async () => {
    const event = await seedEvent("org.a@catraca.dev", "published");
    const older = await storefrontTicket(event.id, buyerId, new Date(Date.now() - 60_000));
    const newer = await storefrontTicket(event.id, buyerId);

    const tickets = await listTicketsForBuyer(buyerId);

    expect(tickets.map((ticket) => ticket.id)).toEqual([newer.id, older.id]);
  });
});
