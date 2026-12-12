import type { DashboardMetric } from "@/server/dashboard/metrics";

interface DashboardSectionProps {
  metrics: DashboardMetric[];
}

export function DashboardSection({ metrics }: DashboardSectionProps) {
  return (
    <section id="painel" aria-labelledby="painel-titulo">
      <h2 id="painel-titulo">Painel</h2>
      <dl className="dashboard">
        {metrics.map((metric) => (
          <div key={metric.key} data-metric={metric.key}>
            <dt>{metric.label}</dt>
            <dd>{metric.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
