import type { EventStatus } from "@prisma/client";
import { CANCELLATION_MESSAGES } from "@/server/cancellation/messages";
import { formatEventDateTime } from "@/server/events/labels";

interface CancelSectionProps {
  event: { id: string; status: EventStatus; cancelledAt: Date | null };
  confirming: boolean;
  timeZone: string;
  error?: string;
}

function PublishedCancel({ eventId, confirming }: { eventId: string; confirming: boolean }) {
  if (!confirming) {
    return (
      <form method="get" action={`/organizer/events/${eventId}#cancelamento`} className="cancel-start-form">
        <input type="hidden" name="cancelar" value="1" />
        <button type="submit">{CANCELLATION_MESSAGES.start}</button>
      </form>
    );
  }
  return (
    <>
      <p className="cancel-warning" role="alert">
        {CANCELLATION_MESSAGES.irreversible}
      </p>
      <p>{CANCELLATION_MESSAGES.effect}</p>
      <form method="post" action={`/api/organizer/events/${eventId}/cancel`} className="cancel-confirm-form">
        <input type="hidden" name="confirm" value="yes" />
        <button type="submit">{CANCELLATION_MESSAGES.confirm}</button>
      </form>
      <a href={`/organizer/events/${eventId}`}>{CANCELLATION_MESSAGES.back}</a>
    </>
  );
}

function CancelStatus({ event, confirming, timeZone }: Omit<CancelSectionProps, "error">) {
  switch (event.status) {
    case "draft":
      return <p className="empty-state">{CANCELLATION_MESSAGES.draftHint}</p>;
    case "published":
      return <PublishedCancel eventId={event.id} confirming={confirming} />;
    case "cancelled":
      return (
        <p className="cancelled-at">
          {CANCELLATION_MESSAGES.cancelledAt(event.cancelledAt ? formatEventDateTime(event.cancelledAt, timeZone) : "—")}
        </p>
      );
  }
}

export function CancelSection({ event, confirming, timeZone, error }: CancelSectionProps) {
  return (
    <section id="cancelamento" aria-labelledby="cancelamento-titulo">
      <h2 id="cancelamento-titulo">{CANCELLATION_MESSAGES.title}</h2>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <CancelStatus event={event} confirming={confirming} timeZone={timeZone} />
    </section>
  );
}
