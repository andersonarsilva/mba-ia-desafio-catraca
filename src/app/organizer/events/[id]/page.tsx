import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getEnv } from "@/config/env";
import { requireRole } from "@/server/auth/current-user";
import { readFormFlash } from "@/server/auth/read-flash";
import { EventForm } from "@/app/organizer/_components/event-form";
import { CancelSection } from "./_components/cancel-section";
import { CheckInSection } from "./_components/checkin-section";
import { DashboardSection } from "./_components/dashboard-section";
import { EVENT_STATUS_LABELS, formatEventDateTime, formatPriceCents, formatPriceInput } from "@/server/events/labels";
import { utcToLocalDateTime } from "@/server/events/local-datetime";
import { isEventOnSale } from "@/server/events/on-sale";
import { findOwnedEvent } from "@/server/events/repository";
import { getEventDashboard } from "@/server/dashboard/event-dashboard";
import { toDashboardMetrics } from "@/server/dashboard/metrics";
import type { EventFormValues } from "@/server/events/validation";

export const metadata: Metadata = { title: "Gerenciar evento — Catraca" };

interface ManageEventPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ManageEventPage({ params, searchParams }: ManageEventPageProps) {
  const { id } = await params;
  const { cancelar } = await searchParams;
  const organizer = await requireRole("organizer", `/organizer/events/${encodeURIComponent(id)}`);
  const event = await findOwnedEvent(organizer.id, id);
  if (!event) notFound();
  const dashboard = await getEventDashboard(organizer.id, event.id);
  if (!dashboard) notFound();

  const timeZone = getEnv().APP_TIMEZONE;
  const flash = await readFormFlash();
  const hasErrors = Object.keys(flash.errors).length > 0;
  const isCancelled = event.status === "cancelled";
  const storedValues: EventFormValues = {
    name: event.name,
    startsAt: utcToLocalDateTime(event.startsAt, timeZone),
    venue: event.venue,
    capacity: String(event.capacity),
    price: formatPriceInput(event.priceCents),
  };

  return (
    <main>
      <h1>{event.name}</h1>
      {isCancelled && flash.errors.form ? (
        <p className="form-error" role="alert">
          {flash.errors.form}
        </p>
      ) : null}
      {flash.notice ? (
        <p className="notice" role="status">
          {flash.notice}
        </p>
      ) : null}
      <p className="on-sale">{`À venda: ${isEventOnSale(event) ? "Sim" : "Não"}`}</p>
      <dl className="event-details">
        <dt>Status</dt>
        <dd>{EVENT_STATUS_LABELS[event.status]}</dd>
        <dt>Data e hora de início</dt>
        <dd>{formatEventDateTime(event.startsAt, timeZone)}</dd>
        <dt>Local</dt>
        <dd>{event.venue}</dd>
        <dt>Lotação</dt>
        <dd>{event.capacity}</dd>
        <dt>Preço</dt>
        <dd>{formatPriceCents(event.priceCents)}</dd>
      </dl>

      {event.status === "draft" ? (
        <form method="post" action={`/api/organizer/events/${event.id}/publish`} className="publish-form">
          <button type="submit">Publicar</button>
        </form>
      ) : null}

      {isCancelled ? null : (
        <section aria-labelledby="editar-titulo">
          <h2 id="editar-titulo">Editar evento</h2>
          <EventForm
            action={`/api/organizer/events/${event.id}`}
            submitLabel="Salvar alterações"
            values={hasErrors ? { ...storedValues, ...flash.values } : storedValues}
            errors={flash.errors}
          />
        </section>
      )}

      <CheckInSection event={event} result={flash.checkin} />

      <CancelSection event={event} confirming={cancelar === "1"} timeZone={timeZone} error={flash.errors.cancel} />

      <DashboardSection metrics={toDashboardMetrics(dashboard)} />
    </main>
  );
}
