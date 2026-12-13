import { cardLast4, isValidCardNumber, parseBuyerEmail } from "@/server/tickets/validation";

describe("card number", () => {
  it.each([
    ["4000000000000001", true],
    ["400000000000001", false],
    ["40000000000000011", false],
    ["4000abcd00000001", false],
    ["4000 0000 0000 0001", false],
    ["", false],
    [undefined, false],
    [4000000000000001, false],
  ])("validates %p as %p", (value, expected) => {
    expect(isValidCardNumber(value)).toBe(expected);
  });

  it("keeps only the last four digits", () => {
    expect(cardLast4("4000000000000003")).toBe("0003");
  });
});

describe("buyer email", () => {
  it("normalizes a valid email", () => {
    expect(parseBuyerEmail("  Ana@Example.COM ")).toBe("ana@example.com");
  });

  it.each([["not-an-email"], [""], [undefined], [42], [`${"a".repeat(250)}@example.com`]])("rejects %p", (value) => {
    expect(parseBuyerEmail(value)).toBeNull();
  });
});
