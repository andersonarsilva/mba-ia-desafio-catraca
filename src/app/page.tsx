import Link from "next/link";
import { getEnv } from "@/config/env";
import { formatEventDateTime, formatPriceCents } from "@/server/events/labels";
import { listOnSaleEvents } from "@/server/storefront/catalog";
import { STOREFRONT_MESSAGES, seatsLabel } from "@/server/storefront/messages";

export const dynamic = "force-dynamic";

export default async function StorefrontPage() {
  const events = await listOnSaleEvents();
  const timeZone = getEnv().APP_TIMEZONE;

  return (
    <main>
      <h1>Eventos à venda</h1>
      {events.length === 0 ? (
        <p className="empty-state">{STOREFRONT_MESSAGES.noEvents}</p>
      ) : (
        <ul className="storefront-list">
          {events.map((event) => (
            <li key={event.id} className="storefront-item">
              <h2>
                <Link href={`/events/${event.id}`}>{event.name}</Link>
              </h2>
              <dl className="event-details">
                <dt>Data e hora</dt>
                <dd>{formatEventDateTime(event.startsAt, timeZone)}</dd>
                <dt>Local</dt>
                <dd>{event.venue}</dd>
                <dt>Preço</dt>
                <dd>{formatPriceCents(event.priceCents)}</dd>
              </dl>
              <p className={event.available === 0 ? "sold-out" : "seats"}>{seatsLabel(event.available)}</p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
