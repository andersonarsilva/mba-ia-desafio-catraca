import type { EventStatus } from "@prisma/client";
import type { FormFlash } from "@/server/auth/form-flash";
import { CHECKIN_MESSAGES } from "@/server/checkin/messages";

type CheckInFlash = NonNullable<FormFlash["checkin"]>;

interface CheckInSectionProps {
  event: { id: string; status: EventStatus };
  result?: CheckInFlash;
}

function CheckInResult({ result }: { result: CheckInFlash }) {
  return (
    <>
      <p className="checkin-result" role="status" data-outcome={result.outcome}>
        {result.message}
      </p>
      {result.outcome !== "missing_code" ? <p className="checkin-code">{`Código informado: ${result.code}`}</p> : null}
    </>
  );
}

const CHECKIN_CLOSED_NOTICE = "Check-in encerrado: o evento foi cancelado.";

function CancelledCheckIn({ result }: { result?: CheckInFlash }) {
  if (!result) {
    return (
      <p className="checkin-result" data-outcome="event_cancelled">
        {CHECKIN_MESSAGES.event_cancelled}
      </p>
    );
  }
  return (
    <>
      <CheckInResult result={result} />
      {result.outcome !== "event_cancelled" ? <p className="checkin-closed">{CHECKIN_CLOSED_NOTICE}</p> : null}
    </>
  );
}

export function CheckInSection({ event, result }: CheckInSectionProps) {
  return (
    <section id="checkin" aria-labelledby="checkin-titulo">
      <h2 id="checkin-titulo">Check-in</h2>
      {event.status === "cancelled" ? (
        <CancelledCheckIn result={result} />
      ) : (
        <>
          <form method="post" action={`/api/organizer/events/${event.id}/checkin`} className="checkin-form">
            <div className="field">
              <label htmlFor="checkin-code">Código do ingresso</label>
              <input
                id="checkin-code"
                name="code"
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                defaultValue=""
                autoFocus={Boolean(result)}
              />
            </div>
            <button type="submit">Validar</button>
          </form>
          {result ? <CheckInResult result={result} /> : null}
        </>
      )}
    </section>
  );
}
