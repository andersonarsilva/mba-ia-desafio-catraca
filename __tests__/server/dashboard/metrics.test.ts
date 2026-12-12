import type { EventDashboard } from "@/server/dashboard/event-dashboard";
import { DASHBOARD_METRICS, toDashboardMetrics } from "@/server/dashboard/metrics";

const EMPTY: EventDashboard = { confirmed: 0, pending: 0, checkedIn: 0, availableSeats: 0, revenueCents: 0, refunded: 0 };

function valueOf(dashboard: EventDashboard, key: string): string | undefined {
  return toDashboardMetrics(dashboard).find((metric) => metric.key === key)?.value;
}

describe("dashboard metrics", () => {
  it("keeps label order", () => {
    const labels = ["Confirmados", "Pendentes", "Check-ins", "Vagas disponíveis", "Receita", "Estornados"];

    expect(DASHBOARD_METRICS.map((metric) => metric.label)).toEqual(labels);
    expect(toDashboardMetrics(EMPTY).map((metric) => metric.label)).toEqual(labels);
    expect(toDashboardMetrics(EMPTY).map((metric) => metric.key)).toEqual(["confirmed", "pending", "checked-in", "available", "revenue", "refunded"]);
  });

  it("formats revenue in reais", () => {
    expect(valueOf(EMPTY, "revenue")).toBe("R$ 0,00");
    expect(valueOf({ ...EMPTY, revenueCents: 35000 }, "revenue")).toBe("R$ 350,00");
    expect(valueOf({ ...EMPTY, revenueCents: 246912 }, "revenue")).toBe("R$ 2.469,12");
  });

  it("formats counts as integers", () => {
    const dashboard: EventDashboard = { confirmed: 3, pending: 0, checkedIn: 3, availableSeats: 3, revenueCents: 0, refunded: 3 };

    expect(toDashboardMetrics(dashboard).map((metric) => metric.value)).toEqual(["3", "0", "3", "3", "R$ 0,00", "3"]);
  });
});
