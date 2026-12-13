import { EXIT_DOMAIN, EXIT_OK, EXIT_USAGE, runCli } from "@/cli/commands";
import { getDb } from "@/server/db";
import { resetToSeed, seedUserId } from "../support/database";
import { seedEvent } from "../support/events";

async function run(argv: string[]) {
  const lines: string[] = [];
  const exitCode = await runCli(argv, getDb(), (line) => lines.push(line));
  expect(lines).toHaveLength(1);
  return { exitCode, output: JSON.parse(lines[0]) as Record<string, unknown> };
}

describe("catraca cli", () => {
  const db = getDb();
  let eventId: string;

  beforeEach(async () => {
    await resetToSeed();
    eventId = (await seedEvent("org.a@catraca.dev", "published")).id;
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("buys for a participant on the storefront", async () => {
    const { exitCode, output } = await run(["purchase", "--event", eventId, "--card", "4000000000000003", "--user", "Participante@catraca.dev"]);

    expect(exitCode).toBe(EXIT_OK);
    expect(output).toMatchObject({ ok: true, status: "pending", priceCents: 10000 });
    expect(output.ticketId).toMatch(/^tkt_/);
    expect(output.code).toMatch(/^[A-Z0-9]{8}$/);
    expect(output.elapsedMs).toEqual(expect.any(Number));
    const ticket = await db.ticket.findUniqueOrThrow({ where: { id: output.ticketId as string } });
    expect(ticket).toMatchObject({ channel: "storefront", buyerUserId: await seedUserId("participante@catraca.dev") });
  });

  it("reports domain errors with exit code 3", async () => {
    const { exitCode, output } = await run(["purchase", "--event", eventId, "--card", "400000000000001", "--buyer-email", "ana@example.com"]);

    expect(exitCode).toBe(EXIT_DOMAIN);
    expect(output).toEqual({ ok: false, error: "invalid_request" });
  });

  it("runs concurrent purchases and tallies the outcomes", async () => {
    await db.event.update({ where: { id: eventId }, data: { capacity: 2 } });

    const { exitCode, output } = await run([
      "purchase",
      "--event",
      eventId,
      "--card",
      "4000000000000001",
      "--buyer-email",
      "burst@example.com",
      "--concurrent",
      "5",
    ]);

    expect(exitCode).toBe(EXIT_OK);
    expect(output).toEqual({ requested: 5, created: 2, sold_out: 3, other: 0 });
  });

  it("counts other errors in concurrent mode", async () => {
    const { output } = await run(["purchase", "--event", "evt_naoexiste00000000000", "--card", "4000000000000001", "--buyer-email", "a@b.co", "--concurrent", "2"]);

    expect(output).toEqual({ requested: 2, created: 0, sold_out: 0, other: 2 });
  });

  it("shows seats and tickets", async () => {
    const { output: bought } = await run(["purchase", "--event", eventId, "--card", "4000000000000001", "--buyer-email", "ana@example.com"]);

    await expect(run(["seats", eventId])).resolves.toEqual({
      exitCode: EXIT_OK,
      output: { eventId, capacity: 50, occupied: 1, available: 49 },
    });
    await expect(run(["ticket", bought.ticketId as string])).resolves.toEqual({
      exitCode: EXIT_OK,
      output: { ticketId: bought.ticketId, code: bought.code, status: "pending", priceCents: 10000, channel: "partner", checkedIn: false },
    });
  });

  it("shows a checked-in ticket", async () => {
    const { output: bought } = await run(["purchase", "--event", eventId, "--card", "4000000000000001", "--buyer-email", "ana@example.com"]);
    await db.ticket.update({ where: { id: bought.ticketId as string }, data: { status: "confirmed", checkedInAt: new Date() } });

    await expect(run(["ticket", bought.ticketId as string])).resolves.toMatchObject({
      exitCode: EXIT_OK,
      output: { code: bought.code, status: "confirmed", checkedIn: true },
    });
  });

  it("reports unknown events and tickets", async () => {
    await expect(run(["seats", "evt_naoexiste00000000000"])).resolves.toEqual({
      exitCode: EXIT_DOMAIN,
      output: { ok: false, error: "event_not_found" },
    });
    await expect(run(["ticket", "tkt_naoexiste00000000000"])).resolves.toEqual({
      exitCode: EXIT_DOMAIN,
      output: { ok: false, error: "ticket_not_found" },
    });
  });

  it.each([
    [[]],
    [["refund"]],
    [["seats"]],
    [["ticket", "a", "b"]],
    [["purchase", "--card", "4000000000000001", "--buyer-email", "a@b.co"]],
    [["purchase", "--event", "evt_x", "--card", "4000000000000001"]],
    [["purchase", "--event", "evt_x", "--card", "4000000000000001", "--buyer-email", "a@b.co", "--user", "participante@catraca.dev"]],
    [["purchase", "--event", "evt_x", "--card", "4000000000000001", "--buyer-email", "a@b.co", "--concurrent", "0"]],
    [["purchase", "--event", "evt_x", "--card", "4000000000000001", "--buyer-email", "a@b.co", "--concurrent", "abc"]],
    [["purchase", "--event", "evt_x", "--card", "4000000000000001", "--user", "org.a@catraca.dev"]],
    [["purchase", "--event", "evt_x", "--card", "4000000000000001", "--user", "ninguem@catraca.dev"]],
    [["purchase", "--unknown"]],
  ])("rejects invalid usage %p with exit code 2", async (argv) => {
    const { exitCode, output } = await run(argv);

    expect(exitCode).toBe(EXIT_USAGE);
    expect(output).toMatchObject({ ok: false, error: "usage" });
    expect(String(output.message)).toContain("uso:");
  });

  it("propagates unexpected failures", async () => {
    jest.spyOn(db.ticket, "findUnique").mockRejectedValueOnce(new Error("db down"));

    await expect(runCli(["ticket", "tkt_x"], db, () => undefined)).rejects.toThrow("db down");
  });
});
