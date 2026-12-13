import type { Metadata } from "next";
import { getEnv } from "@/config/env";
import { requireRole } from "@/server/auth/current-user";
import { readFormFlash } from "@/server/auth/read-flash";
import { formatEventDateTime } from "@/server/events/labels";
import { listTicketsForBuyer } from "@/server/storefront/my-tickets";
import { TICKET_STATUS_LABELS } from "@/server/tickets/labels";

export const metadata: Metadata = { title: "Meus ingressos — Catraca" };

export default async function MyTicketsPage() {
  const participant = await requireRole("participant", "/my-tickets");
  const [tickets, flash] = await Promise.all([listTicketsForBuyer(participant.id), readFormFlash()]);
  const timeZone = getEnv().APP_TIMEZONE;

  return (
    <main>
      <h1>Meus ingressos</h1>
      {flash.notice ? (
        <p className="notice" role="status">
          {flash.notice}
        </p>
      ) : null}
      {tickets.length === 0 ? (
        <p className="empty-state">Você ainda não tem ingressos</p>
      ) : (
        <table className="ticket-list">
          <thead>
            <tr>
              <th scope="col">Evento</th>
              <th scope="col">Data</th>
              <th scope="col">Status</th>
              <th scope="col">Código</th>
            </tr>
          </thead>
          <tbody>
            {tickets.map((ticket) => (
              <tr key={ticket.id} data-ticket-code={ticket.code}>
                <td>{ticket.event.name}</td>
                <td>{formatEventDateTime(ticket.event.startsAt, timeZone)}</td>
                <td>{TICKET_STATUS_LABELS[ticket.status]}</td>
                <td>
                  <code>{ticket.code}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
