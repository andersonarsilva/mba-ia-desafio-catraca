import { PrismaClient } from "@prisma/client";
import { getDb } from "@/server/db";
import { purchaseTicket } from "@/server/tickets/purchase";
import { resetToSeed } from "../../support/database";
import { seedEvent } from "../../support/events";

const ROUNDS = 10;
const CONCURRENT_PURCHASES = 30;
const CAPACITY = 5;
const POOL_SIZE = CONCURRENT_PURCHASES;

function withConnectionLimit(databaseUrl: string, limit: number): string {
  const url = new URL(databaseUrl);
  url.searchParams.set("connection_limit", String(limit));
  url.searchParams.set("pool_timeout", "30");
  return url.toString();
}

describe("purchase concurrency (R07)", () => {
  const db = getDb();
  const pool = new PrismaClient({ datasourceUrl: withConnectionLimit(process.env.DATABASE_URL!, POOL_SIZE) });

  beforeAll(async () => {
    await resetToSeed();
    await pool.$connect();
  });

  afterAll(async () => {
    await pool.$disconnect();
    await db.$disconnect();
  });

  it("never oversells under 30 concurrent purchases", async () => {
    let peakConnections = 0;

    for (let round = 1; round <= ROUNDS; round++) {
      const event = await seedEvent("org.a@catraca.dev", "published");
      await db.event.update({ where: { id: event.id }, data: { capacity: CAPACITY } });

      const results = await Promise.all(
        Array.from({ length: CONCURRENT_PURCHASES }, (_, index) =>
          purchaseTicket({ eventId: event.id, channel: "partner", buyer: { email: `burst${index}@example.com` }, cardNumber: "4000000000000001" }, pool),
        ),
      );
      const [{ connections }] = await db.$queryRaw<{ connections: number }[]>`
        SELECT count(*)::int AS connections FROM pg_stat_activity WHERE datname = current_database()`;
      peakConnections = Math.max(peakConnections, connections);

      const succeeded = results.filter((result) => result.ok).length;
      const soldOut = results.filter((result) => !result.ok && result.error === "sold_out").length;
      expect({ round, succeeded, soldOut }).toEqual({ round, succeeded: CAPACITY, soldOut: CONCURRENT_PURCHASES - CAPACITY });
      await expect(db.ticket.count({ where: { eventId: event.id } })).resolves.toBe(CAPACITY);
      await expect(db.paymentAttempt.count({ where: { ticket: { eventId: event.id } } })).resolves.toBe(CAPACITY);
    }

    expect(peakConnections).toBeGreaterThanOrEqual(10);
  });
});
