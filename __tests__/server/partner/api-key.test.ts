import { isValidPartnerKey } from "@/server/partner/api-key";

const KEY = "catraca-partner-dev-key";

describe("isValidPartnerKey", () => {
  beforeAll(() => {
    process.env.DATABASE_URL ??= "postgresql://catraca:catraca@localhost:5432/catraca_test";
  });

  it("accepts the configured key", () => {
    expect(isValidPartnerKey(KEY, KEY)).toBe(true);
  });

  it("uses the PARTNER_API_KEY default when no expected key is given", () => {
    expect(isValidPartnerKey(KEY)).toBe(true);
  });

  it.each([null, ""])("rejects missing or empty header %p", (header) => {
    expect(isValidPartnerKey(header, KEY)).toBe(false);
  });

  it.each([KEY.slice(0, 10), `${KEY}x`, KEY.toUpperCase(), "chave-errada-000000000"])("rejects wrong key %p", (header) => {
    expect(isValidPartnerKey(header, KEY)).toBe(false);
  });
});
