import { InvalidEnvironmentError, parseEnv } from "@/config/env";

const DATABASE_URL = "postgresql://catraca:catraca@localhost:5432/catraca";

describe("parseEnv", () => {
  it("applies development defaults", () => {
    expect(parseEnv({ DATABASE_URL })).toEqual({
      DATABASE_URL,
      PARTNER_API_KEY: "catraca-partner-dev-key",
      GATEWAY_MODE: "simulated",
      GATEWAY_DELAY_SCALE: 1,
      APP_TIMEZONE: "America/Sao_Paulo",
    });
  });

  it("treats blank values as unset", () => {
    expect(parseEnv({ DATABASE_URL, GATEWAY_DELAY_SCALE: "" }).GATEWAY_DELAY_SCALE).toBe(1);
  });

  it("accepts a reduced delay scale", () => {
    expect(parseEnv({ DATABASE_URL, GATEWAY_DELAY_SCALE: "0.01" }).GATEWAY_DELAY_SCALE).toBe(0.01);
  });

  it.each(["0", "2"])("rejects delay scale out of range (%s)", (value) => {
    expect(() => parseEnv({ DATABASE_URL, GATEWAY_DELAY_SCALE: value })).toThrow(
      new RegExp(`GATEWAY_DELAY_SCALE: .*received "${value}"`),
    );
  });

  it("rejects unknown gateway mode", () => {
    expect(() => parseEnv({ DATABASE_URL, GATEWAY_MODE: "real" })).toThrow(InvalidEnvironmentError);
    expect(() => parseEnv({ DATABASE_URL, GATEWAY_MODE: "real" })).toThrow(/GATEWAY_MODE: .*received "real"/);
  });

  it("rejects a missing database url", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL: .*received <unset>/);
  });

  it("rejects a non-postgres database url", () => {
    expect(() => parseEnv({ DATABASE_URL: "mysql://localhost/db" })).toThrow(/DATABASE_URL/);
  });

  it("rejects a short partner api key", () => {
    expect(() => parseEnv({ DATABASE_URL, PARTNER_API_KEY: "short" })).toThrow(/PARTNER_API_KEY/);
  });
});

describe("getEnv", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    jest.resetModules();
  });

  it("parses process.env once and caches the result", () => {
    process.env = { ...originalEnv, DATABASE_URL, GATEWAY_DELAY_SCALE: "0.5" };
    jest.isolateModules(() => {
      const { getEnv } = jest.requireActual<typeof import("@/config/env")>("@/config/env");
      const first = getEnv();
      process.env.GATEWAY_DELAY_SCALE = "1";
      expect(first.GATEWAY_DELAY_SCALE).toBe(0.5);
      expect(getEnv()).toBe(first);
    });
  });
});
