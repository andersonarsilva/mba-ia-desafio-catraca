import { POST } from "@/app/api/partner/events/[eventId]/purchases/route";
import { getDb } from "@/server/db";
import { resetToSeed } from "../../../../../../support/database";
import { seedEvent } from "../../../../../../support/events";
import { partnerRequest, purchaseBody } from "../../../../../../support/partner";

const ROUNDS = 2;
const CONCURRENT_PURCHASES = 30;
const CAPACITY = 5;

function purchase(eventId: string, index: number) {
  return POST(partnerRequest("POST", `/api/partner/events/${eventId}/purchases`, { body: purchaseBody(`carga${index}@example.com`) }), {
    params: Promise.resolve({ eventId }),
  });
}

describe("partner purchase concurrency (R07)", () => {
  const db = getDb();
  let log: jest.SpyInstance;

  beforeAll(async () => {
    await resetToSeed();
    log = jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterAll(async () => {
    log.mockRestore();
    await db.$disconnect();
  });

  it("never oversells through the partner route", async () => {
    for (let round = 1; round <= ROUNDS; round++) {
      const event = await seedEvent("org.a@catraca.dev", "published");
      await db.event.update({ where: { id: event.id }, data: { capacity: CAPACITY } });

      const responses = await Promise.all(Array.from({ length: CONCURRENT_PURCHASES }, (_, index) => purchase(event.id, index)));
      const statuses = responses.map((response) => response.status);

      expect({ round, accepted: statuses.filter((status) => status === 202).length, soldOut: statuses.filter((status) => status === 409).length }).toEqual({
        round,
        accepted: CAPACITY,
        soldOut: CONCURRENT_PURCHASES - CAPACITY,
      });
      await expect(db.ticket.count({ where: { eventId: event.id, channel: "partner" } })).resolves.toBe(CAPACITY);
    }
  });
});
