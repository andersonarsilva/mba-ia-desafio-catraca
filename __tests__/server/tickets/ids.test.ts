import { TICKET_CODE_PATTERN, generateTicketCode, generateTicketId, isTicketId } from "@/server/tickets/ids";

describe("ticket ids", () => {
  it("generates tkt_ followed by 20 lowercase base32 characters", () => {
    const id = generateTicketId();

    expect(id).toMatch(/^tkt_[a-z2-7]{20}$/);
    expect(isTicketId(id)).toBe(true);
  });

  it("generates distinct ids", () => {
    expect(new Set(Array.from({ length: 50 }, generateTicketId)).size).toBe(50);
  });

  it.each([
    ["tkt_abcdefghijklmnopqrst", true],
    ["evt_abcdefghijklmnopqrst", false],
    ["tkt_ABCDEFGHIJKLMNOPQRST", false],
    ["tkt_abc", false],
    ["", false],
  ])("validates %p as %p", (value, expected) => {
    expect(isTicketId(value)).toBe(expected);
  });
});

describe("ticket code", () => {
  it("generates 8 uppercase alphanumeric characters", () => {
    for (let i = 0; i < 200; i++) expect(generateTicketCode()).toMatch(TICKET_CODE_PATTERN);
  });

  it("is unpredictable across calls", () => {
    expect(new Set(Array.from({ length: 200 }, generateTicketCode)).size).toBe(200);
  });
});
