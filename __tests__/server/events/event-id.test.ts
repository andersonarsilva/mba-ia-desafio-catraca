import { generateEventId, isEventId } from "@/server/events/event-id";

describe("event id", () => {
  it("generates evt_ followed by 20 lowercase base32 characters", () => {
    const id = generateEventId();

    expect(id).toMatch(/^evt_[a-z2-7]{20}$/);
    expect(id).toHaveLength(24);
  });

  it("generates distinct ids", () => {
    const ids = new Set(Array.from({ length: 50 }, generateEventId));
    expect(ids.size).toBe(50);
  });

  it.each([
    ["evt_abcdefghijklmnopqrst", true],
    ["evt_abcdefghijklmnopqrs", false],
    ["evt_ABCDEFGHIJKLMNOPQRST", false],
    ["evt_abcdefghijklmnopqrs1", false],
    ["abc", false],
    ["", false],
  ])("validates %p as %p", (value, expected) => {
    expect(isEventId(value)).toBe(expected);
  });
});
