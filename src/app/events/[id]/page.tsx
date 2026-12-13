import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getEnv } from "@/config/env";
import { PurchaseForm } from "@/app/events/_components/purchase-form";
import { getCurrentUser, type CurrentUser } from "@/server/auth/current-user";
import type { FormFlash } from "@/server/auth/form-flash";
import { readFormFlash } from "@/server/auth/read-flash";
import { formatEventDateTime, formatPriceCents } from "@/server/events/labels";
import { findOnSaleEvent, type OnSaleEvent } from "@/server/storefront/catalog";
import { STOREFRONT_MESSAGES, seatsLabel } from "@/server/storefront/messages";

export const metadata: Metadata = { title: "Evento — Catraca" };

interface PurchaseSectionProps {
  event: OnSaleEvent;
  user: CurrentUser | null;
  flash: FormFlash;
}

function PurchaseSection({ event, user, flash }: PurchaseSectionProps) {
  if (event.available === 0) {
    return (
      <p className="sold-out" role="status">
        {STOREFRONT_MESSAGES.soldOut}
      </p>
    );
  }
  if (user?.role === "organizer") return <p className="empty-state">{STOREFRONT_MESSAGES.organizerCannotBuy}</p>;
  return <PurchaseForm eventId={event.id} errors={flash.errors} loginNote={user ? undefined : STOREFRONT_MESSAGES.loginToBuy} />;
}

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = await findOnSaleEvent(id);
  if (!event) notFound();

  const [user, flash] = await Promise.all([getCurrentUser(), readFormFlash()]);
  const timeZone = getEnv().APP_TIMEZONE;

  return (
    <main>
      <h1>{event.name}</h1>
      <dl className="event-details">
        <dt>Data e hora</dt>
        <dd>{formatEventDateTime(event.startsAt, timeZone)}</dd>
        <dt>Local</dt>
        <dd>{event.venue}</dd>
        <dt>Preço</dt>
        <dd>{formatPriceCents(event.priceCents)}</dd>
      </dl>
      {event.available > 0 ? <p className="seats">{seatsLabel(event.available)}</p> : null}
      <PurchaseSection event={event} user={user} flash={flash} />
    </main>
  );
}
