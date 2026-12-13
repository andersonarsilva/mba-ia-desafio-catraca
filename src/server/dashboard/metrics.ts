import { formatPriceCents } from "@/server/events/labels";
import type { EventDashboard } from "./event-dashboard";

export type DashboardMetricKey = "confirmed" | "pending" | "checked-in" | "available" | "revenue" | "refunded";

export interface DashboardMetric {
  key: DashboardMetricKey;
  label: string;
  value: string;
}

export const DASHBOARD_METRICS: readonly { key: DashboardMetricKey; label: string }[] = [
  { key: "confirmed", label: "Confirmados" },
  { key: "pending", label: "Pendentes" },
  { key: "checked-in", label: "Check-ins" },
  { key: "available", label: "Vagas disponíveis" },
  { key: "revenue", label: "Receita" },
  { key: "refunded", label: "Estornados" },
];

function metricValue(key: DashboardMetricKey, dashboard: EventDashboard): string {
  switch (key) {
    case "confirmed":
      return String(dashboard.confirmed);
    case "pending":
      return String(dashboard.pending);
    case "checked-in":
      return String(dashboard.checkedIn);
    case "available":
      return String(dashboard.availableSeats);
    case "revenue":
      return formatPriceCents(dashboard.revenueCents);
    case "refunded":
      return String(dashboard.refunded);
  }
}

export function toDashboardMetrics(dashboard: EventDashboard): DashboardMetric[] {
  return DASHBOARD_METRICS.map(({ key, label }) => ({ key, label, value: metricValue(key, dashboard) }));
}
