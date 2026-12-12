import { EVENT_MESSAGES, parsePriceCents, readEventFormValues, validateEventForm, type EventFormValues } from "@/server/events/validation";

const context = { now: new Date("2027-01-01T12:00:00Z"), timeZone: "America/Sao_Paulo" };
const valid: EventFormValues = { name: " Show ", startsAt: "2027-03-10T20:00", venue: " Teatro ", capacity: "50", price: "100,00" };

function errorsFor(values: Partial<EventFormValues>) {
  const result = validateEventForm({ ...valid, ...values }, context);
  return result.success ? {} : result.errors;
}

describe("validateEventForm", () => {
  it("accepts a valid event", () => {
    expect(validateEventForm(valid, context)).toEqual({
      success: true,
      data: { name: "Show", startsAt: new Date("2027-03-10T23:00:00Z"), venue: "Teatro", capacity: 50, priceCents: 10000 },
    });
  });

  it("parses price formats", () => {
    const cents = ["100", "100,00", "100,5", "100.00"].map((price) => {
      const result = validateEventForm({ ...valid, price }, context);
      return result.success ? result.data.priceCents : null;
    });
    expect(cents).toEqual([10000, 10000, 10050, 10000]);
  });

  it.each(["0", "0,00", "-1", "-10", "abc", "", "1,234", "10000000", "1000000,01"])("rejects non-positive or invalid price %p", (price) => {
    expect(errorsFor({ price })).toEqual({ price: EVENT_MESSAGES.price });
  });

  it("accepts the maximum price", () => {
    expect(errorsFor({ price: "1000000,00" })).toEqual({});
  });

  it.each(["0", "1.5", "-3", "abc", "", "100001"])("rejects invalid capacity %p", (capacity) => {
    expect(errorsFor({ capacity })).toEqual({ capacity: "A lotação deve ser um número inteiro maior ou igual a 1" });
  });

  it("accepts capacity bounds", () => {
    expect(errorsFor({ capacity: "1" })).toEqual({});
    expect(errorsFor({ capacity: " 100000 " })).toEqual({});
  });

  it.each([
    ["yesterday", "2026-12-31T09:00"],
    ["now", "2027-01-01T09:00"],
  ])("rejects past start (%s)", (_label, startsAt) => {
    expect(errorsFor({ startsAt })).toEqual({ startsAt: "A data de início precisa estar no futuro" });
  });

  it("requires a well-formed start", () => {
    expect(errorsFor({ startsAt: "" })).toEqual({ startsAt: "Informe a data e hora de início" });
    expect(errorsFor({ startsAt: "10/03/2027" })).toEqual({ startsAt: "Informe a data e hora de início" });
  });

  it("interprets local time in app timezone", () => {
    const result = validateEventForm(valid, context);
    expect(result.success && result.data.startsAt.toISOString()).toBe("2027-03-10T23:00:00.000Z");
  });

  it("validates name and venue length", () => {
    expect(errorsFor({ name: "   ", venue: "a".repeat(201) })).toEqual({ name: EVENT_MESSAGES.name, venue: EVENT_MESSAGES.venue });
    expect(errorsFor({ name: "a".repeat(121), venue: "" })).toEqual({ name: EVENT_MESSAGES.name, venue: EVENT_MESSAGES.venue });
  });

  it("reports one error per field", () => {
    expect(errorsFor({ startsAt: "2020-01-01T20:00", capacity: "0", price: "0" })).toEqual({
      startsAt: EVENT_MESSAGES.startsAtPast,
      capacity: EVENT_MESSAGES.capacity,
      price: EVENT_MESSAGES.price,
    });
  });

  it("uses the configured timezone and the current time by default", () => {
    const previous = process.env.DATABASE_URL;
    process.env.DATABASE_URL ??= "postgresql://catraca:catraca@localhost:5432/catraca";
    try {
      expect(validateEventForm({ ...valid, startsAt: "2999-01-01T20:00" }).success).toBe(true);
    } finally {
      if (previous === undefined) delete process.env.DATABASE_URL;
    }
  });
});

describe("parsePriceCents", () => {
  it("returns null for malformed input", () => {
    expect(parsePriceCents("1.2.3")).toBeNull();
  });
});

describe("readEventFormValues", () => {
  it("reads every form field", () => {
    expect(readEventFormValues((field) => `${field}!`)).toEqual({
      name: "name!",
      startsAt: "startsAt!",
      venue: "venue!",
      capacity: "capacity!",
      price: "price!",
    });
  });
});

describe("capacityBelowOccupied message", () => {
  it("includes the occupied seats", () => {
    expect(EVENT_MESSAGES.capacityBelowOccupied(5)).toBe("A lotação não pode ser menor que as vagas ocupadas (5)");
  });
});
