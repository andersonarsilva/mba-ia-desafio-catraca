import { isTicketCodeFormat, normalizeTicketCode } from "@/server/checkin/code";

describe("ticket code", () => {
  it("normalizes case and outer spaces", () => {
    expect(normalizeTicketCode("  k7q2m9xa ")).toBe("K7Q2M9XA");
  });

  it("accepts only 8 alphanumeric uppercase", () => {
    expect(isTicketCodeFormat("K7Q2M9XA")).toBe(true);
    expect(isTicketCodeFormat("K7Q2M9X")).toBe(false);
    expect(isTicketCodeFormat("K7Q2-9XA")).toBe(false);
    expect(isTicketCodeFormat("k7q2m9xa")).toBe(false);
  });
});
