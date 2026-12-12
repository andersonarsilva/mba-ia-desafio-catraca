import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getEnv } from "@/config/env";
import { requireRole } from "@/server/auth/current-user";
import { readFormFlash } from "@/server/auth/read-flash";
import { EventForm } from "@/app/organizer/_components/event-form";
import { CheckInSection } from "./_components/checkin-section";
import { EVENT_STATUS_LABELS, formatEventDateTime, formatPriceCents, formatPriceInput } from "@/server/events/labels";
import { utcToLocalDateTime } from "@/server/events/local-datetime";
import { isEventOnSale } from "@/server/events/on-sale";
import { findOwnedEvent } from "@/server/events/repository";
import type { EventFormValues } from "@/server/events/validation";

export const metadata: Metadata = { title: "Gerenciar evento — Catraca" };

const RESERVED_SECTIONS = [
  { id: "cancelamento", title: "Cancelamento" },
  { id: "painel", title: "Painel" },
] as const;

export default async function ManageEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const organizer = await requireRole("organizer", `/organizer/events/${encodeURIComponent(id)}`);
  const event = await findOwnedEvent(organizer.id, id);
  if (!event) notFound();

  const timeZone = getEnv().APP_TIMEZONE;
  const flash = await readFormFlash();
  const hasErrors = Object.keys(flash.errors).length > 0;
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

      <section aria-labelledby="editar-titulo">
        <h2 id="editar-titulo">Editar evento</h2>
        <EventForm
          action={`/api/organizer/events/${event.id}`}
          submitLabel="Salvar alterações"
          values={hasErrors ? { ...storedValues, ...flash.values } : storedValues}
          errors={flash.errors}
        />
      </section>

      <CheckInSection event={event} result={flash.checkin} />

      {RESERVED_SECTIONS.map((section) => (
        <section key={section.id} id={section.id} aria-labelledby={`${section.id}-titulo`}>
          <h2 id={`${section.id}-titulo`}>{section.title}</h2>
          <p className="empty-state">Ainda não disponível</p>
        </section>
      ))}
    </main>
  );
}
