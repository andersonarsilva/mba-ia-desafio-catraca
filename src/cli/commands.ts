import { parseArgs } from "node:util";
import type { PrismaClient } from "@prisma/client";
import { normalizeEmail } from "@/server/auth/email";
import { getDb } from "@/server/db";
import { purchaseTicket, type PurchaseInput } from "@/server/tickets/purchase";
import { getSeatAvailability } from "@/server/tickets/seats";

export const EXIT_OK = 0;
export const EXIT_INTERNAL = 1;
export const EXIT_USAGE = 2;
export const EXIT_DOMAIN = 3;

const USAGE = [
  "uso:",
  "  catraca.sh purchase --event <id> --card <16 dígitos> (--user <e-mail> | --buyer-email <e-mail>) [--concurrent <N>]",
  "  catraca.sh seats <eventId>",
  "  catraca.sh ticket <ticketId>",
].join("\n");

const MAX_CONCURRENT = 500;

type Output = (line: string) => void;

class UsageError extends Error {}

function print(output: Output, payload: Record<string, unknown>): void {
  output(JSON.stringify(payload));
}

async function buildPurchaseInput(args: string[], db: PrismaClient): Promise<{ input: PurchaseInput; concurrent: number | null }> {
  const { values } = parseArgs({
    args,
    options: {
      event: { type: "string" },
      card: { type: "string" },
      user: { type: "string" },
      "buyer-email": { type: "string" },
      concurrent: { type: "string" },
    },
    strict: true,
  });
  if (!values.event || values.card === undefined) throw new UsageError("--event e --card são obrigatórios");
  if (Boolean(values.user) === Boolean(values["buyer-email"])) throw new UsageError("informe --user ou --buyer-email");

  let concurrent: number | null = null;
  if (values.concurrent !== undefined) {
    concurrent = Number(values.concurrent);
    if (!Number.isInteger(concurrent) || concurrent < 1 || concurrent > MAX_CONCURRENT) {
      throw new UsageError(`--concurrent deve ser um inteiro entre 1 e ${MAX_CONCURRENT}`);
    }
  }

  const base = { eventId: values.event, cardNumber: values.card };
  if (values.user) {
    const user = await db.user.findUnique({ where: { email: normalizeEmail(values.user) }, select: { id: true, email: true, role: true } });
    if (user?.role !== "participant") throw new UsageError(`participante não encontrado: ${values.user}`);
    return { input: { ...base, channel: "storefront", buyer: { userId: user.id, email: user.email } }, concurrent };
  }
  return { input: { ...base, channel: "partner", buyer: { email: values["buyer-email"]! } }, concurrent };
}

async function purchase(args: string[], db: PrismaClient, output: Output): Promise<number> {
  const { input, concurrent } = await buildPurchaseInput(args, db);
  await db.$connect();

  if (concurrent !== null) {
    const results = await Promise.allSettled(Array.from({ length: concurrent }, () => purchaseTicket(input, db)));
    const tally = { requested: concurrent, created: 0, sold_out: 0, other: 0 };
    for (const result of results) {
      const value = result.status === "fulfilled" ? result.value : null;
      if (value?.ok) tally.created++;
      else if (value?.error === "sold_out") tally.sold_out++;
      else tally.other++;
    }
    print(output, tally);
    return EXIT_OK;
  }

  const startedAt = performance.now();
  const result = await purchaseTicket(input, db);
  const elapsedMs = Math.round(performance.now() - startedAt);
  if (!result.ok) {
    print(output, { ok: false, error: result.error });
    return EXIT_DOMAIN;
  }
  const { ticket } = result;
  print(output, { ok: true, ticketId: ticket.id, code: ticket.code, status: ticket.status, priceCents: ticket.priceCents, elapsedMs });
  return EXIT_OK;
}

function singlePositional(args: string[], name: string): string {
  const { positionals } = parseArgs({ args, allowPositionals: true, strict: true });
  if (positionals.length !== 1) throw new UsageError(`informe exatamente um <${name}>`);
  return positionals[0];
}

async function seats(args: string[], db: PrismaClient, output: Output): Promise<number> {
  const eventId = singlePositional(args, "eventId");
  const availability = await getSeatAvailability(eventId, db);
  if (!availability) {
    print(output, { ok: false, error: "event_not_found" });
    return EXIT_DOMAIN;
  }
  print(output, { eventId, ...availability });
  return EXIT_OK;
}

async function ticket(args: string[], db: PrismaClient, output: Output): Promise<number> {
  const ticketId = singlePositional(args, "ticketId");
  const found = await db.ticket.findUnique({ where: { id: ticketId } });
  if (!found) {
    print(output, { ok: false, error: "ticket_not_found" });
    return EXIT_DOMAIN;
  }
  print(output, {
    ticketId: found.id,
    code: found.code,
    status: found.status,
    priceCents: found.priceCents,
    channel: found.channel,
    checkedIn: found.checkedInAt !== null,
  });
  return EXIT_OK;
}

function isUsageError(error: unknown): error is { message: string } {
  if (error instanceof UsageError) return true;
  return typeof error === "object" && error !== null && "code" in error && String(error.code).startsWith("ERR_PARSE_ARGS");
}

const COMMANDS: Record<string, (args: string[], db: PrismaClient, output: Output) => Promise<number>> = { purchase, seats, ticket };

export async function runCli(argv: string[], db: PrismaClient = getDb(), output: Output = console.log): Promise<number> {
  const [name, ...args] = argv;
  const command = name ? COMMANDS[name] : undefined;
  try {
    if (!command) throw new UsageError(name ? `comando desconhecido: ${name}` : "informe um comando");
    return await command(args, db, output);
  } catch (error) {
    if (!isUsageError(error)) throw error;
    print(output, { ok: false, error: "usage", message: `${error.message}\n${USAGE}` });
    return EXIT_USAGE;
  } finally {
    await db.$disconnect();
  }
}
