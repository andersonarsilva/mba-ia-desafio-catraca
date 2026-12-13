import { simulateGateway } from "@/server/gateway/simulated";

const NOW = new Date("2026-12-12T12:00:00Z");

function delayMs(cardNumber: string, random: number, scale = 1): number {
  return simulateGateway(cardNumber, NOW, scale, () => random).respondAt.getTime() - NOW.getTime();
}

describe("simulated gateway", () => {
  it.each([
    ["4000000000000001", "approved", 2_000, 5_000],
    ["4000000000000002", "declined", 2_000, 5_000],
    ["4000000000000003", "approved", 30_000, 40_000],
    ["4000000000000004", "declined", 30_000, 40_000],
    ["4000000000009999", "declined", 2_000, 5_000],
  ])("card %s responds %s between %d and %d ms", (card, outcome, min, max) => {
    expect(simulateGateway(card, NOW, 1).outcome).toBe(outcome);
    expect(delayMs(card, 0)).toBe(min);
    expect(delayMs(card, 0.999999)).toBe(max);
    for (let i = 0; i < 50; i++) {
      const delay = simulateGateway(card, NOW, 1).respondAt.getTime() - NOW.getTime();
      expect(delay).toBeGreaterThanOrEqual(min);
      expect(delay).toBeLessThanOrEqual(max);
    }
  });

  it("scales the delay proportionally", () => {
    expect(delayMs("4000000000000003", 0, 0.01)).toBe(300);
    expect(delayMs("4000000000000001", 0.5, 0.5)).toBe(1_750);
  });
});
