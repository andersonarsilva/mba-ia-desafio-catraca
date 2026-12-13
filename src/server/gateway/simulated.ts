export type GatewayOutcome = "approved" | "declined";

export type GatewayResponse = { outcome: GatewayOutcome; respondAt: Date };

type DelayRangeMs = readonly [min: number, max: number];

const FAST: DelayRangeMs = [2_000, 5_000];
const SLOW: DelayRangeMs = [30_000, 40_000];

const RULES_BY_CARD_ENDING: Record<string, { outcome: GatewayOutcome; delay: DelayRangeMs }> = {
  "0001": { outcome: "approved", delay: FAST },
  "0002": { outcome: "declined", delay: FAST },
  "0003": { outcome: "approved", delay: SLOW },
  "0004": { outcome: "declined", delay: SLOW },
};

const DEFAULT_RULE = { outcome: "declined", delay: FAST } as const;

export function simulateGateway(cardNumber: string, now: Date, scale: number, random: () => number = Math.random): GatewayResponse {
  const rule = RULES_BY_CARD_ENDING[cardNumber.slice(-4)] ?? DEFAULT_RULE;
  const [min, max] = rule.delay;
  const delayMs = (min + random() * (max - min)) * scale;
  return { outcome: rule.outcome, respondAt: new Date(now.getTime() + Math.round(delayMs)) };
}
